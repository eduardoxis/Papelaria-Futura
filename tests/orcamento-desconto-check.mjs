import assert from "node:assert/strict";
import {
  calcularItemOrcamento,
  calcularTotaisOrcamento,
  lerTotaisOrcamento,
} from "../js/orcamento-totais.js";

const itens = [
  { quantidade: 2, valorUnitario: 25.15, valorTotal: 50.3 },
  { quantidade: 1, valorUnitario: 49.7, valorTotal: 49.7 },
];
const real = calcularTotaisOrcamento(itens, { tipo: "real", valor: 12.34 });
assert.equal(real.subtotalCentavos, 10000);
assert.equal(real.descontoCentavos, 1234);
assert.equal(real.totalCentavos, 8766);
assert.equal(real.valorTotal, 87.66);
assert.equal(real.subtotal, 100);
assert.deepEqual(real.desconto, { tipo: "real", valor: 12.34 });
const percentual = calcularTotaisOrcamento(itens, {
  tipo: "percentual",
  valor: 12.5,
});
assert.equal(percentual.descontoCentavos, 1250);
assert.equal(percentual.totalCentavos, 8750);
assert.deepEqual(percentual.desconto, { tipo: "percentual", valor: 12.5 });
const total = calcularTotaisOrcamento(itens, {
  tipo: "percentual",
  valor: 100,
});
assert.equal(total.totalCentavos, 0);
assert.equal(total.descontoCentavos, 10000);
const arredondado = calcularTotaisOrcamento(
  [{ quantidade: 1, valorUnitario: 0.3, valorTotal: 0.3 }],
  { tipo: "percentual", valor: 5 },
);
assert.equal(
  arredondado.descontoCentavos,
  2,
  "Arredondamento monetário deve ocorrer em centavos",
);
assert.equal(arredondado.totalCentavos, 28);
for (const desconto of [
  undefined,
  { tipo: "real", valor: 0 },
  { tipo: "percentual", valor: 0 },
]) {
  const zero = calcularTotaisOrcamento(itens, desconto);
  assert.equal(zero.totalCentavos, 10000);
  assert.equal(zero.descontoCentavos, 0);
  assert.deepEqual(zero.desconto, { tipo: "real", valor: 0 });
}
for (const desconto of [
  { tipo: "real", valor: -1 },
  { tipo: "percentual", valor: -1 },
  { tipo: "real", valor: 100.01 },
  { tipo: "percentual", valor: 100.01 },
  { tipo: "real", valor: NaN },
  { tipo: "real", valor: Infinity },
])
  assert.throws(
    () => calcularTotaisOrcamento(itens, desconto),
    "Desconto inválido deve impedir gravação e PDF",
  );
assert.equal(lerTotaisOrcamento({ itens, valorTotal: 100 }).valorTotal, 100);
assert.equal(
  lerTotaisOrcamento({
    itens,
    valorTotal: 87.66,
    desconto: { tipo: "real", valor: 12.34 },
  }).totalCentavos,
  8766,
);
assert.equal(
  lerTotaisOrcamento({ itens, valorTotal: 99.99 }).valorTotal,
  99.99,
  "Sem desconto, orçamento legado preserva seu total salvo",
);
assert.equal(
  calcularTotaisOrcamento([], { tipo: "real", valor: 0 }).totalCentavos,
  0,
);
console.log(
  "OK ORÇAMENTO/DESCONTO: R$, percentual, centavos, 100%, zero, valores inválidos e compatibilidade com totais antigos.",
);

const produto = {
  quantidade: 2,
  valorUnitario: 50,
  valorTotal: 100,
  descontoItem: { tipo: "percentual", valor: 10 },
};
assert.equal(calcularItemOrcamento(produto).valorTotal, 90);
assert.equal(
  calcularTotaisOrcamento([produto], { tipo: "percentual", valor: 10 })
    .valorTotal,
  81,
);
assert.equal(
  lerTotaisOrcamento({ itens: [produto], valorTotal: 100 }).valorTotal,
  90,
);
assert.equal(
  calcularItemOrcamento({
    ...produto,
    descontoItem: { tipo: "real", valor: 10 },
  }).valorTotal,
  90,
);
assert.equal(
  calcularItemOrcamento({
    ...produto,
    descontoItem: { tipo: "percentual", valor: 100 },
  }).valorTotal,
  0,
);
assert.throws(() =>
  calcularItemOrcamento({
    ...produto,
    descontoItem: { tipo: "real", valor: 101 },
  }),
);
assert.throws(() =>
  calcularItemOrcamento({
    ...produto,
    descontoItem: { tipo: "percentual", valor: 101 },
  }),
);
console.log(
  "OK DESCONTO/ITEM: valor por linha, percentual, zero, 100%, validação e combinação com desconto geral sem duplicidade.",
);

const porUnidade = {
  quantidade: 3,
  valorUnitario: 10,
  descontoItem: { tipo: "real", valor: 2, base: "unitario" },
};
const resultadoUnitario = calcularItemOrcamento(porUnidade);
assert.equal(resultadoUnitario.valorTotal, 24);
assert.equal(resultadoUnitario.valorUnitarioLiquido, 8);
assert.equal(resultadoUnitario.descontoUnitarioCentavos, 200);
assert.equal(resultadoUnitario.descontoItemCentavos, 600);
assert.equal(
  calcularTotaisOrcamento([porUnidade], { tipo: "percentual", valor: 10 })
    .valorTotal,
  21.6,
);
assert.equal(
  calcularItemOrcamento({ ...porUnidade, quantidade: 4 }).valorTotal,
  32,
);
assert.equal(
  calcularItemOrcamento({ ...porUnidade, valorUnitario: 12 }).valorTotal,
  30,
);
assert.equal(
  calcularItemOrcamento({
    ...porUnidade,
    descontoItem: { tipo: "percentual", valor: 20, base: "unitario" },
  }).valorTotal,
  24,
);
assert.equal(
  calcularItemOrcamento({
    ...porUnidade,
    quantidade: 3,
    valorUnitario: 0.05,
    descontoItem: { tipo: "percentual", valor: 10, base: "unitario" },
  }).valorTotal,
  0.12,
  "Arredondar a unidade antes de multiplicar",
);
assert.equal(
  calcularItemOrcamento({ ...porUnidade, quantidade: 1.5 }).valorTotal,
  12,
);
assert.equal(
  calcularItemOrcamento({
    ...porUnidade,
    descontoItem: { tipo: "percentual", valor: 100, base: "unitario" },
  }).valorTotal,
  0,
);
assert.equal(
  calcularItemOrcamento({
    ...porUnidade,
    descontoItem: { tipo: "real", valor: 0, base: "unitario" },
  }).valorTotal,
  30,
);
assert.throws(() =>
  calcularItemOrcamento({
    ...porUnidade,
    descontoItem: { tipo: "real", valor: 11, base: "unitario" },
  }),
);
assert.throws(() => calcularItemOrcamento({ ...porUnidade, quantidade: -1 }));
assert.equal(
  lerTotaisOrcamento({
    itens: [{ ...porUnidade, valorTotal: 28 }],
    valorTotal: 28,
  }).valorTotal,
  24,
  "Recalcular pela unidade, sem reutilizar total anterior",
);
assert.equal(
  calcularItemOrcamento({
    ...porUnidade,
    valorTotal: 24,
    descontoUnitarioCentavos: 200,
  }).valorTotal,
  24,
  "Não descontar duas vezes ao reabrir",
);
console.log(
  "OK DESCONTO/UNITÁRIO: R$, %, quantidade, preço, centavos, 100%, limite por unidade e históricos preservados.",
);
