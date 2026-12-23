import { dadosValidadeEscolar } from "../js/escolar-validade.js";
import {
  CREDITO_DESENVOLVIMENTO,
  INSTAGRAM_PAPELARIA,
  telefoneNaArte,
} from "../js/contato-papelaria.js";
// PDFs reais, com as mesmas artes e bibliotecas usadas no navegador.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import {
  resumir,
  moeda,
  limparNomeMaterial,
  agruparItensPdfEscolar,
} from "../js/escolar-core.js";
import { desenharResumoEscolar } from "../js/escolar-resumo-pdf.js";
import { formatarTextoPdf } from "../js/escolar-texto-pdf.js";
assert.equal(
  formatarTextoPdf("  lapis\t de cor ,  apontador com deposito "),
  "LÁPIS DE COR, APONTADOR COM DEPÓSITO",
);
assert.equal(
  formatarTextoPdf("regua  plastica 30cm ;  catalogo ( 50 plasticos )"),
  "RÉGUA PLÁSTICA 30 CM; CATÁLOGO (50 PLÁSTICOS)",
);
assert.equal(
  formatarTextoPdf("  Joa\u0303o  São José\n  EMISSAO  "),
  "JOÃO SÃO JOSÉ\nEMISSÃO",
);
assert.equal(formatarTextoPdf("R$\u00a01.234,56"), "R$ 1.234,56");
assert.equal(
  formatarTextoPdf("constructor Faber-Castell"),
  "CONSTRUCTOR FABER-CASTELL",
);
const repo = fileURLToPath(new URL("../", import.meta.url));
const saida = path.resolve(repo, "../escolar-pdf-qa");
fs.mkdirSync(saida, { recursive: true });
const contexto = {
  console,
  Uint8Array,
  ArrayBuffer,
  TextEncoder,
  TextDecoder,
  Blob,
  atob,
  btoa,
  setTimeout,
  clearTimeout,
  URL,
  Intl,
  Date,
  navigator: { userAgent: "Node.js" },
};
contexto.window = contexto;
contexto.self = contexto;
vm.createContext(contexto);
for (const arquivo of [
  process.env.PF_TEST_JSPDF || "../firebase-tests/pdf.js",
  process.env.PF_TEST_AUTOTABLE || "../firebase-tests/table.js",
]) {
  vm.runInContext(
    fs.readFileSync(path.resolve(repo, arquivo), "utf8"),
    contexto,
  );
}
const construtor = contexto.jspdf.jsPDF;
let imagens = [],
  tabelas = [],
  paineis = [];
contexto.jspdf.jsPDF = function () {
  const doc = new construtor();
  const adicionar = doc.addImage,
    tabela = doc.autoTable;
  doc.addImage = function (imagem, ...args) {
    imagens.push({
      pagina: doc.internal.getCurrentPageInfo().pageNumber,
      alias: args[5],
    });
    return adicionar.call(this, imagem.src, ...args);
  };
  doc.autoTable = function (opcoes) {
    tabelas.push(Array.from(opcoes.body, (linha) => Array.from(linha)));
    const r = tabela.call(this, opcoes);
    assert.ok(
      doc.lastAutoTable.finalY <=
        doc.internal.pageSize.getHeight() - opcoes.margin.bottom + 0.1,
      "Tabela deve respeitar o espaço reservado ao rodapé",
    );
    return r;
  };
  return doc;
};
contexto.Image = class {
  set src(url) {
    const bytes = fs.readFileSync(fileURLToPath(url));
    this.naturalWidth = bytes.readUInt32BE(16);
    this.naturalHeight = bytes.readUInt32BE(20);
    this.imagem = "data:image/png;base64," + bytes.toString("base64");
  }
  get src() {
    return this.imagem;
  }
  async decode() {}
};
contexto.desenharResumoEscolar = (doc, opcoes) => {
  paineis.push({
    ...opcoes,
    pagina: doc.internal.getCurrentPageInfo().pageNumber,
  });
  return desenharResumoEscolar(doc, opcoes);
};
contexto.dadosValidadeEscolar = dadosValidadeEscolar;
contexto.telefoneNaArte = telefoneNaArte;
contexto.CREDITO_DESENVOLVIMENTO = CREDITO_DESENVOLVIMENTO;
contexto.INSTAGRAM_PAPELARIA = INSTAGRAM_PAPELARIA;
contexto.resumir = resumir;
contexto.limparNomeMaterial = limparNomeMaterial;
contexto.agruparItensPdfEscolar = agruparItensPdfEscolar;
contexto.formatarTextoPdf = formatarTextoPdf;
contexto.dinheiro = (c) => (Number.isInteger(c) ? moeda.format(c / 100) : "—");
contexto.qtd = (q) => (q / 1000).toLocaleString("pt-BR");
const fonte = fs.readFileSync(path.join(repo, "js/escolar-ui.js"), "utf8");
const inicio = fonte.indexOf("async function pdfOrcamento("),
  fim = fonte.indexOf("\nexport function iniciarEscolar", inicio);
