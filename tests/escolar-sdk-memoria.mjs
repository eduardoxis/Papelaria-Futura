// SDK isolado para contar consultas sem conectar ao Firebase.
export function criarBancoEscolarTeste(quantidade = 22) {
  const documentos = new Map();
  for (let i = 0; i < quantidade; i++)
    documentos.set("escolar_produtos/produto-" + String(i).padStart(5, "0"), {
      nome: "Material " + String(i).padStart(3, "0"),
      unidade: i % 2 ? "CX" : "UN",
      valorCentavos: 299,
      chave: "chave-" + i,
    });
  const consultas = [],
    leituras = [],
    gravacoes = [];
  let falhar = false,
    aguardar = null,
    auto = 0;
  const ref = (path) => ({ path, id: path.split("/").at(-1) });
  const snapshot = (path) => ({
    id: ref(path).id,
    ref: ref(path),
    exists: () => documentos.has(path),
    data: () =>
      documentos.has(path) ? { ...documentos.get(path) } : undefined,
  });
  const alterar = (op, r, dados) => {
    gravacoes.push({ op, path: r.path });
    if (op === "delete") documentos.delete(r.path);
    else
      documentos.set(
        r.path,
        op === "update" ? { ...documentos.get(r.path), ...dados } : dados,
      );
  };
  async function antes() {
    if (aguardar) await aguardar();
    if (falhar) {
      falhar = false;
      throw Error("Falha de catálogo simulada");
    }
  }
  const sdk = {
    collection: (base, ...p) =>
      ref([base.path, ...p].filter(Boolean).join("/")),
    doc: (base, ...p) =>
      ref(
        [base.path, ...(p.length ? p : ["novo-produto-" + ++auto])]
          .filter(Boolean)
          .join("/"),
      ),
    query: (r, ...f) => ({ ...r, f }),
    where: (campo, op, valor) => ({ campo, op, valor }),
    orderBy: (campo, direcao = "asc") => ({ ordem: campo, direcao }),
    limit: (n) => ({ limite: n }),
    startAfter: (s) => ({ cursor: s }),
    async getDocFromServer(r) {
      await antes();
      leituras.push(r.path);
      return snapshot(r.path);
    },
    async getDocsFromServer(q) {
      await antes();
      let a = [...documentos.keys()]
        .filter(
          (p) =>
            p.startsWith(q.path + "/") &&
            !p.slice(q.path.length + 1).includes("/"),
        )
        .map(snapshot);
      for (const f of q.f || []) {
        if (!f.campo) continue;
        a = a.filter((s) => {
          const v = s.data()[f.campo];
          return f.op === "=="
            ? v === f.valor
            : f.op === ">="
              ? v >= f.valor
              : v <= f.valor;
        });
      }
      for (const f of (q.f || []).filter((f) => f.ordem).reverse())
        a.sort((a, b) => {
          const x = a.data()[f.ordem],
            y = b.data()[f.ordem];
          return (
            (x < y ? -1 : x > y ? 1 : a.id.localeCompare(b.id)) *
            (f.direcao === "desc" ? -1 : 1)
          );
        });
      const cursor = q.f?.find((f) => f.cursor)?.cursor;
      if (cursor) a = a.slice(a.findIndex((s) => s.id === cursor.id) + 1);
      const limite = q.f?.find((f) => f.limite)?.limite;
      if (limite) a = a.slice(0, limite);
      consultas.push({
        colecao: q.path,
        quantidade: a.length,
        limite,
        cursor: cursor?.id,
      });
      return { docs: a, size: a.length, empty: !a.length };
    },
    async runTransaction(db, fn) {
      const alteracoes = [];
      const r = await fn({
        get: sdk.getDocFromServer,
        set: (...a) => alteracoes.push(["set", ...a]),
        update: (...a) => alteracoes.push(["update", ...a]),
        delete: (...a) => alteracoes.push(["delete", ...a]),
      });
      for (const a of alteracoes) alterar(...a);
      return r;
    },
    async setDoc(...a) {
      alterar("set", ...a);
    },
    async deleteDoc(...a) {
      alterar("delete", ...a);
    },
    serverTimestamp: () => ({ toDate: () => new Date("2026-12-07T12:00:00Z") }),
    writeBatch() {
      const a = [];
      return {
        delete: (r) => a.push(["delete", r]),
        set: (r, d) => a.push(["set", r, d]),
        commit: async () => a.forEach((v) => alterar(...v)),
      };
    },
  };
  return {
    sdk,
    db: {},
    documentos,
    consultas,
    leituras,
    gravacoes,
    falhar: () => (falhar = true),
    aguardar: (fn) => (aguardar = fn),
  };
}
