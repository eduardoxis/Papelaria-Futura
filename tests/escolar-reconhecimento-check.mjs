import assert from "node:assert/strict";
import { test } from "node:test";
import {
  identificar,
  chaveAprendizado,
  normalizar,
} from "../js/escolar-core.js";
import { criarAcessoEscolar } from "../js/escolar-dados.js";
import { criarBancoEscolarTeste } from "./escolar-sdk-memoria.mjs";
const p = (nome, unidade = "UN") => ({
  id: "produto-teste-" + nome,
  nome,
  unidade,
  valorCentavos: 500,
});

test("reconhece o único produto compatível mesmo com palavras adicionais no cadastro", () => {
  for (const [texto, nome] of [
    ["Borracha branca", "Borracha branca escolar"],
    ["Caneta azul", "Caneta esferográfica azul"],
    ["Pasta plástica", "Pasta plástico transparente"],
    ["Pincéis nº 4", "Pincel nº 4 escolar"],
  ]) {
    assert.equal(
      identificar({ texto, quantidade: 2000, unidade: "UN" }, [p(nome)]).status,
      "identificado",
      texto,
    );
  }
});
test("mantém confirmação entre variantes e bloqueia características contraditórias", () => {
  assert.equal(
    identificar({ texto: "Caneta azul", quantidade: 1000 }, [
      p("Caneta azul gel"),
      p("Caneta esferográfica azul"),
    ]).status,
    "confirmar",
  );
  for (const [texto, nome] of [
    ["Apontador com depósito", "Apontador sem depósito"],
    ["Tesoura sem ponta", "Tesoura ponta fina"],
    ["Caderno capa dura", "Caderno capa mole"],
    ["Pincel nº 4", "Pincel nº 6"],
  ]) {
    const produto = p(nome);
    assert.notEqual(
      identificar({ texto, quantidade: 1000 }, [produto], produto.id).status,
      "identificado",
      texto,
    );
  }
});
test("unidade padrão pode seguir o catálogo, mas unidade informada não é substituída", () => {
  const produto = p("Lápis de cor 12 cores", "CX");
  assert.equal(
    identificar(
      {
        texto: produto.nome,
        quantidade: 2000,
        unidade: "UN",
        unidadeInferida: true,
      },
      [produto],
    ).unidade,
    "CX",
  );
  assert.equal(
    identificar({ texto: produto.nome, quantidade: 2000, unidade: "UN" }, [
      produto,
    ]).status,
    "confirmar",
  );
  assert.equal(
    identificar(
      { texto: produto.nome + " UN", quantidade: 2000, unidadeInferida: true },
      [produto],
    ).status,
    "confirmar",
  );
  const resma = p("Papel A4 500 folhas", "RESMA");
  assert.equal(
    identificar({ texto: "Papel A4", quantidade: 1000000, unidade: "FOLHA" }, [
      resma,
    ]).quantidade,
    2000,
  );
});
test("a correção memorizada é reutilizada em outra sessão e com ordem diferente das palavras", async () => {
  const b = criarBancoEscolarTeste(0),
    criar = () =>
      criarAcessoEscolar(b.sdk, b.db, () => ({ uid: "admin" }), {
        isAdmin: true,
      });
  const a = criar();
  const produto = await a("produto_memorizar", {
    produto: {
      nome: "Caderno 96 folhas capa dura",
      unidade: "UN",
      valorUnitario: "12,00",
    },
  });
  await a("associar", {
    texto: "Cadernos grandes de capa dura 96 folhas",
    produtoId: produto.id,
  });
  const outra = criar();
  const itens = [
    {
      texto: "96 folhas caderno grande capa dura",
      quantidade: 4000,
      unidade: "UN",
    },
  ];
  assert.equal(
    chaveAprendizado("Cadernos grandes capa dura 96 folhas"),
    chaveAprendizado(itens[0].texto),
  );
  const r = await outra("identificar", { itens });
  assert.equal(r.itens[0].produtoId, produto.id);
  assert.equal(r.itens[0].valorCentavos, 1200);
  const antes = b.leituras.length;
  await outra("identificar", {
    itens: [{ ...itens[0], texto: "caderno grande capa dura 96 folhas" }],
  });
  assert.equal(
    b.leituras.length,
    antes,
    "Variações já conhecidas reaproveitam a mesma consulta em cache",
  );
});
test("associações antigas continuam funcionando sem migração", async () => {
  const b = criarBancoEscolarTeste(0),
    a = criarAcessoEscolar(b.sdk, b.db, () => ({ uid: "admin" }), {
      isAdmin: true,
    });
  const produto = await a("produto_memorizar", {
    produto: {
      nome: "Régua flexível 30 cm",
      unidade: "UN",
      valorUnitario: "4,50",
    },
  });
  const texto = "Pedido antigo da professora";
  const chave = [
    ...new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(normalizar(texto)),
      ),
    ),
  ]
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("");
  b.documentos.set("escolar_associacoes/" + chave, {
    texto,
    produtoId: produto.id,
    confirmadoPor: "admin",
  });
  assert.equal(
    (await a("identificar", { itens: [{ texto, quantidade: 1000 }] })).itens[0]
      .produtoId,
    produto.id,
  );
});

test("a memória preserva a associação entre cada número e sua característica", () => {
  assert.notEqual(
    chaveAprendizado("Caderno 10 folhas 20 cores"),
    chaveAprendizado("Caderno 20 folhas 10 cores"),
  );
  assert.notEqual(
    chaveAprendizado("Caderno grande"),
    chaveAprendizado("Caderno pequeno"),
  );
});

test("não escolhe capacidade de embalagem ou número de folhas que a lista não informou", () => {
  for (const [texto, nome, unidade] of [
    ["Papel A4", "Papel A4 500 folhas", "RESMA"],
    ["Caderno capa dura", "Caderno capa dura 96 folhas", "UN"],
  ]) {
    assert.equal(
      identificar(
        { texto, quantidade: 1000, unidade: "UN", unidadeInferida: true },
        [p(nome, unidade)],
      ).status,
      "confirmar",
    );
  }
});