assert.ok(inicio >= 0 && fim > inicio);
vm.runInContext(
  fonte
    .slice(inicio, fim)
    .replaceAll(
      "import.meta.url",
      JSON.stringify(new URL("../js/escolar-ui.js", import.meta.url).href),
    ) + "\nglobalThis.gerar=pdfOrcamento;",
  contexto,
);
for (const quantidade of [1, 60, 150]) {
  imagens = [];
  const itens = Array.from({ length: quantidade }, (_, i) => ({
    nome:
      "Material de teste " +
      String(i + 1).padStart(3, "0") +
      (i % 3 === 0
        ? " com descrição completa para conferir a quebra de linhas"
        : ""),
    unidade: "UN",
    quantidade: 2000,
    valorCentavos: 299,
    subtotalCentavos: 598,
    status: "identificado",
  }));
  const pdf = await contexto.gerar(itens, [], {
    numero: 100,
    cliente: "Cliente de teste",
    criadoEm: "2026-12-08T12:00:00Z",
  });
  const paginas = pdf.getNumberOfPages();
  assert.ok(
    tabelas.flat(2).some((t) => t.includes("VENDEDOR: CARLOS EDUARDO - 1006")),
    "PDF deve identificar o vendedor e seu código",
  );
  assert.equal(
    paineis.at(-1).pagina,
    paginas,
    "Painel somente na última página",
  );
  assert.ok(
    paineis.at(-1).y + 24 <= pdf.internal.pageSize.getHeight() - 6,
    "Painel deve caber na página",
  );
  assert.equal(imagens.length, 2);
  assert.deepEqual(imagens, [
    { pagina: 1, alias: "cabecalho-escolar" },
    { pagina: paginas, alias: "rodape-escolar" },
  ]);
  const links = Array.from(
    pdf.internal.getPageInfo(paginas).pageContext.annotations,
    (a) => a.options?.url,
  );
  assert.deepEqual(
    links,
    [
      ...(paginas === 1 ? ["https://wa.me/5561999184452"] : []),
      "https://wa.me/5561999184452",
      "https://www.instagram.com/futurapapelaria/",
      "https://www.instagram.com/eduardo_xis",
    ],
    "WhatsApp e perfis do Instagram devem ser clicáveis",
  );
  if (paginas > 1) {
    assert.deepEqual(
      Array.from(
        pdf.internal.getPageInfo(1).pageContext.annotations,
        (a) => a.options?.url,
      ),
      ["https://wa.me/5561999184452"],
    );
  }
  if (quantidade === 1) assert.equal(paginas, 1);
  else assert.ok(paginas > 2);
  fs.writeFileSync(
    path.join(saida, "lista-" + quantidade + ".pdf"),
    Buffer.from(pdf.output("arraybuffer")),
  );
  console.log(
    "OK PDF ESCOLAR: " +
      quantidade +
      " materiais, " +
      paginas +
      " página(s), cabeçalho somente na primeira e rodapé somente na última.",
  );
}
tabelas = [];
const disponibilidadePdf = await contexto.gerar(
  [
    {
      texto: "Disponível",
      status: "identificado",
      quantidade: 2000,
      valorCentavos: 500,
      subtotalCentavos: 1000,
    },
    {
      texto: "Manual em falta",
      status: "nao_identificado",
      quantidade: 3000,
      precoManualCentavos: 900,
      subtotalCentavos: 2700,
      emFalta: true,
    },
    {
      texto: "Catálogo em falta",
      status: "identificado",
      quantidade: 1000,
      valorCentavos: 800,
      subtotalCentavos: 800,
      emFalta: true,
    },
  ],
  [],
  { cliente: "Teste de disponibilidade" },
);
const tabelaDisponibilidade = tabelas.find((t) =>
  t.some((l) => l[2] === "DISPONÍVEL"),
);
assert.deepEqual(
  tabelaDisponibilidade.map((l) => l[2]),
  ["DISPONÍVEL", "EM FALTA", "EM FALTA"],
);
fs.writeFileSync(
  path.join(saida, "lista-status.pdf"),
  Buffer.from(disponibilidadePdf.output("arraybuffer")),
);
assert.equal(paineis.at(-1).total, moeda.format(10));
assert.equal(
  paineis.at(-1).parcial,
  false,
  "Itens em falta já têm sua disponibilidade definida",
);
console.log(
  "OK PDF ESCOLAR: valores manuais e de catálogo em falta permanecem fora do total.",
);
tabelas = [];
const itensParaConferir = [
  {
    nome: "Papel Contact",
    status: "identificado",
    quantidade: 1000,
    valorCentavos: 399,
    subtotalCentavos: 399,
  },
  {
    texto: "  ",
    status: "nao_identificado",
    quantidade: 1000,
    precoManualCentavos: 0,
    subtotalCentavos: 0,
  },
  {
    nome: "  ",
    texto: "Lápis de cor",
    status: "confirmar",
    quantidade: 2000,
    unidade: "CX",
  },
  {
    texto: "Borracha branca",
    status: "nao_identificado",
    quantidade: 2000,
    precoManualCentavos: 250,
    subtotalCentavos: 500,
  },
  { texto: "() —", status: "nao_identificado", emFalta: true },
  {
    texto: "Cola Cascorez",
    status: "nao_identificado",
    quantidade: 1000,
    precoManualCentavos: 3699,
    emFalta: true,
  },
];
const semLinhasVazias = await contexto.gerar(itensParaConferir, [], {
  cliente: "Teste de linhas vazias",
});
assert.deepEqual(
  tabelas[1].map((linha) => linha.slice(0, 3)),
  [
    ["1", "PAPEL CONTACT", "DISPONÍVEL"],
    ["2", "LÁPIS DE COR", "A CONFIRMAR"],
    ["3", "BORRACHA BRANCA", "DISPONÍVEL"],
    ["4", "COLA CASCOREZ", "EM FALTA"],
  ],
);
assert.deepEqual(tabelas[1][1].slice(3), ["CX", "2", "—", "—"]);
assert.deepEqual(tabelas[1][2].slice(5), ["R$ 2,50", "R$ 5,00"]);
assert.equal(paineis.at(-1).total, moeda.format(8.99));
assert.equal(paineis.at(-1).parcial, true);
assert.equal(tabelas.at(-1).length, 2);
fs.writeFileSync(
  path.join(saida, "lista-sem-linhas-vazias.pdf"),
  Buffer.from(semLinhasVazias.output("arraybuffer")),
);
console.log(
  "OK PDF ESCOLAR: sem linhas vazias, numeração contínua e materiais pendentes com descrição.",
);
tabelas = [];
const completo = await contexto.gerar(
  itensParaConferir.map((item) =>
    item.texto === "Lápis de cor"
      ? { ...item, precoManualCentavos: 0, subtotalCentavos: 0 }
      : item,
  ),
  [],
  { cliente: "Teste de lista revisada" },
);
assert.deepEqual(tabelas[1][1], [
  "2",
  "LÁPIS DE COR",
  "DISPONÍVEL",
  "CX",
  "2",
  "R$ 0,00",
  "R$ 0,00",
]);
assert.equal(
  paineis.at(-1).parcial,
  false,
  "Preço manual e falta de estoque não são pendências",
);
assert.equal(paineis.at(-1).total, moeda.format(8.99));
fs.writeFileSync(
  path.join(saida, "lista-revisada-sem-linhas-vazias.pdf"),
  Buffer.from(completo.output("arraybuffer")),
);
tabelas = [];
const material = {
  nome: "  lapis  e regua plastica 30cm ",
  marca: "  Faber-Castell  ",
  unidade: " un ",
  quantidade: 1000,
  valorCentavos: 125,
  subtotalCentavos: 125,
  status: "identificado",
};
const cadastro = {
  cliente: "  Joa\u0303o  São José ",
  colegio: " Colégio   São  José ",
  turma: " Pré-escola  ",
  elaboradoPor: " José  ",
  criadoEm: "2026-12-09T12:00:00Z",
};
const original = JSON.stringify([material, cadastro]);
const padronizado = await contexto.gerar([material], [], cadastro);
assert.equal(JSON.stringify([material, cadastro]), original);
for (const celula of tabelas.flat(2))
  assert.equal(celula, celula.toLocaleUpperCase("pt-BR"));
