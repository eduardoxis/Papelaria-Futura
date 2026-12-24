import { validarTelefoneCliente } from "./telefone-cliente.js";
import { validadeEscolar, validarValidadeEscolar } from "./escolar-validade.js";
import {
  centavos,
  identificar,
  MAX_ITENS,
  normalizar,
  chaveAprendizado,
  resumir,
  subtotalItemEscolar,
} from "./escolar-core.js";
import { tipoArquivo } from "./escolar-leitura.js";

export function validarProduto(valor) {
  const nome = String(valor.nome ?? "").trim();
  const unidade = String(valor.unidade ?? "")
    .trim()
    .toUpperCase();
  if (
    !normalizar(nome) ||
    nome.length > 180 ||
    !/^[\p{L}\d][\p{L}\d ./²³-]{0,23}$/u.test(unidade)
  ) {
    throw new Error("Informe um nome e uma unidade válidos.");
  }
  return { nome, unidade, valorCentavos: centavos(valor.valorUnitario) };
}

export function itemEscolar(valor) {
  const texto = typeof valor.texto === "string" ? valor.texto.trim().slice(0, 220) : "";
  if (!texto) throw new Error("Informe o nome do material.");
  const quantidade = valor.quantidade ?? 1000;
  if (
    quantidade != null &&
    (!Number.isSafeInteger(quantidade) || quantidade < 1 || quantidade > 10000000)
  ) {
    throw new Error("Quantidade inválida.");
  }
  const id = valor.id ?? crypto.randomUUID();
  if (!idValido(id)) throw new Error("Identificador de material inválido.");
  const produtoId = quantidade && idValido(valor.produtoId) ? valor.produtoId : null;
  const precoManualCentavos =
    Number.isSafeInteger(valor.precoManualCentavos) &&
    valor.precoManualCentavos >= 0 &&
    valor.precoManualCentavos <= 1000000
      ? valor.precoManualCentavos
      : null;
  const precoPersonalizadoCentavos =
    Number.isSafeInteger(valor.precoPersonalizadoCentavos) &&
    valor.precoPersonalizadoCentavos >= 0 &&
    valor.precoPersonalizadoCentavos <= 1000000
      ? valor.precoPersonalizadoCentavos
      : null;
  return {
    id,
    texto,
    quantidade: quantidade ?? null,
    produtoId,
    emFalta: valor.emFalta === true,
    precoManualCentavos,
    precoPersonalizadoCentavos,
    original: typeof valor.original === "string" ? valor.original.slice(0, 300) : "",
    unidade: typeof valor.unidade === "string" ? valor.unidade.trim().slice(0, 24) || null : null,
    unidadeInferida: valor.unidadeInferida === true || !String(valor.unidade ?? "").trim(),
    motivo: typeof valor.motivo === "string" ? valor.motivo.slice(0, 180) : "",
    status: valor.status === "confirmar" ? "confirmar" : "nao_identificado",
  };
}

export const idValido = (id) => typeof id === "string" && /^[a-zA-Z0-9_-]{12,64}$/.test(id);

export function aplicarPrecos(itens, precos) {
  return itens.map((valor) => {
    const item = itemEscolar(valor);
    const p = precos.get(item.produtoId);
    if (!p) {
      const valorCentavos = item.precoPersonalizadoCentavos ?? item.precoManualCentavos;
      return {
        ...item,
        unidade: item.unidade || "UN",
        produtoId: null,
        valorCentavos,
        precoManualCentavos: valorCentavos,
        precoPersonalizadoCentavos: null,
        subtotalCentavos: subtotalItemEscolar(item, valorCentavos),
        motivo: item.motivo || "Material pendente de revisão.",
      };
    }
    const valorCentavos = item.precoPersonalizadoCentavos ?? p.valorCentavos;
    return {
      ...item,
      nome: p.nome,
      unidade: p.unidade,
      precoCatalogoCentavos: p.valorCentavos,
      valorCentavos,
      status: "identificado",
      motivo: "",
      subtotalCentavos: subtotalItemEscolar(item, valorCentavos),
    };
  });
}

