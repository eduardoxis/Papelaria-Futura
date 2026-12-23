import assert from "node:assert/strict";
import { test } from "node:test";
import {
  validadeEscolar,
  dadosValidadeEscolar,
  validarValidadeEscolar,
} from "../js/escolar-validade.js";
import { criarAcessoEscolar } from "../js/escolar-dados.js";
import { criarBancoEscolarTeste } from "./escolar-sdk-memoria.mjs";
test("validade padrão de 30 dias, virada do ano e calendário de São Paulo", () => {
  assert.equal(
    validadeEscolar({ criadoEm: "2026-12-09T12:00:00Z" }),
    "2027-01-08",
  );
  assert.equal(
    validadeEscolar({}, new Date("2026-12-31T02:00:00Z")),
    "2027-01-29",
  );
  assert.equal(
    validadeEscolar({ criadoEm: "2028-02-28T12:00:00Z" }),
    "2028-03-29",
  );
  assert.equal(
    dadosValidadeEscolar({
      criadoEm: "2026-12-09T12:00:00Z",
      validade: "2027-01-23",
    }).texto,
    "45 dias",
  );
  for (const valor of ["2026-02-30", "2026-13-01", "texto"])
    assert.throws(() => validarValidadeEscolar(valor));
});
test("a data escolhida fica no orçamento e sobrevive à reabertura e à atualização de preços", async () => {
  const b = criarBancoEscolarTeste(0),
    a = criarAcessoEscolar(b.sdk, b.db, () => ({ uid: "admin" }), {
      isAdmin: true,
    });
  let o = await a("salvar", {
    itens: [{ texto: "Lápis", quantidade: 1000, precoManualCentavos: 200 }],
    cadastro: {
      cliente: "Cliente",
      validade: "2027-01-23",
      observacao: "Aviso para o cliente\nSegunda linha.",
    },
  });
  assert.equal(o.validade, "2027-01-23");
  assert.equal(o.observacao, "Aviso para o cliente\nSegunda linha.");
  const outra = criarAcessoEscolar(b.sdk, b.db, () => ({ uid: "admin" }), {
    isAdmin: true,
  });
  assert.equal((await outra("orcamento", { id: o.id })).validade, "2027-01-23");
  o = await a("reprecificar", { id: o.id, versao: o.versao });
  assert.equal(o.validade, "2027-01-23");
  await assert.rejects(
    a("salvar", {
      id: o.id,
      versao: o.versao,
      itens: o.itens,
      cadastro: { validade: "2026-02-30" },
    }),
    /data de validade/,
  );
});