assert.ok(
  tabelas.flat(2).some((t) => t.includes("LÁPIS E RÉGUA PLÁSTICA 30 CM")),
);
assert.ok(tabelas.flat(2).some((t) => t.includes("JOÃO SÃO JOSÉ")));
fs.writeFileSync(
  path.join(saida, "lista-padronizada.pdf"),
  Buffer.from(padronizado.output("arraybuffer")),
);
console.log(
  "OK TEXTO PDF: caixa alta, acentos compostos, termos escolares, espaços, pontuação e dados originais preservados.",
);

tabelas = [];
await contexto.gerar(
  [
    {
      ...material,
      nome: "() 1- Caderno 96 folhas (capa dura)",
      quantidade: null,
    },
  ],
  [],
  cadastro,
);
assert.ok(tabelas.flat(2).includes("CADERNO 96 FOLHAS CAPA DURA"));
assert.ok(
  tabelas.some((t) =>
    t.some((l) => l[1] === "CADERNO 96 FOLHAS CAPA DURA" && l[4] === "1"),
  ),
);
console.log(
  "OK PDF: nome limpo, características preservadas e quantidade padrão 1.",
);

tabelas = [];
const repetidos = [
  {
    texto: "Cola branca 90 g",
    unidade: "UN",
    quantidade: 2000,
    precoManualCentavos: 300,
    subtotalCentavos: 600,
  },
  {
    texto: "Caderno 96 folhas",
    unidade: "UN",
    quantidade: 1000,
    valorCentavos: 900,
    subtotalCentavos: 900,
  },
  {
    texto: "  COLA BRANCA 90 G  ",
    unidade: "un",
    quantidade: 3000,
    valorCentavos: 300,
    subtotalCentavos: 900,
  },
  {
    texto: "Cola branca 90 g",
    unidade: "CX",
    quantidade: 1000,
    valorCentavos: 300,
    subtotalCentavos: 300,
  },
  {
    texto: "Cola branca 90 g",
    unidade: "UN",
    quantidade: 1000,
    valorCentavos: 300,
    subtotalCentavos: 0,
    emFalta: true,
  },
  {
    texto: "Cola branca 90 g",
    unidade: "UN",
    quantidade: 1000,
    valorCentavos: 350,
    subtotalCentavos: 350,
  },
  {
    texto: "Cola branca 40 g",
    unidade: "UN",
    quantidade: 1000,
    valorCentavos: 300,
    subtotalCentavos: 300,
  },
];
const originais = JSON.stringify(repetidos);
await contexto.gerar(repetidos, [], { cliente: "Teste de repetidos" });
assert.equal(
  JSON.stringify(repetidos),
  originais,
  "O PDF não deve alterar os materiais originais",
);
assert.deepEqual(
  tabelas[1].map((l) => [l[0], l[1], l[2], l[3], l[4], l[6]]),
  [
    ["1", "COLA BRANCA 90 G", "DISPONÍVEL", "UN", "5", "R$ 15,00"],
    ["2", "CADERNO 96 FOLHAS", "DISPONÍVEL", "UN", "1", "R$ 9,00"],
    ["3", "COLA BRANCA 90 G", "DISPONÍVEL", "CX", "1", "R$ 3,00"],
    ["4", "COLA BRANCA 90 G", "EM FALTA", "UN", "1", "—"],
    ["5", "COLA BRANCA 90 G", "DISPONÍVEL", "UN", "1", "R$ 3,50"],
    ["6", "COLA BRANCA 40 G", "DISPONÍVEL", "UN", "1", "R$ 3,00"],
  ],
);
assert.equal(
  paineis.at(-1).total,
  moeda.format(33.5),
  "O total deve preservar os valores originais",
);
console.log(
  "OK PDF ESCOLAR: repetidos agrupados, quantidades somadas e diferenças preservadas.",
);

