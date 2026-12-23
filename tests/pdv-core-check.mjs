import fs from "node:fs";
import assert from "node:assert/strict";
import vm from "node:vm";
const url = (s) =>
  "data:text/javascript;base64," + Buffer.from(s).toString("base64");
const vc = url(
  fs.readFileSync(
    new URL("../js/vendas-comissoes-core.js", import.meta.url),
    "utf8",
  ),
);
const m = await import(
  url(
    fs
      .readFileSync(new URL("../js/pdv-core.js", import.meta.url), "utf8")
      .replaceAll("./vendas-comissoes-core.js", vc),
  )
);
const v = {
  id: "v1",
  total: 32.4,
  subtotal: 34.4,
  descontoItens: 0,
  descontoTotal: 2,
  acrescimo: 0,
  status: "concluida",
  pago: true,
  formaPagamento: "Dinheiro",
  recebidoCentavos: 5000,
  trocoCentavos: 1760,
  vendedorId: "u1",
  vendedorNome: "Nome original",
  itens: [
    {
      nome: "Produto com descrição completa",
      codigo: "SKU1",
      qtd: 2,
      unitario: 17.2,
      total: 34.4,
      descontoValor: 0,
    },
  ],
};
const c = { percentualBps: 500, excluirFrete: true, pagoCentavos: 0 };
const s = { inicialCentavos: 10000, resumo: m.resumoVazio(), vendedores: {} };
const a = m.aplicarContribuicao(s, v, c);
assert.equal(a.resumo.comissaoValida, 162);
assert.equal(a.resumo.dinheiro, 3240);
assert.equal(m.dinheiroEsperado({ ...s, resumo: a.resumo }), 13240);
assert.equal(a.resumo.itens, 2);
const mixed = {
  ...v,
  pagamentos: {
    dinheiro: 1240,
    pix: 2000,
    debito: 0,
    credito: 0,
    outros: 0,
    fiado: 0,
  },
};
assert.equal(m.pagamentosVenda(mixed).pix, 2000);
assert.throws(() =>
  m.pagamentosVenda({ ...mixed, pagamentos: { dinheiro: 100 } }),
);
const b = m.aplicarContribuicao(
  { ...s, resumo: a.resumo, vendedores: a.vendedores },
  { ...v, status: "cancelada" },
  c,
  a.contribuicao,
);
assert.equal(b.resumo.liquido, 0);
assert.equal(b.resumo.canceladas, 3240);
assert.equal(b.resumo.comissaoValida, 0);
assert.equal(b.resumo.dinheiro, 3240);
assert.equal(
  m.dinheiroEsperado({
    ...s,
    resumo: { ...b.resumo, devolucoesDinheiro: 3240 },
  }),
  10000,
);
assert.equal(m.conferirFechamento(s, 10010).situacao, "Sobra");
assert.equal(m.conferirFechamento(s, 9990).situacao, "Falta");
assert.equal(m.conferirFechamento(s, 10000).situacao, "Sem diferença");
assert.throws(() => m.conferirFechamento(s, -1));
const recibo = m.dadosComprovante(
  v,
  { nome: "Papelaria Futura" },
  "2026-11-04",
);
assert.equal(recibo.totalCentavos, 3240);
assert.equal(recibo.trocoCentavos, 1760);
assert.equal(recibo.itens[0].codigo, "SKU1");
v.itens[0].nome = "Nome modificado";
v.vendedorNome = "Outra pessoa";
assert.equal(recibo.itens[0].nome, "Produto com descrição completa");
assert.equal(recibo.vendedor, "Nome original");
const legado = m.dadosComprovante(
  {
    ...v,
    recebidoCentavos: undefined,
    trocoCentavos: undefined,
    valorRecebido: 50,
    troco: 17.6,
  },
  { nome: "Papelaria Futura" },
  "2026-11-04",
);
assert.equal(legado.recebidoCentavos, 5000);
assert.equal(legado.trocoCentavos, 1760);
const moduloPdv = new URL("../js/pdv-core.js", import.meta.url).href;
const documentos = await import(
  url(
    fs
      .readFileSync(new URL("../js/pdv-documentos.js", import.meta.url), "utf8")
      .replaceAll("./pdv-core.js", moduloPdv)
      .replaceAll(
        "./loading.js",
        new URL("../js/loading.js", import.meta.url).href,
      ),
  )
);
globalThis.location = { href: "https://papelaria.test/" };
const topConta = {
  ...v,
  formaPagamento: "Top Conta",
  recebidoCentavos: 3240,
  trocoCentavos: 0,
};
const resumoTop = m.aplicarContribuicao(s, topConta, c);
assert.equal(resumoTop.resumo.outros, 3240);
assert.equal(resumoTop.resumo.dinheiro, 0);
assert.equal(resumoTop.resumo.fiado, 0);
assert.equal(resumoTop.resumo.comissaoValida, 162);
assert.equal(m.dinheiroEsperado({ ...s, resumo: resumoTop.resumo }), 10000);
const cupomTop = m.dadosComprovante(
  topConta,
  { nome: "Papelaria Futura" },
  "2026-12-15",
);
for (const formato of ["a4", "58", "80"])
  assert.match(documentos.htmlComprovante(cupomTop, formato), /Top Conta/);
const vendaAntiga = {
  ...v,
  clienteNome: "Cliente de teste",
  cpfCnpj: "00123456789",
  comprovante: {
    ...recibo,
    cliente: "Cliente de teste",
    observacao: "Retirar <na loja>",
  },
};
delete vendaAntiga.comprovante.cpfCnpj;
const comprovanteAntigo = documentos.comprovanteDaVenda(vendaAntiga);
for (const formato of ["a4", "58", "80"]) {
  const html = documentos.htmlComprovante(comprovanteAntigo, formato);
  assert.match(html, /CPF do cliente: 001\.234\.567-89/);
  assert.match(html, /Cliente de teste/);
  assert.ok(html.includes("01.064.836/0001-12"), "CNPJ da loja em " + formato);
  assert.match(html, /Observação:<\/b> Retirar &lt;na loja&gt;/);
}
const caixa = fs.readFileSync(
  new URL("../js/caixa.js", import.meta.url),
  "utf8",
);
const inicio = caixa.indexOf("function calcularTotais() {"),
  fim = caixa.indexOf("\nfunction renderTudo()", inicio);
const contexto = {
  _itens: [{ unitario: 0.1, qtd: 3, descontoValor: 0 }],
  _descontoTotalTipo: "PCT",
  _descontoTotalValor: 2.345,
  _acrescimoTipo: "RS",
  _acrescimoValor: 0,
  centavos: (n) => Math.round((n + Number.EPSILON) * 100),
};
vm.createContext(contexto);
vm.runInContext(caixa.slice(inicio, fim), contexto);
assert.equal(contexto.calcularTotais().total, 0.29);
const code = fs.readFileSync(
  new URL("../js/pdv-ui.js", import.meta.url),
  "utf8",
);
assert.ok(code.includes('value="a4">A4'));
assert.ok(code.includes('value="58"'));
assert.ok(code.includes('value="80"'));
assert.ok(!caixa.includes("_pedirSenhaComissao("));
console.log(
  "OK PDV/CORE: centavos, pagamentos mistos, troco, comissão fora da gaveta, cancelamento, devolução, sobra/falta, snapshots independentes de cadastros, dados antigos e A4/58/80.",
);

assert.equal(
  m.dadosComprovante(v, { cnpj: "  " }, "2026-11-24").empresa.cnpj,
  "01.064.836/0001-12",
);
