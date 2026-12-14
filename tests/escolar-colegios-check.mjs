import assert from "node:assert/strict";
import { test } from "node:test";
import {
  colegioSomenteColetivo,
  textoSomenteColetivo,
  regiaoColetiva,
} from "../js/escolar-colegios.js";
import { extrairLinhas } from "../js/escolar-core.js";

test("reconhece CVO e Vovó Olívia sem restringir as demais escolas", () => {
  for (const nome of ["Colégio CVO", "No universo da Vovó Olívia"])
    assert.equal(colegioSomenteColetivo(nome), true);
  for (const nome of [
    "Colégio SESI",
    "Estrela de Belém",
    "Materiais de uso coletivo",
  ])
    assert.equal(colegioSomenteColetivo(nome), false);
});

test("seleciona somente o bloco coletivo antes de procurar produtos no catálogo", () => {
  const texto =
    "Colégio CVO\n1 MATERIAIS DE USO COLETIVO\n2 blocos de papel criativo Romitec\n1 cola branca 100 ml\n2 MATERIAIS DE USO INDIVIDUAL\n1 agenda espiral\n3 MATERIAIS ESPECÍFICOS\n1 tesoura\n4 KIT DE AVIAMENTOS\n1 fita\n5 HIGIENE PESSOAL\n1 escova de dentes";
  const itens = extrairLinhas(textoSomenteColetivo(texto));
  assert.deepEqual(
    itens.map((i) => i.quantidade),
    [2000, 1000],
  );
  assert.deepEqual(
    itens.map((i) => i.texto),
    ["blocos de papel criativo Romitec", "cola branca 100 ml"],
  );
});

test("não importa outra seção quando o título coletivo é ilegível ou os títulos estão sobrepostos", () => {
  assert.equal(
    textoSomenteColetivo("CVO\nMATERIAIS INDIVIDUAIS\n1 agenda"),
    null,
  );
  assert.equal(
    textoSomenteColetivo(
      "MATERIAIS DE USO COLETIVO\tMATERIAIS DE USO INDIVIDUAL\n2 blocos\t1 agenda",
    ),
    null,
  );
  assert.equal(regiaoColetiva({ text: "CVO", tsv: "" }, 1000, 1000), null);
});

test("a posição separa as colunas e encerra a seleção antes do kit e das observações", () => {
  const p = (texto, x, y, w = 90, h = 15) => ({ texto, x, y, w, h });
  const palavras = [
    p("MATERIAIS", 120, 100),
    p("COLETIVO", 250, 100),
    p("INDIVIDUAL", 720, 100),
  ];
  for (let y = 150; y <= 300; y += 30)
    palavras.push(
      p("2", 60, y, 12),
      p("blocos de papel", 90, y, 200),
      p("1", 540, y, 12),
      p("agenda espiral", 570, y, 180),
    );
  palavras.push(
    p("Materiais não estruturados.", 90, 340, 280),
    p("KIT DE AVIAMENTOS", 120, 400, 260),
    p("15", 60, 450, 16),
    p("botões", 90, 450),
  );
  const regiao = regiaoColetiva({ palavras }, 1000, 1000);
  const dentro = palavras.filter(
    (p) =>
      p.x >= regiao.left &&
      p.x < regiao.left + regiao.width &&
      p.y >= regiao.top &&
      p.y < regiao.top + regiao.height,
  );
  assert.equal(dentro.filter((p) => p.texto === "blocos de papel").length, 6);
  assert.ok(
    !dentro.some((p) => /agenda|botões|KIT|estruturados/.test(p.texto)),
  );
  // Mesma seleção para os registros TSV do OCR.
  const tsv =
    "level\tpage\tblock\tpar\tline\tword\tleft\ttop\twidth\theight\tconf\ttext\n" +
    palavras
      .map(
        (p, i) =>
          `5\t1\t1\t1\t1\t${i + 1}\t${p.x}\t${p.y}\t${p.w}\t${p.h}\t90\t${p.texto}`,
      )
      .join("\n");
  assert.deepEqual(regiaoColetiva({ tsv }, 1000, 1000), regiao);
});

test("quantidade ilegível do feltro continua disponível para conferência manual", () => {
  const [item] = extrairLinhas("Y m de feltro");
  assert.ok(item.texto.includes("feltro"));
  assert.equal(item.quantidadePadrao, true);
});