const comDesconto = await contexto.gerar(
  [
    {
      ...material,
      quantidade: 1000,
      valorCentavos: 10000,
      subtotalCentavos: 10000,
    },
  ],
  [],
  { ...cadastro, numero: 15, desconto: { tipo: "real", valor: 1500 } },
);
assert.equal(paineis.at(-1).total, moeda.format(85));
assert.equal(paineis.at(-1).validade, "30 dias");
assert.equal(paineis.at(-1).data, "9 de dezembro de 2026");
assert.equal(paineis.at(-1).pagina, comDesconto.getNumberOfPages());
assert.ok(tabelas.flat(2).some((t) => t.includes("DESCONTO: R$ 15,00")));
assert.ok(!tabelas.flat(2).some((t) => t.includes("CNPJ: —")));
console.log(
  "OK PAINEL: total líquido após desconto, validade, data e dados do cliente organizados.",
);

tabelas = [];
const personalizado = await contexto.gerar([material], [], {
  ...cadastro,
  validade: "2027-01-23",
});
assert.equal(paineis.at(-1).validade, "45 dias");
assert.ok(tabelas.flat(2).some((t) => t.includes("23/01/2027")));
fs.writeFileSync(
  path.join(saida, "lista-validade-personalizada.pdf"),
  Buffer.from(personalizado.output("arraybuffer")),
);

