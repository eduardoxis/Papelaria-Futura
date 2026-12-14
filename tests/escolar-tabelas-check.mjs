import assert from "node:assert/strict";
import { test } from "node:test";
import { extrairLinhas, identificar } from "../js/escolar-core.js";
import {
  textoPosicionadoOcr,
  regioesTabelasOcr,
} from "../js/escolar-ocr-layout.js";
import {
  dividirMaterial,
  unirMateriais,
  validarLeitura,
} from "../js/escolar-conferencia.js";

test("não une o caderno seguinte à descrição que termina com cor", () => {
  const r = extrairLinhas(
    "1 Caixa de lápis de cor\n4 Cadernos grandes (capa dura 96 folhas)",
  );
  assert.equal(r.length, 2);
  assert.deepEqual(
    r.map((i) => i.quantidade),
    [1000, 4000],
  );
  assert.equal(r[1].texto, "Cadernos grandes capa dura 96 folhas");
  assert.equal(
    extrairLinhas(
      "1 Caixa de lápis de cor\nCadernos grandes (capa dura 96 folhas)",
    ).length,
    2,
  );
});
test("separa pincéis compostos sem tratar o total da coluna como quantidade de um deles", () => {
  for (const texto of [
    "2 1 Pincel nº 4 e 1 Pincel nº 6",
    "1 Pincel nº 4 e 1 Pincel nº 6",
    "1 Pincel nº 4e 1 Pincel nº 6",
  ]) {
    const r = extrairLinhas(texto);
    assert.equal(r.length, 2, texto);
    assert.deepEqual(
      r.map((i) => i.quantidade),
      [1000, 1000],
    );
    assert.deepEqual(
      r.map((i) => i.texto),
      ["Pincel nº 4", "Pincel nº 6"],
    );
  }
});
test("dividir e unir preservam o original e exigem rever preços e associações", () => {
  const original = {
    id: "material-teste-1",
    texto: "Descrição misturada",
    original: "Fonte original",
    quantidade: 4000,
    unidade: "UN",
    produtoId: "produto-teste-1",
    valorCentavos: 300,
  };
  const partes = dividirMaterial(
    original,
    "1 Caixa de lápis de cor\n4 Cadernos 96 folhas",
  );
  assert.deepEqual(
    partes.map((i) => i.quantidade),
    [1000, 4000],
  );
  assert.notEqual(partes[0].id, partes[1].id);
  assert.ok(
    partes.every(
      (i) =>
        i.original === "Fonte original" &&
        !i.produtoId &&
        i.precoManualCentavos === null,
    ),
  );
  const unido = unirMateriais(original, {
    texto: "capa dura",
    quantidade: 1000,
  });
  assert.equal(unido.quantidade, 4000);
  assert.equal(unido.produtoId, null);
  assert.equal(unido.valorCentavos, null);
  assert.throws(() => dividirMaterial(original, "Caderno"), /linha separada/);
  assert.ok(
    validarLeitura([
      { texto: "lápis de cor Cadernos grandes", quantidadePadrao: true },
    ]).length >= 2,
  );
});
test("tamanhos, cores e numerações impedem associações incompatíveis", () => {
  const p = (nome) => ({ id: "produto-id-" + nome, nome, unidade: "UN" });
  const errado = p("Pincel nº 6");
  assert.equal(
    identificar({ texto: "Pincel nº 4", quantidade: 1000 }, [errado], errado.id)
      .produtoId,
    null,
  );
  const tela = p("Tela de pintura 30 x 40 cm");
  assert.equal(
    identificar(
      { texto: "Tela de pintura 20 x 40 cm", quantidade: 1000 },
      [tela],
      tela.id,
    ).produtoId,
    null,
  );
});
test("TSV reconstrói números e descrições pelos eixos, separando as tabelas", () => {
  const linhas = [
    "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext",
  ];
  const add = (nivel, x, y, w, h, texto) =>
    linhas.push([nivel, 1, 1, 1, 1, 1, x, y, w, h, 99, texto].join("\t"));
  add(5, 100, 20, 40, 20, "QTD");
  for (let i = 0; i < 8; i++) {
    const y = 80 + i * 35;
    add(4, 180, y, 240, 20, "");
    add(5, 110, y, 12, 20, "4");
    add(5, 180, y, 240, 20, "Cadernos 96 folhas");
    add(4, 700, y, 200, 20, "");
    add(5, 630, y, 12, 20, "2");
    add(5, 700, y, 200, 20, "Colas bastão");
  }
  const dados = { tsv: linhas.join("\n"), text: "blocos incorretos" };
  const itens = extrairLinhas(textoPosicionadoOcr(dados));
  assert.equal(itens.length, 16);
  assert.equal(itens.filter((i) => i.quantidade === 4000).length, 8);
  assert.equal(itens.filter((i) => i.quantidade === 2000).length, 8);
  assert.equal(regioesTabelasOcr(dados, 1000, 1000).length, 2);
});

test("separa duas tabelas de PDF quando números e descrições são células distintas", () => {
  const itens = extrairLinhas(
    "1\tCaixa de lápis de cor\t4\tCadernos grandes 96 folhas",
  );
  assert.equal(itens.length, 2);
  assert.deepEqual(
    itens.map((i) => i.quantidade),
    [1000, 4000],
  );
  assert.ok(itens[1].texto.includes("96 folhas"));
});
