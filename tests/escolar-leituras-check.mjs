import assert from "node:assert/strict";
import { test } from "node:test";
import { criarAcessoEscolar } from "../js/escolar-dados.js";
import { criarBancoEscolarTeste } from "./escolar-sdk-memoria.mjs";
function ambiente(n = 300) {
  const banco = criarBancoEscolarTeste(n);
  let uid = "admin";
  const acessar = criarAcessoEscolar(banco.sdk, banco.db, () => ({ uid }), {
    isAdmin: true,
  });
  return { ...banco, acessar, conta: (v) => (uid = v) };
}
test("paginação consulta 31 documentos para mostrar 30, volta sem leitura e percorre todo catálogo", async () => {
  const a = ambiente();
  let r = await a.acessar("produtos_pagina");
  assert.equal(r.itens.length, 30);
  assert.equal(a.consultas.length, 1);
  assert.equal(a.consultas[0].quantidade, 31);
  assert.equal(a.consultas[0].limite, 31);
  const ids = r.itens.map((p) => p.id);
  for (let pagina = 2; r.proxima; pagina++) {
    r = await a.acessar("produtos_pagina", { pagina });
    ids.push(...r.itens.map((p) => p.id));
  }
  assert.equal(ids.length, 300);
  assert.equal(new Set(ids).size, 300);
  assert.equal(r.itens.length, 30);
  const antes = a.consultas.length;
  await a.acessar("produtos_pagina", { pagina: 1 });
  await a.acessar("produtos_pagina", { pagina: 2 });
  assert.equal(a.consultas.length, antes);
  assert.ok(a.consultas.every((q) => q.limite === 31));
});
test("consultas simultâneas, busca, filtros e identificação reaproveitam catálogo e associações", async () => {
  const a = ambiente(22);
  await Promise.all(Array.from({ length: 25 }, () => a.acessar("catalogo")));
  assert.equal(a.consultas.length, 1);
  const r = await a.acessar("produtos_pagina", {
    busca: "Material 00",
    unidade: "UN",
  });
  assert.equal(r.itens.length, 5);
  assert.ok(r.itens.every((p) => p.unidade === "UN"));
  await a.acessar("pesquisar_produtos", { texto: "Material" });
  assert.equal(a.consultas.length, 1);
  const itens = Array.from({ length: 20 }, () => ({
    texto: "Material 000",
    quantidade: 1000,
  }));
  await a.acessar("identificar", { itens });
  assert.equal(a.leituras.length, 2);
  await a.acessar("identificar", { itens });
  assert.equal(a.leituras.length, 2);
  assert.equal(a.consultas.length, 1);
});
test("atualizar, alteração de produto, troca de conta e erro não deixam cache incorreto", async () => {
  const a = ambiente(8);
  await a.acessar("produtos_pagina");
  await a.acessar("produtos_pagina", { atualizar: true });
  assert.equal(a.consultas.length, 2);
  const p = (await a.acessar("produtos_pagina")).itens[0];
  await a.acessar("produto_excluir", { ids: [p.id] });
  const r = await a.acessar("produtos_pagina");
  assert.equal(r.itens.length, 7);
  assert.equal(r.proxima, false);
  assert.ok(!r.itens.some((i) => i.id === p.id));
  const antes = a.consultas.length;
  a.conta("outra-conta");
  await a.acessar("produtos_pagina");
  assert.equal(a.consultas.length, antes + 1);
  a.falhar();
  await assert.rejects(
    a.acessar("produtos_pagina", { atualizar: true }),
    /Falha/,
  );
  await a.acessar("produtos_pagina");
  assert.equal(a.consultas.length, antes + 2);
});
test("cache expira em dois minutos e criação ou edição atualiza os produtos", async () => {
  const a = ambiente(2);
  await a.acessar("catalogo");
  await a.acessar("produto_salvar", {
    produto: { nome: "Produto novo", unidade: "UN", valorUnitario: "3,50" },
  });
  let produtos = await a.acessar("catalogo");
  assert.equal(produtos.length, 3);
  const p = produtos.find((p) => p.nome === "Produto novo");
  await a.acessar("produto_salvar", {
    id: p.id,
    produto: { nome: p.nome, unidade: "UN", valorUnitario: "4,50" },
  });
  produtos = await a.acessar("catalogo");
  assert.equal(produtos.find((i) => i.id === p.id).valorCentavos, 450);
  const antes = a.consultas.length,
    agora = Date.now;
  try {
    Date.now = () => agora() + 120001;
    await a.acessar("catalogo");
    assert.equal(a.consultas.length, antes + 1);
  } finally {
    Date.now = agora;
  }
});
test("histórico volta sem reler preços e cursores, mas abrir um orçamento continua consultando sua versão", async () => {
  const a = ambiente(1);
  for (let i = 0; i < 35; i++)
    a.documentos.set("escolar_orcamentos/" + i, {
      numero: i,
      dono: "admin",
      tabela: 1,
      itens: [
        {
          id: "item-valido-123",
          texto: "Material",
          quantidade: 1000,
          produtoId: "produto-00000",
        },
      ],
      arquivos: [],
      avisos: [],
      fase: "Em revisão",
      versao: 1,
      criadoEm: { toDate: () => new Date(2026, 0, i + 1) },
    });
  for (let i = 0; i < 35; i++)
    a.documentos.set(
      "escolar_orcamentos/" + i + "/escolar_precos/1_produto-00000",
      { nome: "Preço original", unidade: "UN", valorCentavos: 299 },
    );
  const r = await a.acessar("orcamentos", { tamanho: 30 });
  assert.equal(r.registros.length, 30);
  assert.equal(a.leituras.length, 30);
  await a.acessar("orcamentos", { tamanho: 30 });
  assert.equal(a.consultas.length, 2);
  assert.equal(a.leituras.length, 30);
  const proxima = await a.acessar("orcamentos", {
    tamanho: 30,
    cursor: r.proximo,
  });
  assert.equal(proxima.registros.length, 5);
  assert.equal(a.leituras.length, 35);
  a.documentos.set("escolar_produtos/produto-00000", {
    nome: "Produto alterado",
    unidade: "UN",
    valorCentavos: 10000,
  });
  assert.equal(
    (await a.acessar("orcamento", { id: "0" })).resumo.totalCentavos,
    299,
  );
  assert.equal(a.leituras.length, 36);
  const antesSalvar = a.leituras.length;
  await a.acessar("salvar", {
    id: "0",
    versao: 1,
    itens: a.documentos.get("escolar_orcamentos/0").itens,
    desconto: { tipo: "real", valor: 1 },
  });
  const lidas = a.leituras.slice(antesSalvar);
  assert.ok(
    lidas.every(
      (p) => !p.includes("escolar_precos") && !p.startsWith("escolar_produtos"),
    ),
  );
  const antes = a.consultas.length;
  await a.acessar("orcamentos", { tamanho: 30, atualizar: true });
  assert.equal(a.consultas.length, antes + 2);
});
test("salvar e reabrir preserva valores preenchidos mas não soma materiais em falta", async () => {
  const a = ambiente(1),
    inicio = await a.acessar("inicio");
  const itens = [
    { texto: "Disponível", quantidade: 2000, precoManualCentavos: 500 },
    {
      texto: "Manual em falta",
      quantidade: 3000,
      precoManualCentavos: 900,
      emFalta: true,
    },
    {
      texto: "Catálogo em falta",
      quantidade: 4000,
      produtoId: "produto-00000",
      emFalta: true,
    },
  ];
  const salvo = await a.acessar("salvar", { ...inicio, itens });
  assert.equal(salvo.resumo.totalCentavos, 1000);
  const aberto = await a.acessar("orcamento", { id: salvo.id });
  assert.equal(aberto.resumo.totalCentavos, 1000);
  assert.equal(aberto.itens[1].precoManualCentavos, 900);
  assert.ok(
    aberto.itens
      .filter((i) => i.emFalta)
      .every((i) => i.subtotalCentavos === 0),
  );
});