const registro = (snap) => ({ ...snap.data(), id: snap.id });
const encerrado = (status) => ["Finalizado", "Cancelado", "Excluindo"].includes(status);
const PARTES = 320000;

async function hash(texto) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return Array.from(new Uint8Array(bytes), (n) => n.toString(16).padStart(2, "0")).join("");
}
const chaveProduto = (p) => hash(normalizar(p.nome) + "|" + normalizar(p.unidade));

export function criarAcessoEscolar(sdk, db, sessao, { isAdmin = false, nome = "" } = {}) {
  const {
    collection,
    doc,
    query,
    where,
    orderBy,
    limit,
    startAfter,
    documentId,
    getDocFromServer,
    getDocsFromServer,
    writeBatch,
    runTransaction,
    deleteDoc,
    serverTimestamp,
  } = sdk;
  const refs = {
    produtos: collection(db, "escolar_produtos"),
    chaves: collection(db, "escolar_chaves"),
    orcamentos: collection(db, "escolar_orcamentos"),
    associacoes: collection(db, "escolar_associacoes"),
  };
  const produto = (id) => doc(refs.produtos, id);
  const preco = (ref, tabela, id) => doc(ref, "escolar_precos", tabela + "_" + id);
  const arquivoRef = (ref, id, i) => doc(ref, "escolar_originais", id + "-" + i);
  const obter = getDocFromServer;
  const listar = getDocsFromServer;
  const admin = () => {
    if (!isAdmin) throw new Error("Acesso administrativo necessário.");
  };
  // Memória por conta: não persiste dados financeiros no navegador.
  const cache = new Map();
  let donoCache,
    geracao = 0;
  function limparCache() {
    cache.clear();
    geracao++;
  }
  function guardarCache(chave, entrada) {
    while (cache.size >= 1000) cache.delete(cache.keys().next().value);
    cache.set(chave, entrada);
  }
  function memorizar(chave, ler, ttl = 120000) {
    const existente = cache.get(chave);
    if (existente && existente.ate > Date.now()) return existente.promessa;
    const entrada = { ate: Date.now() + ttl };
    entrada.promessa = Promise.resolve()
      .then(ler)
      .catch((e) => {
        if (cache.get(chave) === entrada) cache.delete(chave);
        throw e;
      });
    guardarCache(chave, entrada);
    return entrada.promessa;
  }
  const obterHistorico = (ref) => memorizar("historico:" + ref.path, () => obter(ref));
  const cursoresProdutos = new Map();
  function invalidarMutacao(op) {
    if (op.startsWith("produto_")) {
      limparCache();
      cursoresProdutos.clear();
      return;
    }
    for (const chave of cache.keys()) {
      if (
        chave.startsWith("orcamentos:") ||
        chave.startsWith("cursor:") ||
        ((op === "associar" || op === "desassociar") &&
          (chave.startsWith("associacao:") || chave === "associacoes")) ||
        (op === "excluir" && chave.startsWith("historico:"))
      )
        cache.delete(chave);
    }
  }
  let canal;
  if (typeof window !== "undefined" && typeof BroadcastChannel !== "undefined") {
    try {
      canal = new BroadcastChannel("pf-escolar-" + (db.app?.options?.projectId || "local"));
      canal.onmessage = () => {
        limparCache();
        cursoresProdutos.clear();
      };
      window.addEventListener("pagehide", (e) => {
        if (!e.persisted) canal.close();
      });
    } catch {}
  }

  async function catalogo() {
    return memorizar(
      "catalogo",
      async () => {
        const snap = await listar(query(refs.produtos, orderBy("nome"), limit(2001)));
        if (snap.size > 2000) throw new Error("O catálogo excede 2.000 produtos.");
        return snap.docs.map(registro);
      },
      300000,
    );
  }

  async function buscarAssociacoes(chaves) {
    const ids = [...new Set(chaves)].filter(Boolean);
    const resultado = new Map();
    if (!isAdmin || typeof documentId !== "function") {
      await Promise.all(
        ids.map(async (id) => {
          const valor = await memorizar("associacao:" + id, async () => {
            const snap = await obter(doc(refs.associacoes, id));
            return snap.exists() ? snap.data() : null;
          });
          resultado.set(id, valor);
        }),
      );
      return resultado;
    }
    const pendentes = [];
    for (const id of ids) {
      const chave = "associacao:" + id;
      const existente = cache.get(chave);
      if (existente && existente.ate > Date.now()) resultado.set(id, await existente.promessa);
      else pendentes.push(id);
    }
    for (let inicio = 0; inicio < pendentes.length; inicio += 30) {
      const lote = pendentes.slice(inicio, inicio + 30).sort();
      const encontrados = await memorizar("associacoes-lote:" + lote.join(","), async () => {
        const snap = await listar(query(refs.associacoes, where(documentId(), "in", lote)));
        return new Map(snap.docs.map((docSnap) => [docSnap.id, docSnap.data()]));
      });
      for (const id of lote) {
        const valor = encontrados.get(id) || null;
        resultado.set(id, valor);
        guardarCache("associacao:" + id, {
          ate: Date.now() + 120000,
          promessa: Promise.resolve(valor),
        });
      }
    }
    return resultado;
  }

  async function gravarProduto(p, duplicados, atual) {
    const key = await chaveProduto(p);
    return runTransaction(
      db,
      async (tx) => {
        const chave = doc(refs.chaves, key);
        const reserva = await tx.get(chave);
        const antigo = atual && (await tx.get(produto(atual)));
        if (atual && !antigo.exists()) throw new Error("Produto não encontrado.");
        const existente = reserva.data()?.produtoId;
        if (existente && existente !== atual) {
          if (!duplicados || atual)
            throw new Error("Já existe um produto com esse nome e unidade.");
          if (duplicados === "ignorar") return false;
          if (duplicados === "reusar") {
            const salvo = await tx.get(produto(existente));
            if (!salvo.exists()) throw new Error("O cadastro vinculado não foi encontrado.");
            return registro(salvo);
          }
        }
        const pRef = atual || existente ? produto(atual || existente) : doc(refs.produtos);
        if (antigo && antigo.data().chave !== key) tx.delete(doc(refs.chaves, antigo.data().chave));
        tx.set(chave, { produtoId: pRef.id });
        tx.set(pRef, { ...p, chave: key });
        return duplicados === "reusar" ? { ...p, id: pRef.id } : true;
      },
      { maxAttempts: 1 },
    );
  }

  async function lerOrcamento(snap) {
    if (!snap.exists()) throw new Error("Orçamento não encontrado.");
    const o = registro(snap);
    const itens = o.itens.slice(0, MAX_ITENS).flatMap((i) => {
      try {
        return [itemEscolar(i)];
      } catch {
        return [];
      }
    });
    const ids = [...new Set(itens.map((i) => i.produtoId).filter(Boolean))];
    const precos = new Map(
      await Promise.all(
        ids.map(async (id) => [id, (await obterHistorico(preco(snap.ref, o.tabela, id))).data()]),
      ),
    );
    const calculados = aplicarPrecos(itens, precos);
    const arquivos = o.arquivos.filter(
      (a) =>
        a &&
        idValido(a.id) &&
        typeof a.nome === "string" &&
        Number.isInteger(a.bytes) &&
        a.bytes > 0 &&
        Number.isInteger(a.partes) &&
        a.partes > 0 &&
        a.partes <= 9,
    );
    const avisos = o.avisos.filter((a) => typeof a === "string").map((a) => a.slice(0, 220));
    const resumo = resumir(calculados, o.desconto);
    let status = o.fase;
    if (status === "Em revisão")
      status = avisos.length
        ? "Aguardando revisão"
        : resumo.confirmados < resumo.totalItens
          ? "Orçamento parcial"
          : "Orçamento completo";
    return {
      ...o,
      itens: calculados,
      arquivos,
      avisos,
      resumo,
      status,
      criadoEm: o.criadoEm.toDate().toISOString(),
    };
  }

  function versaoAtual(snap, versao) {
    if (!snap.exists()) throw new Error("Orçamento não encontrado.");
    const atual = snap.data();
    if (atual.versao !== versao)
      throw new Error("O orçamento foi alterado. Abra a versão mais recente.");
    return atual;
  }

  async function registrarPrecos(ref, itens, tabela, forcar) {
    const ids = [];
    for (const id of new Set(itens.map((i) => i.produtoId).filter(Boolean))) {
      const existente = cache.get("historico:" + preco(ref, tabela, id).path);
      // O preço já gravado nessa tabela é imutável; reprecificar sempre volta ao servidor.
      if (!forcar && existente?.ate > Date.now() && (await existente.promessa).exists()) continue;
      ids.push(id);
    }
    for (let offset = 0; offset < ids.length; offset += 8) {
      const grupo = ids.slice(offset, offset + 8);
      const snapshots = await runTransaction(db, async (tx) => {
        const existentes = await Promise.all(grupo.map((id) => tx.get(preco(ref, tabela, id))));
        const encontrados = new Map();
        if (!forcar)
          existentes.forEach((snap, i) => {
            if (snap.exists()) encontrados.set(grupo[i], snap);
          });
        const faltantes = existentes.flatMap((snap, i) =>
          forcar || !snap.exists() ? [grupo[i]] : [],
        );
        const produtos = await Promise.all(faltantes.map((id) => tx.get(produto(id))));
        for (const snap of produtos) {
          if (!snap.exists())
            throw new Error("Um produto saiu do catálogo. Revise a associação para continuar.");
          const { nome, unidade, valorCentavos } = snap.data();
          const dados = {
            produtoId: snap.id,
            tabela,
            nome,
            unidade,
            valorCentavos,
          };
          const refPreco = preco(ref, tabela, snap.id);
          tx.set(refPreco, dados);
          encontrados.set(snap.id, {
            id: refPreco.id,
            ref: refPreco,
            exists: () => true,
            data: () => dados,
          });
        }
        return encontrados;
      });
      for (const [id, snap] of snapshots)
        guardarCache("historico:" + preco(ref, tabela, id).path, {
          ate: Date.now() + 120000,
          promessa: Promise.resolve(snap),
        });
    }
  }

  async function gravarOrcamento(ref, corpo, forcar) {
    const anterior = await obter(ref);
    const base = versaoAtual(anterior, corpo.versao);
    if (encerrado(base.fase)) throw new Error("Reabra o orçamento antes de editar.");
    const itens = (forcar ? base.itens : corpo.itens)
      ?.map(itemEscolar)
      .map((item) => ({ ...item, unidade: item.unidade || "UN" }));
    if (!itens?.length || itens.length > MAX_ITENS)
      throw new Error("Adicione de 1 a 150 materiais.");
    if (new Set(itens.map((i) => i.id)).size !== itens.length)
      throw new Error("Cada material deve ter um identificador diferente.");
    const tabela = base.tabela + Number(forcar);
    const arquivos = base.arquivos.filter(
      (a) => a && idValido(a.id) && Number.isInteger(a.bytes) && a.bytes > 0,
    );
    const partes = [];
    let bytes = arquivos.reduce((n, a) => n + a.bytes, 0);
    for (const a of corpo.arquivos ?? []) {
      const bin = atob(a.base64);
      bytes += bin.length;
      if (arquivos.length >= 12 || bytes > 2000000)
        throw new Error("Até 12 originais, somando no máximo 2 MB.");
      const arquivo = {
        id: crypto.randomUUID(),
        nome: String(a.nome || "Documento").slice(0, 150),
        tipo: await tipoArquivo(new Blob([Uint8Array.from(bin, (c) => c.charCodeAt(0))])),
        bytes: bin.length,
        partes: Math.ceil(a.base64.length / PARTES),
      };
      arquivos.push(arquivo);
      for (let i = 0; i < arquivo.partes; i++)
        partes.push([arquivoRef(ref, arquivo.id, i), a.base64.slice(i * PARTES, (i + 1) * PARTES)]);
    }
    await registrarPrecos(ref, itens, tabela, forcar);
    let alteracoesSalvas;
    await runTransaction(db, async (tx) => {
      versaoAtual(await tx.get(ref), corpo.versao);
      for (const [r, dados] of partes) tx.set(r, { dados });
      const desconto = corpo.desconto;
      if (
        desconto &&
        (!["real", "percentual"].includes(desconto.tipo) ||
          !Number.isSafeInteger(desconto.valor) ||
          desconto.valor < 0 ||
          desconto.valor > (desconto.tipo === "percentual" ? 10000 : 1000000))
      )
        throw new Error("Desconto inválido.");
      const cadastro =
        !forcar && corpo.cadastro
          ? Object.fromEntries(
              ["cliente", "colegio", "turma"].map((campo) => [
                campo,
                String(corpo.cadastro[campo] ?? "")
                  .trim()
                  .slice(0, 100),
              ]),
            )
          : {};
      const validade =
        !forcar && corpo.cadastro?.validade
          ? validarValidadeEscolar(corpo.cadastro.validade)
          : validadeEscolar(base);
      const observacao =
        !forcar && corpo.cadastro?.observacao != null
          ? corpo.cadastro.observacao
          : base.observacao || "";
      if (typeof observacao !== "string" || observacao.length > 4000)
        throw Error("A observação deve ter até 4.000 caracteres.");
      const telefone = validarTelefoneCliente(
        !forcar && corpo.cadastro?.telefone != null ? corpo.cadastro.telefone : base.telefone || "",
      );
      alteracoesSalvas = {
        ...cadastro,
        validade,
        observacao,
        telefone,
        ...(desconto ? { desconto } : {}),
        itens,
        tabela,
        arquivos,
        avisos: forcar
          ? base.avisos
          : (corpo.avisos ?? []).slice(0, 40).map((v) => String(v).slice(0, 220)),
        fase: "Em revisão",
        versao: base.versao + 1,
      };
      tx.update(ref, alteracoesSalvas);
    });
    return lerOrcamento({
      id: ref.id,
      ref,
      exists: () => true,
      data: () => ({ ...base, ...alteracoesSalvas }),
    });
  }

  async function excluirOrcamento(ref, versao) {
    await runTransaction(db, async (tx) => {
      const anterior = await tx.get(ref);
      const base = versaoAtual(anterior, versao);
      if (base.fase !== "Excluindo") tx.update(ref, { fase: "Excluindo", versao: base.versao + 1 });
    });
    for (const grupo of ["escolar_precos", "escolar_originais"]) {
      const sub = collection(ref, grupo);
      let pagina;
      do {
        pagina = await listar(query(sub, limit(100)));
        const batch = writeBatch(db);
        for (const filho of pagina.docs) batch.delete(filho.ref);
        if (pagina.size) await batch.commit();
      } while (pagina.size === 100);
    }
    await deleteDoc(ref);
    return {};
  }

  const operacoes = {
    catalogo,
    async produtos_pagina({ pagina = 1, busca = "", unidade = "", atualizar = false }) {
      admin();
      if (atualizar) {
        limparCache();
        cursoresProdutos.clear();
      }
      pagina = Math.max(1, Math.min(10000, Math.trunc(Number(pagina)) || 1));
      const termo = normalizar(busca);
      // Busca por qualquer trecho e unidades personalizadas preservam a lógica
      // existente: catálogo completo apenas quando esses recursos são usados.
      if (termo || unidade || cache.get("catalogo")?.ate > Date.now()) {
        const produtos = (await catalogo()).filter(
          (p) => (!unidade || p.unidade === unidade) && normalizar(p.nome).includes(termo),
        );
        pagina = Math.min(pagina, Math.max(1, Math.ceil(produtos.length / 30)));
        return {
          pagina,
          itens: produtos.slice((pagina - 1) * 30, pagina * 30),
          anterior: pagina > 1,
          proxima: pagina * 30 < produtos.length,
        };
      }
      async function carregar(n) {
        return memorizar("produtos-pagina:" + n, async () => {
          const versao = geracao;
          const filtros = [orderBy("nome"), limit(31)];
          if (n > 1) {
            const anterior = await carregar(n - 1);
            if (!anterior.proxima) return anterior;
            filtros.push(startAfter(cursoresProdutos.get(n - 1)));
          }
          const snap = await listar(query(refs.produtos, ...filtros));
          if (versao !== geracao)
            throw new Error(
              "O catálogo foi atualizado durante a consulta. Atualize a página de produtos.",
            );
          if (snap.docs.length)
            cursoresProdutos.set(n, snap.docs[Math.min(29, snap.docs.length - 1)]);
          return {
            pagina: n,
            itens: snap.docs.slice(0, 30).map(registro),
            anterior: n > 1,
            proxima: snap.size > 30,
          };
        });
      }
      return carregar(pagina);
    },
    async pesquisar_produtos({ texto }) {
      const termo = String(texto ?? "")
        .trim()
        .slice(0, 100);
      if (termo.length < 3) return [];
      const catalogoEmMemoria = cache.get("catalogo");
      if (catalogoEmMemoria?.ate > Date.now())
        return (await catalogoEmMemoria.promessa)
          .filter((p) => normalizar(p.nome).includes(normalizar(termo)))
          .slice(0, 12);
      return memorizar("pesquisa:" + termo, async () => {
        const minusculo = termo.toLocaleLowerCase("pt-BR");
        const variantes = new Set([
          termo,
          minusculo,
          termo.toLocaleUpperCase("pt-BR"),
          minusculo[0].toLocaleUpperCase("pt-BR") + minusculo.slice(1),
        ]);
        for (const prefixo of variantes) {
          const snap = await listar(
            query(
              refs.produtos,
              where("nome", ">=", prefixo),
              where("nome", "<=", prefixo + "\uf8ff"),
              orderBy("nome"),
              limit(12),
            ),
          );
          if (snap.size) return snap.docs.map(registro);
        }
        return [];
      });
    },
    async identificar({ itens }, sinal) {
      const produtos = await catalogo();
      sinal?.throwIfAborted();
      const p = new Map(produtos.map((i) => [i.id, i]));
      const preparados = await Promise.all(
        itens.slice(0, MAX_ITENS).map(async (entrada) => {
          const item = itemEscolar(entrada);
          return {
            item,
            chave: await hash("reconhecimento:" + chaveAprendizado(item.texto)),
            antiga: await hash(normalizar(item.texto)),
          };
        }),
      );
      const associacoes = await buscarAssociacoes(preparados.map(({ chave }) => chave));
      const semAssociacao = preparados.filter(({ chave }) => !associacoes.get(chave));
      const antigas = await buscarAssociacoes(semAssociacao.map(({ antiga }) => antiga));
      const resultados = preparados.map(({ item, chave, antiga }) => {
        const associacao = associacoes.get(chave) || antigas.get(antiga);
        const resultado = identificar(item, produtos, associacao?.produtoId);
        // A disponibilidade aprendida acompanha a associação do texto com o produto.
        // A importação nova não traz esse campo, então usamos o valor memorizado.
        resultado.emFalta = item.emFalta || associacao?.emFalta === true;
        return {
          ...aplicarPrecos([resultado], p)[0],
          sugestoes: resultado.sugestoes,
        };
      });
      return { catalogoVazio: !produtos.length, itens: resultados };
    },
    async produto_memorizar({ produto: p }) {
      admin();
      return gravarProduto(validarProduto(p), "reusar");
    },
    async produto_salvar({ id, produto: p }) {
      admin();
      await gravarProduto(validarProduto(p), null, id);
      return {};
    },
    async produto_importar({ produtos, duplicados }) {
      admin();
      const unicos = new Map();
      for (const valor of produtos.slice(0, 200)) {
        const p = validarProduto(valor);
        unicos.set(await chaveProduto(p), p);
      }
      let gravados = 0;
      try {
        for (const p of unicos.values()) if (await gravarProduto(p, duplicados)) gravados++;
      } catch (erro) {
        if (gravados) {
          invalidarMutacao("produto_importar");
          try {
            canal?.postMessage({ alteracao: true });
          } catch {}
        }
        throw erro;
      }
      return { gravados, ignorados: produtos.length - gravados };
    },
    async produto_excluir({ ids }) {
      admin();
      await runTransaction(db, async (tx) => {
        const snaps = await Promise.all(
          [...new Set(ids.slice(0, 200))].map((id) => tx.get(produto(id))),
        );
        for (const p of snaps.filter((s) => s.exists())) {
          tx.delete(p.ref);
          tx.delete(doc(refs.chaves, p.data().chave));
        }
      });
      return {};
    },
    async associacoes() {
      admin();
      return memorizar("associacoes", async () =>
        (await listar(query(refs.associacoes, orderBy("texto"), limit(2000)))).docs.map(registro),
      );
    },
    async associar({ texto, textos = [], produtoId, emFalta = false }, _sinal, usuario) {
      admin();
      if (!idValido(produtoId)) throw new Error("Selecione um produto válido para memorizar.");
      const variantes = new Map();
      for (const valor of [texto, ...(Array.isArray(textos) ? textos.slice(0, 2) : [])]) {
        const nome = String(valor ?? "")
            .trim()
            .slice(0, 220),
          chave = "reconhecimento:" + chaveAprendizado(nome);
        if (chave !== "reconhecimento:") variantes.set(chave, nome);
      }
      if (!variantes.size) throw new Error("Informe o texto do material para memorizar.");
      const lote = writeBatch(db);
      for (const [chave, nome] of variantes)
        lote.set(doc(refs.associacoes, await hash(chave)), {
          texto: nome,
          produtoId,
          emFalta: emFalta === true,
          confirmadoPor: usuario.uid,
        });
      // O commit só resolve depois da confirmação do Firestore.
      await lote.commit();
      return { salvoNoBanco: true, produtoId, associacoes: variantes.size };
    },
    async desassociar({ id }) {
      admin();
      await deleteDoc(doc(refs.associacoes, id));
      return {};
    },
    async inicio(corpo, sinal, usuario) {
      const contador = doc(db, "escolar_contadores", "orcamentos");
      return runTransaction(db, async (tx) => {
        const anterior = await tx.get(contador);
        sinal?.throwIfAborted();
        const numero = (anterior.data()?.ultimo ?? 0) + 1;
        if (!Number.isSafeInteger(numero)) throw new Error("Limite da numeração atingido.");
        const ref = doc(refs.orcamentos, String(numero));
        tx.set(contador, { ultimo: numero });
        tx.set(ref, {
          dono: usuario.uid,
          numero,
          cliente: nome.slice(0, 100),
          criadoEm: serverTimestamp(),
          arquivos: [],
          itens: [],
          tabela: 1,
          avisos: [],
          fase: "Processando",
          versao: 1,
        });
        return { id: ref.id, versao: 1 };
      });
    },
    async orcamentos({ cursor, apenasMeus, tamanho, atualizar }, _sinal, usuario) {
      if (atualizar) limparCache();
      return memorizar("orcamentos:" + JSON.stringify([cursor, apenasMeus, tamanho]), async () => {
        const filtros = !isAdmin || apenasMeus ? [where("dono", "==", usuario.uid)] : [];
        filtros.push(orderBy("criadoEm", "desc"));
        let depois = cursor
          ? await memorizar("cursor:" + cursor, () => obter(doc(refs.orcamentos, cursor)))
          : null;
        const porPagina = 30;
        // Compatível com as regras atuais: cada consulta aceita até 21 documentos.
        const docs = [];
        while (docs.length < porPagina + 1) {
          const tamanhoLote = Math.min(21, porPagina + 1 - docs.length);
          const lote = await listar(
            query(
              refs.orcamentos,
              ...filtros,
              ...(depois ? [startAfter(depois)] : []),
              limit(tamanhoLote),
            ),
          );
          docs.push(...lote.docs);
          if (lote.size < tamanhoLote) break;
          depois = lote.docs.at(-1);
        }
        const snap = { docs, size: docs.length };
        for (const documento of snap.docs)
          guardarCache("cursor:" + documento.id, {
            ate: Date.now() + 120000,
            promessa: Promise.resolve(documento),
          });
        return {
          registros: await Promise.all(snap.docs.slice(0, porPagina).map(lerOrcamento)),
          proximo: snap.size > porPagina ? snap.docs[porPagina - 1].id : null,
        };
      });
    },
    async orcamento({ id }) {
      return lerOrcamento(await obter(doc(refs.orcamentos, id)));
    },
    async salvar(corpo, sinal, usuario) {
      const inicio = corpo.id
        ? corpo
        : { ...corpo, ...(await operacoes.inicio({}, sinal, usuario)) };
      return gravarOrcamento(doc(refs.orcamentos, inicio.id), inicio, false);
    },
    async reprecificar(corpo) {
      admin();
      return gravarOrcamento(doc(refs.orcamentos, corpo.id), corpo, true);
    },
    async status({ id, versao, status }) {
      admin();
      const ref = doc(refs.orcamentos, id);
      if (!["Finalizado", "Cancelado", "Aguardando revisão"].includes(status))
        throw new Error("Status inválido.");
      if (status === "Finalizado") {
        const o = await lerOrcamento(await obter(ref));
        if (!o.itens.length || o.avisos.length || o.resumo.confirmados < o.resumo.totalItens)
          throw new Error("Resolva as pendências antes de finalizar.");
      }
      await runTransaction(db, async (tx) => {
        const base = versaoAtual(await tx.get(ref), versao);
        if (base.fase === "Excluindo") throw new Error("Este orçamento está em exclusão.");
        tx.update(ref, {
          fase: status === "Aguardando revisão" ? "Em revisão" : status,
          versao: versao + 1,
        });
      });
      return lerOrcamento(await obter(ref));
    },
    excluir({ id, versao }) {
      return excluirOrcamento(doc(refs.orcamentos, id), versao);
    },
    async arquivo({ id, arquivo }) {
      const ref = doc(refs.orcamentos, id);
      const o = (await obter(ref)).data();
      const a = o?.arquivos.find((x) => x?.id === arquivo);
      if (!a || !Number.isInteger(a.partes) || a.partes < 1 || a.partes > 9)
        throw new Error("Arquivo não encontrado.");
      const partes = await Promise.all(
        Array.from({ length: a.partes }, (_, i) => obter(arquivoRef(ref, a.id, i))),
      );
      if (partes.some((p) => !p.exists())) throw new Error("Arquivo incompleto.");
      const base64 = partes.map((p) => p.data().dados).join("");
      const tipo = await tipoArquivo(
        new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))]),
      );
      return { base64, nome: String(a.nome), tipo };
    },
  };

  return async (op, corpo = {}, sinal) => {
    if (!Object.hasOwn(operacoes, op)) throw new Error("Operação inválida.");
    try {
      const usuario = await sessao();
      if (!usuario) throw new Error("Entre na sua conta para continuar.");
      if (donoCache !== usuario.uid) {
        limparCache();
        cursoresProdutos.clear();
        donoCache = usuario.uid;
      }
      sinal?.throwIfAborted();
      const mutacao =
        /^(produto_|associar$|desassociar$|inicio$|salvar$|reprecificar$|status$|excluir$)/.test(
          op,
        );
      const resultado = await operacoes[op](corpo, sinal, usuario);
      if (mutacao) {
        invalidarMutacao(op);
        try {
          canal?.postMessage({ alteracao: true });
        } catch {}
      }
      return resultado;
    } catch (e) {
      if (e.code === "permission-denied")
        throw new Error("Acesso recusado. Verifique a conta e as regras publicadas do Firebase.");
      if (e.code === "unavailable")
        throw new Error("O Firebase está indisponível. Verifique a conexão e tente novamente.");
      throw e;
    }
  };
}
