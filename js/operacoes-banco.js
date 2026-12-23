// Porta única para consultas de listas e invalidação após gravações.
// O indicador acompanha cada operação sem criar consultas adicionais.
export * from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import * as sdk from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { auth } from "./firebase-config.js";
import { criarCacheLeituras, colecoesRelacionadas } from "./leituras-cache.js";
import {
  executarFirebaseComLimite,
  iniciarLoadingBanco,
} from "./firebase-limites.js";
const documentos = criarCacheLeituras({ igual: (a, b) => a === b });
const leiturasServidor = criarCacheLeituras({ igual: sdk.queryEqual });
const leiturasDocumentosServidor = criarCacheLeituras({
  igual: (a, b) => a === b,
});
const chaveDocumento = (ref) => {
  const projeto =
    ref.firestore?._databaseId?.projectId ||
    ref.firestore?.app?.options?.projectId ||
    "";
  return projeto + "\0" + ref.path;
};
export function getDoc(ref) {
  const caminho = ref.path || "";
  if (!caminho) return executarFirebaseComLimite(() => sdk.getDoc(ref));
  const colecao = caminho.slice(0, caminho.lastIndexOf("/"));
  return documentos.ler(
    chaveDocumento(ref),
    () => executarFirebaseComLimite(() => sdk.getDoc(ref)),
    {
      dono: auth.currentUser?.uid || "",
      colecao,
      ttl: catalogosEstaveis.has(colecao) ? 300000 : 30000,
    },
  );
}
export function getDocFromServer(ref) {
  const caminho = ref.path || "";
  if (!caminho)
    return executarFirebaseComLimite(() => sdk.getDocFromServer(ref));
  const colecao = caminho.slice(0, caminho.lastIndexOf("/"));
  return leiturasDocumentosServidor
    .ler(
      chaveDocumento(ref),
      () => executarFirebaseComLimite(() => sdk.getDocFromServer(ref)),
      {
        dono: auth.currentUser?.uid || "",
        colecao,
        ttl: 0,
      },
    )
    .then((resultado) => {
      invalidarDadosEmMemoria([colecao]);
      return resultado;
    });
}
export function getDocsFromServer(consulta) {
  const colecao = caminhoConsulta(consulta);
  return leiturasServidor
    .ler(
      consulta,
      () => executarFirebaseComLimite(() => sdk.getDocsFromServer(consulta)),
      {
        dono: auth.currentUser?.uid || "",
        colecao,
        ttl: 0,
      },
    )
    .then((resultado) => {
      if (colecao) invalidarDadosEmMemoria([colecao]);
      return resultado;
    });
}
export const getAggregateFromServer = (...a) =>
  executarFirebaseComLimite(() => sdk.getAggregateFromServer(...a));
export function onSnapshot(ref, ...args) {
  const concluir = iniciarLoadingBanco();
  const receber = () => {
    concluir();
    invalidarLeituras([
      ref.type === "document" ? caminhoGravacao(ref) : caminhoConsulta(ref),
    ]);
  };
  const observer = (a) =>
    a && typeof a === "object" && ("next" in a || "error" in a);
  let indiceCallback = 0;
  const observar = args.map((a) => {
    if (typeof a === "function") {
      const primeiro = indiceCallback++ === 0;
      return (...v) => {
        if (primeiro) receber();
        else concluir();
        return a(...v);
      };
    }
    if (observer(a))
      return {
        ...a,
        next: (...v) => {
          receber();
          a.next?.(...v);
        },
        error: (...v) => {
          concluir();
          a.error?.(...v);
        },
      };
    return a;
  });
  if (
    !args.some(observer) &&
    args.filter((a) => typeof a === "function").length === 1
  ) {
    observar.push((e) => {
      concluir();
      console.error("Falha ao acompanhar os dados:", e);
    });
  }
  try {
    const desligar = sdk.onSnapshot(ref, ...observar);
    return () => {
      concluir();
      desligar();
    };
  } catch (e) {
    concluir();
    throw e;
  }
}

const consultas = new WeakMap();
const cache = criarCacheLeituras({ igual: sdk.queryEqual });
const resumos = criarCacheLeituras();
let revisaoGeral = 0;
const revisoes = new Map();
export function versaoLeituras(consulta) {
  const caminho =
    typeof consulta === "string" ? consulta : caminhoConsulta(consulta);
  const relevantes = [...revisoes].filter(([c]) =>
    colecoesRelacionadas(caminho, c),
  );
  return JSON.stringify([
    auth.currentUser?.uid || "",
    revisaoGeral,
    relevantes,
  ]);
}
const catalogosEstaveis = new Set([
  "pf_servicos",
  "pf_marcas",
  "usuarios",
  "clientes_cadastro",
  "pf_comissao_vendedores",
]);
const caminhoConsulta = (referencia) =>
  referencia.path || consultas.get(referencia) || "";
