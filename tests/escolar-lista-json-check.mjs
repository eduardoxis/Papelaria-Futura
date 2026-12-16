import assert from "node:assert/strict";
import { test } from "node:test";
import {
  lerListaEscolarJson,
  unidadeListaJson,
  PROMPT_LISTA_ESCOLAR,
} from "../js/escolar-lista-json.js";
import { UNIDADES } from "../js/escolar-core.js";
import { criarAcessoEscolar } from "../js/escolar-dados.js";
import { criarBancoEscolarTeste } from "./escolar-sdk-memoria.mjs";

test("importa o JSON dos orçamentos e normaliza exclusivamente unidades existentes", () => {
  const { itens } = lerListaEscolarJson(
    "\uFEFF" +
      JSON.stringify([
        {
          descricao: "Lápis preto",
          quantidade: 2,
          unidade: "und",
          valorUnitario: 1.5,
          produtoId: "id-nao-confiavel",
          status: "identificado",
        },
        { descricao: "Palitos de picolé", quantidade: 3, unidade: "pct" },
        { descricao: "TNT azul", quantidade: 0.5, unidade: "metro" },
      ]),
  );
  assert.deepEqual(
    itens.map((i) => i.unidade),
    ["UN", "PCT", "M"],
  );
  assert.deepEqual(
    itens.map((i) => i.quantidade),
    [2000, 3000, 500],
  );
  assert.equal(itens[0].precoManualCentavos, 150);
  assert.ok(!("produtoId" in itens[0]) && !("status" in itens[0]));
  assert.ok(itens.every((i) => UNIDADES.includes(i.unidade)));
});
test("mantém UN e quantidade 1 como padrões e avisa sobre unidade não reconhecida", () => {
  const r = lerListaEscolarJson(
    JSON.stringify({
      itens: [{ descricao: "Borracha", unidade: "INVENTADA" }],
    }),
  );
  assert.equal(r.itens[0].unidade, "UN");
  assert.equal(r.itens[0].quantidade, 1000);
  assert.equal(r.itens[0].quantidadePadrao, true);
  assert.equal(r.itens[0].unidadeInferida, true);
  assert.ok(r.avisos[0].includes("unidade não prevista"));
  assert.equal(unidadeListaJson("quilogramas"), "KG");
  assert.equal(unidadeListaJson("qualquer coisa"), null);
});
test("CVO importa somente coletivo e não aceita itens sem classificação", () => {
  const itens = [
    { descricao: "Papel A4", secao: "COLETIVO" },
    { descricao: "Agenda", secao: "INDIVIDUAL" },
    { descricao: "Tesoura" },
  ];
  const r = lerListaEscolarJson(JSON.stringify({ colegio: "CVO", itens }));
  assert.equal(r.itens.length, 1);
  assert.equal(r.itens[0].texto, "Papel A4");
  assert.ok(r.avisos[0].includes("2 material"));
  assert.equal(
    lerListaEscolarJson(JSON.stringify(itens), { colegio: "CVO" }).itens.length,
    1,
  );
  assert.throws(
    () =>
      lerListaEscolarJson(
        JSON.stringify({ colegio: "CVO", itens: [{ descricao: "Agenda" }] }),
      ),
    /Nenhum material coletivo/,
  );
});
test("rejeita arquivos inválidos e limites antes de consultar o banco", () => {
  for (const texto of [
    "{",
    "null",
    "{}",
    "[]",
    JSON.stringify([{ descricao: "Lápis", quantidade: -1 }]),
    JSON.stringify([{ descricao: "Lápis", valorUnitario: -1 }]),
    JSON.stringify([{ descricao: "()" }]),
    JSON.stringify(Array.from({ length: 151 }, () => ({ descricao: "Lápis" }))),
  ])
    assert.throws(() => lerListaEscolarJson(texto));
  assert.ok(PROMPT_LISTA_ESCOLAR.includes(UNIDADES.join(", ")));
});
test("preço do catálogo prevalece sobre preço importado e a lista pode ser salva e reaberta", async () => {
  const b = criarBancoEscolarTeste(0),
    a = criarAcessoEscolar(b.sdk, b.db, () => ({ uid: "admin" }), {
      isAdmin: true,
    });
  const p = await a("produto_memorizar", {
    produto: { nome: "Lápis preto", unidade: "UN", valorUnitario: "2,50" },
  });
  const leitura = lerListaEscolarJson(
    JSON.stringify({
      cliente: "Cliente JSON",
      itens: [
        {
          descricao: p.nome,
          quantidade: 2,
          unidade: "UND",
          valorUnitario: 0.01,
        },
      ],
    }),
  );
  const resultado = await a("identificar", { itens: leitura.itens });
  assert.equal(resultado.itens[0].valorCentavos, 250);
  const salvo = await a("salvar", {
    itens: resultado.itens,
    cadastro: leitura.cadastro,
  });
  const reaberto = await a("orcamento", { id: salvo.id });
  assert.equal(reaberto.cliente, "Cliente JSON");
  assert.equal(reaberto.resumo.totalCentavos, 500);
});
