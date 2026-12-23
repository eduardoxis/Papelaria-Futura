import assert from "node:assert/strict";
import { criarAcessoEscolar } from "../js/escolar-dados.js";
import { criarBancoEscolarTeste } from "./escolar-sdk-memoria.mjs";
const b = criarBancoEscolarTeste(0);
const acesso = () =>
  criarAcessoEscolar(b.sdk, b.db, () => ({ uid: "admin" }), { isAdmin: true });
const equipe = acesso();
const produto = {
  nome: "Régua flexível 30 cm",
  unidade: "UN",
  valorUnitario: "4,50",
};
const p = await equipe("produto_memorizar", { produto });
const repetido = await equipe("produto_memorizar", { produto });
assert.equal(p.id, repetido.id);
assert.equal(
  [...b.documentos.keys()].filter((k) => k.startsWith("escolar_produtos/"))
    .length,
  1,
);
const original = "Pedido da professora",
  corrigido = "Material selecionado para a escola";
const entrada = (texto) => ({ texto, quantidade: 2000, unidade: "UN" });
let r = await equipe("identificar", { itens: [entrada(original)] });
assert.notEqual(r.itens[0].status, "identificado");
const memoria = await equipe("associar", {
  texto: original,
  textos: [original, corrigido],
  produtoId: p.id,
});
assert.deepEqual(memoria, {
  salvoNoBanco: true,
  produtoId: p.id,
  associacoes: 2,
});
assert.equal(
  [...b.documentos.keys()].filter((k) => k.startsWith("escolar_associacoes/"))
    .length,
  2,
);
// Uma sessão nova lê o aprendizado persistido, sem depender da memória da tela anterior.
const outraTela = acesso();
r = await outraTela("identificar", {
  itens: [entrada(original), entrada(corrigido)],
});
assert.ok(
  r.itens.every(
    (i) =>
      i.status === "identificado" &&
      i.produtoId === p.id &&
      i.valorCentavos === 450,
  ),
);
const salvo = await equipe("salvar", { itens: [r.itens[0]] });
await equipe("produto_salvar", {
  id: p.id,
  produto: { ...produto, valorUnitario: "9,00" },
});
r = await equipe("identificar", { itens: [entrada(original)] });
assert.equal(r.itens[0].valorCentavos, 900);
assert.equal(
  (await equipe("orcamento", { id: salvo.id })).resumo.totalCentavos,
  900,
);
const antes = b.gravacoes.length;
await equipe("associar", {
  texto: "Régua",
  textos: ["regua", "RÉGUA"],
  produtoId: p.id,
});
assert.equal(
  b.gravacoes.length - antes,
  1,
  "Acentos e caixa não devem duplicar a mesma associação",
);
const cliente = criarAcessoEscolar(b.sdk, b.db, () => ({ uid: "cliente" }));
await assert.rejects(
  cliente("associar", { texto: original, produtoId: p.id }),
  /administrativo/,
);
assert.equal(
  (await cliente("identificar", { itens: [entrada(corrigido)] })).itens[0]
    .produtoId,
  p.id,
);
const associacoes = await equipe("associacoes");
await equipe("desassociar", {
  id: associacoes.find((a) => a.texto === corrigido).id,
});
assert.notEqual(
  (await equipe("identificar", { itens: [entrada(corrigido)] })).itens[0]
    .status,
  "identificado",
);
console.log(
  "OK APRENDIZADO: cadastro sem duplicação, texto original/corrigido persistentes, reutilização em nova sessão, preços atuais sem alterar histórico, permissões e desfazer associação.",
);

// Uma falha de gravação não pode gerar um comprovante de memorização.
const falha = criarBancoEscolarTeste(0);
falha.sdk.writeBatch = () => ({
  set() {},
  commit: async () => {
    const e = new Error("Sem permissão");
    e.code = "permission-denied";
    throw e;
  },
});
const acessoFalha = criarAcessoEscolar(
  falha.sdk,
  falha.db,
  () => ({ uid: "admin" }),
  { isAdmin: true },
);
await assert.rejects(
  acessoFalha("associar", { texto: original, produtoId: p.id }),
  /Acesso recusado/,
);
assert.equal(
  [...falha.documentos.keys()].filter((k) =>
    k.startsWith("escolar_associacoes/"),
  ).length,
  0,
);