// Observação digitada e nomes de todos os materiais em falta, inclusive sem catálogo.
tabelas = [];
imagens = [];
const indisponiveis = Array.from({ length: 150 }, (_, i) => ({
  texto:
    "MATERIAL EM FALTA " +
    String(i + 1).padStart(3, "0") +
    " COM CARACTERÍSTICAS E DESCRIÇÃO COMPLETA",
  status: i % 2 ? "identificado" : "nao_identificado",
  quantidade: 1000,
  unidade: "UN",
  valorCentavos: 999,
  precoManualCentavos: 999,
  emFalta: true,
}));
const notas = await contexto.gerar(indisponiveis, [], {
  ...cadastro,
  observacao:
    "Retirada na loja após confirmação.\nEntrar em contato para combinar a entrega.",
});
const caixa = tabelas.at(-1);
assert.equal(caixa.length, 152);
assert.ok(caixa[0][0].includes("RETIRADA NA LOJA"));
for (let i = 1; i <= 150; i++)
  assert.ok(
    caixa.some((l) =>
      l[0].includes("MATERIAL EM FALTA " + String(i).padStart(3, "0")),
    ),
  );
assert.equal(paineis.at(-1).total, moeda.format(0));
assert.equal(imagens[0].pagina, 1);
assert.equal(imagens.at(-1).pagina, notas.getNumberOfPages());
fs.writeFileSync(
  path.join(saida, "lista-observacoes-longa.pdf"),
  Buffer.from(notas.output("arraybuffer")),
);
const exemplo = await contexto.gerar(
  [
    { ...material, emFalta: false },
    {
      texto: "Caneta azul",
      status: "nao_identificado",
      quantidade: 2_000,
      unidade: "UN",
      precoManualCentavos: 250,
      emFalta: true,
    },
    { ...material, nome: "Papel A4 75 g", emFalta: true },
  ],
  [],
  {
    ...cadastro,
    observacao:
      "Orçamento sujeito à confirmação. Entrar em contato para combinar a retirada.",
  },
);
fs.writeFileSync(
  path.join(saida, "lista-observacoes.pdf"),
  Buffer.from(exemplo.output("arraybuffer")),
);
console.log(
  "OK OBSERVAÇÕES PDF: texto manual, 150 nomes de materiais em falta, quebra de páginas e total sem itens indisponíveis.",
);
