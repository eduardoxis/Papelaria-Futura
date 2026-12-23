import assert from "node:assert/strict";
import { test } from "node:test";
import {
  validarTelefoneCliente,
  telefoneParaWhatsapp,
} from "../js/telefone-cliente.js";
import { criarAcessoEscolar } from "../js/escolar-dados.js";
import { criarBancoEscolarTeste } from "./escolar-sdk-memoria.mjs";
import { lerListaEscolarJson } from "../js/escolar-lista-json.js";

test("telefone opcional no cadastro e obrigatório para abrir a conversa", () => {
  assert.equal(validarTelefoneCliente(""), "");
  assert.throws(() => telefoneParaWhatsapp(""), /DDD/);
  assert.equal(telefoneParaWhatsapp("(61) 99918-4452"), "5561999184452");
  assert.equal(telefoneParaWhatsapp("+55 (61) 99918-4452"), "5561999184452");
  assert.equal(telefoneParaWhatsapp("(55) 99918-4452"), "5555999184452");
  assert.equal(telefoneParaWhatsapp("(61) 3333-4444"), "556133334444");
  for (const v of [
    "123",
    "telefone",
    "61999184452abc",
    "1".repeat(31),
    123,
    null,
  ]) {
    assert.throws(() => validarTelefoneCliente(v), /telefone|WhatsApp/);
  }
});

test("telefone persiste em outras sessões, mantém dados antigos e permite apagar o número", async () => {
  const b = criarBancoEscolarTeste(0),
    a = criarAcessoEscolar(b.sdk, b.db, () => ({ uid: "admin" }), {
      isAdmin: true,
    });
  let o = await a("salvar", {
    itens: [{ texto: "Lápis", quantidade: 1000, precoManualCentavos: 200 }],
    cadastro: { cliente: "Cliente", telefone: "(61) 99918-4452" },
  });
  const outra = criarAcessoEscolar(b.sdk, b.db, () => ({ uid: "admin" }), {
    isAdmin: true,
  });
  assert.equal(
    (await outra("orcamento", { id: o.id })).telefone,
    "(61) 99918-4452",
  );
  o = await a("salvar", {
    id: o.id,
    versao: o.versao,
    itens: o.itens,
    cadastro: { cliente: "Cliente alterado" },
  });
  assert.equal(o.telefone, "(61) 99918-4452");
  o = await a("reprecificar", { id: o.id, versao: o.versao });
  assert.equal(o.telefone, "(61) 99918-4452");
  await assert.rejects(
    a("salvar", {
      id: o.id,
      versao: o.versao,
      itens: o.itens,
      cadastro: { telefone: "12" },
    }),
    /DDD/,
  );
  assert.equal(
    (await outra("orcamento", { id: o.id })).telefone,
    "(61) 99918-4452",
  );
  o = await a("salvar", {
    id: o.id,
    versao: o.versao,
    itens: o.itens,
    cadastro: { cliente: "Cliente alterado", telefone: "" },
  });
  assert.equal((await outra("orcamento", { id: o.id })).telefone, "");
  assert.equal(o.cliente, "Cliente alterado");
});

test("importação JSON aceita o telefone sem transformar contatos em materiais", () => {
  const o = lerListaEscolarJson(
    JSON.stringify({
      cliente: "Cliente JSON",
      telefone: "(61) 99918-4452",
      itens: [{ descricao: "Lápis", quantidade: 2, unidade: "UN" }],
    }),
  );
  assert.equal(o.cadastro.telefone, "(61) 99918-4452");
  assert.equal(o.itens.length, 1);
});