const caminhoGravacao = (referencia) => {
  const partes = referencia.path.split("/");
  if (referencia.type !== "collection") partes.pop();
  return partes.join("/");
};
export function collection(...args) {
  const referencia = sdk.collection(...args);
  consultas.set(referencia, caminhoConsulta(referencia));
  return referencia;
}
export function collectionGroup(db, nome) {
  const referencia = sdk.collectionGroup(db, nome);
  consultas.set(referencia, "@grupo:" + nome);
  return referencia;
}
export function query(origem, ...filtros) {
  const consulta = sdk.query(origem, ...filtros);
  consultas.set(consulta, caminhoConsulta(origem));
  return consulta;
}
export function getDocs(consulta) {
  const colecao = caminhoConsulta(consulta);
  return cache.ler(
    consulta,
    () => executarFirebaseComLimite(() => sdk.getDocs(consulta)),
    {
      dono: auth.currentUser?.uid || "",
      colecao,
      ttl: catalogosEstaveis.has(colecao) ? 300000 : 120000,
    },
  );
}
let canal;
if (typeof window !== "undefined") {
  try {
    canal = new BroadcastChannel("pf-listas-invalidadas");
    canal.onmessage = (e) => invalidarLeituras(e.data?.colecoes || null);
  } catch {}
  window.addEventListener("storage", (e) => {
    if (e.key === "pf_listas_revisao") invalidarLeituras();
  });
  // Atualizar explícito sempre busca dados novos, inclusive em outra máquina.
  document.addEventListener(
    "click",
    (e) => {
      const botao = e.target.closest?.("button");
      if (
        botao &&
        /atualizar|consultar novamente|tentar novamente/i.test(
          botao.textContent,
        )
      )
        invalidarLeituras();
    },
    true,
  );
}
if (auth.app) onAuthStateChanged(auth, () => invalidarLeituras());
export function invalidarLeituras(colecoes = null, avisar = false) {
  invalidarDadosEmMemoria(colecoes);
  leiturasServidor.invalidar(colecoes);
  leiturasDocumentosServidor.invalidar(colecoes);
  if (avisar) {
    if (canal) canal.postMessage({ colecoes });
    else
      try {
        localStorage.setItem(
          "pf_listas_revisao",
          String(Date.now()) + Math.random(),
        );
      } catch {}
  }
}
function invalidarDadosEmMemoria(colecoes = null) {
  cache.invalidar(colecoes);
  documentos.invalidar(colecoes);
  resumos.invalidar(colecoes);
  if (colecoes) {
    for (const c of colecoes) revisoes.set(c, (revisoes.get(c) || 0) + 1);
    if (revisoes.size > 500) {
      revisoes.clear();
      revisaoGeral++;
    }
  } else {
    revisoes.clear();
    revisaoGeral++;
  }
}
export const estatisticasLeituras = () => ({
  ...cache.metricas,
  documentos: { ...documentos.metricas },
  consultasServidor: { ...leiturasServidor.metricas },
  documentosServidor: { ...leiturasDocumentosServidor.metricas },
});
export function memorizarResumo(chave, colecao, executar, ttl = 120000) {
  return resumos.ler(chave, () => executarFirebaseComLimite(executar), {
    dono: auth.currentUser?.uid || "",
    colecao,
    ttl,
  });
}
async function gravar(acao, colecoes) {
  invalidarLeituras(colecoes);
  try {
    return await executarFirebaseComLimite(acao);
  } finally {
    invalidarLeituras(colecoes, true);
  }
}
export const addDoc = (r, ...a) =>
  gravar(() => sdk.addDoc(r, ...a), [caminhoGravacao(r)]);
export const setDoc = (r, ...a) =>
  gravar(() => sdk.setDoc(r, ...a), [caminhoGravacao(r)]);
export const updateDoc = (r, ...a) =>
  gravar(() => sdk.updateDoc(r, ...a), [caminhoGravacao(r)]);
export const deleteDoc = (r) =>
  gravar(() => sdk.deleteDoc(r), [caminhoGravacao(r)]);
export function writeBatch(db) {
  const lote = sdk.writeBatch(db),
    colecoes = new Set();
  const fachada = { commit: () => gravar(() => lote.commit(), [...colecoes]) };
  for (const metodo of ["set", "update", "delete"])
    fachada[metodo] = (r, ...a) => {
      colecoes.add(caminhoGravacao(r));
      lote[metodo](r, ...a);
      return fachada;
    };
  return fachada;
}
export async function runTransaction(db, executar, opcoes) {
  const colecoes = new Set();
  try {
    return await executarFirebaseComLimite(() =>
      sdk.runTransaction(
        db,
        (tx) => {
          const fachada = { get: (r) => tx.get(r) };
          for (const metodo of ["set", "update", "delete"])
            fachada[metodo] = (r, ...a) => {
              colecoes.add(caminhoGravacao(r));
              tx[metodo](r, ...a);
              return fachada;
            };
          return executar(fachada);
        },
        opcoes,
      ),
    );
  } finally {
    invalidarLeituras([...colecoes], true);
  }
}
