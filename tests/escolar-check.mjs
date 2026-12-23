import assert from "node:assert/strict";
import { test } from "node:test";
import {
  centavos,
  limparNomeMaterial,
  extrairLinhas,
  identificar,
  resumir,
  subtotal,
  subtotalItemEscolar,
} from "../js/escolar-core.js";
import { lerCatalogo, revisarImportacao } from "../js/escolar-importacao.js";
import { aplicarPrecos, criarAcessoEscolar } from "../js/escolar-dados.js";
import { criarBancoEscolarTeste } from "./escolar-sdk-memoria.mjs";

const catalogo = [
  ["Lápis preto HB nº 2", "UN", 150],
  ["Borracha branca", "UN", 200],
  ["Caderno 96 folhas", "UN", 1200],
  ["Caderno 200 folhas", "UN", 2500],
  ["Lápis de cor 12 cores", "CX", 1800],
  ["Lápis de cor 24 cores", "CX", 3200],
  ["Papel A4 500 folhas", "RESMA", 2990],
  ["Cola branca 90g", "UN", 550],
  ["Tesoura sem ponta", "UN", 650],
].map(([nome, unidade, valorCentavos], i) => ({
  id: "produto-teste-" + i,
  nome,
  unidade,
  valorCentavos,
}));

test("usa UN quando não identifica a unidade e preserva embalagens reconhecidas", () => {
  const itens = extrairLinhas(
    "2 Material inexistente\n3 caixas de material inexistente",
  ).map((i) => identificar(i, []));
  assert.equal(itens[0].unidade, "UN");
  assert.equal(itens[1].unidade, "CX");
  assert.equal(itens[0].status, "nao_identificado");
  const antigo = {
    id: "item-teste-antigo",
    texto: "Material antigo",
    quantidade: 2000,
    unidade: null,
  };
  assert.equal(aplicarPrecos([antigo], new Map())[0].unidade, "UN");
  assert.equal(
    aplicarPrecos([{ ...antigo, unidade: "PCT" }], new Map())[0].unidade,
    "PCT",
  );
  assert.equal(
    identificar(extrairLinhas("2 papel a4 500 folhas")[0], catalogo).unidade,
    "RESMA",
  );
});

test("lê características, quantidades, abreviações, plurais e converte folhas em resmas", () => {
  const linhas = extrairLinhas(
    "ESCOLA FUTURA\nAluno: Exemplo\n01/02/2026\n3 lápis de escrever\n02 borrachas brancas\n04 cadernos de 96 fls\n02 colas brancas 90 gramas\n01 caixa de lápis de cor 12 un\n500 folhas de papel A4",
  );
  const itens = linhas.map((i) => identificar(i, catalogo));
  assert.deepEqual(
    itens.map((i) => i.quantidade),
    [3000, 2000, 4000, 2000, 1000, 1000],
  );
  assert.equal(itens.length, 6);
  assert.ok(itens.every((i) => i.status === "identificado"));
  assert.equal(
    resumir(aplicarPrecos(itens, new Map(catalogo.map((p) => [p.id, p]))))
      .totalCentavos,
    11540,
  );
  assert.equal(subtotal(1333, 199), 265);
  assert.equal(centavos("R$ 1.234,56"), 123456);
});

test("encaminha correspondências ambíguas, quantidades ausentes e produtos fora do catálogo", () => {
  const linhas = extrairLinhas(
    "2 Cadernos\nCaderno 96 folhas\n2 cola branca 40g\n2 papel A4 300 folhas\n04 sopradores\n250 folhas de papel A4",
  );
  const itens = linhas.map((i) => identificar(i, catalogo));
  assert.deepEqual(
    itens.map((i) => i.status),
    [
      "confirmar",
      "identificado",
      "nao_identificado",
      "nao_identificado",
      "nao_identificado",
      "confirmar",
    ],
  );
  assert.equal(
    identificar(linhas[2], catalogo, catalogo[7].id).produtoId,
    null,
  );
  assert.equal(
    identificar(extrairLinhas("2 papel a4 500 folhas")[0], catalogo).quantidade,
    2000,
  );
});
test("importa JSON e CSV, detecta valores inválidos e duplicados", () => {
  const csv =
    '\uFEFFnome;unidade;valorUnitario\r\n"Borracha branca";UN;2,00\r\n"Lápis; cor";CX;18\r\n"Lápis; cor";CX;20\r\n";";UN;-2';
  const revisao = revisarImportacao(lerCatalogo(csv, false), catalogo);
  assert.deepEqual(revisao.map((r) => r.nota).slice(0, 3), [
    "Já cadastrado",
    "Novo",
    "Repetido no arquivo",
  ]);
  assert.ok(revisao.at(-1).erro);
  assert.equal(
    lerCatalogo('[{"nome":"Caderno","unidade":"UN","valorUnitario":12}]', true)
      .length,
    1,
  );
});
test("calcula com os preços protegidos e ignora preços enviados no material", () => {
  const p = catalogo[0];
  const item = {
    id: "material-teste-01",
    texto: "Lápis preto",
    quantidade: 2000,
    produtoId: p.id,
    valorCentavos: 1,
    subtotalCentavos: 1,
  };
  const historico = new Map([[p.id, p]]);
  assert.equal(aplicarPrecos([item], historico)[0].subtotalCentavos, 300);
  assert.equal(
    aplicarPrecos([{ ...item, quantidade: 3000 }], historico)[0]
      .subtotalCentavos,
    450,
  );
  assert.equal(
    aplicarPrecos([item], new Map([[p.id, { ...p, valorCentavos: 190 }]]))[0]
      .subtotalCentavos,
    380,
  );
  assert.equal(aplicarPrecos([item], new Map())[0].status, "nao_identificado");
  assert.throws(
    () => aplicarPrecos([{ ...item, quantidade: Infinity }], historico),
    /Quantidade inválida/,
  );
});

test("preserva disponibilidade e preço manual sem alterar o preço do catálogo", () => {
  const produto = catalogo[0];
  const itens = aplicarPrecos(
    [
      {
        texto: "Produto em falta",
        quantidade: 2000,
        produtoId: produto.id,
        emFalta: true,
        precoManualCentavos: 1,
      },
      {
        texto: "Material sem associação",
        quantidade: 2000,
        precoManualCentavos: 370,
      },
    ],
    new Map([[produto.id, produto]]),
  );
  assert.equal(itens[0].emFalta, true);
  assert.equal(itens[0].valorCentavos, produto.valorCentavos);
  assert.equal(itens[0].subtotalCentavos, 0);
  assert.equal(itens[1].status, "nao_identificado");
  assert.equal(itens[1].valorCentavos, 370);
  assert.equal(resumir(itens).totalCentavos, 740);
});

test("salva preço personalizado de produto identificado apenas no orçamento", async () => {
  const banco = criarBancoEscolarTeste(1);
  const acesso = criarAcessoEscolar(
    banco.sdk,
    banco.db,
    () => ({ uid: "admin" }),
    { isAdmin: true },
  );
  const produtoId = "produto-00000";
  let lista = await acesso("salvar", {
    cadastro: { cliente: "Cliente" },
    itens: [
      {
        texto: "Material 000",
        produtoId,
        unidade: "UN",
        quantidade: 2000,
        precoPersonalizadoCentavos: 725,
      },
    ],
  });
  assert.equal(lista.itens[0].status, "identificado");
  assert.equal(lista.itens[0].precoCatalogoCentavos, 299);
  assert.equal(lista.itens[0].valorCentavos, 725);
  assert.equal(lista.resumo.totalCentavos, 1450);
  lista = await acesso("orcamento", { id: lista.id });
  assert.equal(lista.itens[0].precoPersonalizadoCentavos, 725);
  const chave = "escolar_produtos/" + produtoId;
  assert.equal(
    banco.documentos.get(chave).valorCentavos,
    299,
    "O catálogo permanece intacto",
  );
  banco.documentos.set(chave, {
    ...banco.documentos.get(chave),
    valorCentavos: 450,
  });
  lista = await acesso("reprecificar", { id: lista.id, versao: lista.versao });
  assert.equal(lista.itens[0].precoCatalogoCentavos, 450);
  assert.equal(
    lista.resumo.totalCentavos,
    1450,
    "Reprecificar preserva o preço personalizado",
  );
  lista = await acesso("salvar", {
    id: lista.id,
    versao: lista.versao,
    itens: [{ ...lista.itens[0], precoPersonalizadoCentavos: null }],
  });
  assert.equal(
    lista.resumo.totalCentavos,
    900,
    "Limpar o preço usa o catálogo",
  );
  lista = await acesso("salvar", {
    id: lista.id,
    versao: lista.versao,
    itens: [{ ...lista.itens[0], precoPersonalizadoCentavos: 0 }],
  });
  assert.equal(
    lista.resumo.totalCentavos,
    0,
    "Preço personalizado zero é válido",
  );
});

test("exclui valores manuais e de catálogo em falta e aplica descontos apenas aos disponíveis", () => {
  const p = catalogo[0];
  const originais = [
    { texto: "Disponível", quantidade: 2000, precoManualCentavos: 500 },
    {
      texto: "Manual em falta",
      quantidade: 3000,
      precoManualCentavos: 900,
      emFalta: true,
    },
    {
      texto: "Catálogo em falta",
      quantidade: 4000,
      produtoId: p.id,
      emFalta: true,
    },
  ];
  const itens = aplicarPrecos(originais, new Map([[p.id, p]]));
  assert.deepEqual(
    itens.map((i) => i.subtotalCentavos),
    [1000, 0, 0],
  );
  assert.equal(itens[1].precoManualCentavos, 900);
  assert.equal(
    resumir(itens, { tipo: "percentual", valor: 1000 }).totalCentavos,
    900,
  );
  assert.equal(resumir(itens, { tipo: "real", valor: 3000 }).totalCentavos, 0);
  assert.equal(subtotalItemEscolar({ ...itens[1], emFalta: false }), 2700);
  assert.equal(
    resumir([{ emFalta: true, subtotalCentavos: 999999 }]).totalCentavos,
    0,
  );
});

test("reconhece a lista tabulada com unidade separada e ignora os totais do PDF", () => {
  const texto = `Lista de Material Escolar
QTD.     MATERIAL     UNIDADE
02    Apontador com depósito    UN
05    Bastão de cola quente fina    UN
05    Bastão de cola quente grossa    UN
02    Bloco de papel criativo    PCT
02    Caneta retroprojetora    UN
03    Cola branca 90 g    UN
01    Elastex    UN
Total de quantidades: 20
Quantidades sugeridas para a lista escolar.`;
  const nomes = [
    "Apontador com depósito",
    "Bastão de cola quente fina",
    "Bastão de cola quente grossa",
    "Bloco de papel criativo",
    "Caneta retroprojetora",
    "Cola branca 90",
    "Elastex",
  ];
  const produtos = nomes.map((nome, i) => ({
    id: "escolar-produto-" + i,
    nome,
    unidade: i === 3 ? "PCT" : "UN",
    valorCentavos: 100,
  }));
  const linhas = extrairLinhas(texto);
  assert.equal(linhas.length, 7);
  assert.deepEqual(
    linhas.map((i) => i.unidade),
    ["UN", "UN", "UN", "PCT", "UN", "UN", "UN"],
  );
  assert.equal(linhas[0].texto, "Apontador com depósito");
  assert.ok(linhas[0].original.includes("UN"));
  const itens = linhas.map((i) => identificar(i, produtos));
  assert.ok(itens.every((i) => i.status === "identificado"));
  assert.deepEqual(
    itens.map((i) => i.quantidade),
    [2000, 5000, 5000, 2000, 2000, 3000, 1000],
  );
  assert.equal(
    resumir(aplicarPrecos(itens, new Map(produtos.map((p) => [p.id, p]))))
      .totalCentavos,
    2000,
  );
});

test("aceita unidade ao final, acentos, plurais, ordem das palavras e pequenos erros", () => {
  const produto = {
    id: "produto-apontador",
    nome: "Apontador com depósito",
    unidade: "UN",
  };
  for (const texto of [
    "Apontador com depósito UN",
    "apontadores com depositos unid.",
    "Apontdor com deposito",
    "Apontdaor com deposito",
    "depósito com apontador",
  ]) {
    const item = identificar({ texto, quantidade: 2000 }, [produto]);
    assert.equal(item.produtoId, produto.id, texto);
    assert.equal(item.unidade, "UN");
  }
  assert.equal(
    identificar({ texto: "Elastez UN", quantidade: 1000 }, [
      { ...produto, nome: "Elastex" },
    ]).status,
    "identificado",
  );
  assert.equal(
    identificar({ texto: "Apontador com deposito UN", quantidade: null }, [
      produto,
    ]).status,
    "identificado",
  );
});

test("mantém confirmação para variações, embalagens e correspondências ambíguas", () => {
  const p = (nome, unidade = "UN") => ({
    id: "produto-" + nome,
    nome,
    unidade,
  });
  const produtos = [
    p("Apontador com depósito azul"),
    p("Apontador com depósito rosa"),
    p("Cola branca 40 g"),
    p("Cola branca 90 ml"),
    p("Caderno 96 folhas"),
  ];
  assert.equal(
    identificar(
      { texto: "Apontador com deposito UN", quantidade: 1000 },
      produtos,
    ).produtoId,
    null,
  );
  assert.equal(
    identificar({ texto: "Cola branca 90 g UN", quantidade: 1000 }, produtos)
      .produtoId,
    null,
  );
  assert.equal(
    identificar({ texto: "Caderno 98 folhas UN", quantidade: 1000 }, produtos)
      .produtoId,
    null,
  );
  assert.equal(
    identificar({ texto: "Tinta rosa UN", quantidade: 1000 }, [p("Tinta roxa")])
      .produtoId,
    null,
  );
  assert.equal(
    identificar({ texto: "Apontador com deposito UN", quantidade: 1000 }, [
      p("Apontador com depósito", "CX"),
    ]).status,
    "confirmar",
  );
  assert.equal(
    extrairLinhas("2 lápis de cor 12 un")[0].texto,
    "lápis de cor 12 un",
  );
  assert.equal(
    extrairLinhas("2 papel A4 500 folhas")[0].texto,
    "papel A4 500 folhas",
  );
  assert.equal(
    identificar({ texto: "Apontdor com deposito", quantidade: 1000 }, [
      p("Apontador com depósito"),
      p("Apontador com depósito"),
    ]).status,
    "confirmar",
  );
});

test("filtra cabeçalho e ruído de OCR e recupera quantidades grudadas ou confundidas com letras", () => {
  const avisos = [];
  const itens = extrairLinhas(
    `NA INSTITUTO DE EDUCAÇÃO CRISTÃ ESTRELA DE BELEM
DOBRASIL nas, " ,
E-mail: institutoestrela(0 gmail.com INSTITUTO DE EDUCAÇÃO CRISTÃ
SUGESTÃO DE MATERIAIS 2027
PRÉ-ESCOLA II — (crianças de 5 anos)
Material coletivo:
02 Envelopes A4 na cor BRANCA (não precisa colocar identificação nos envelopes);
e OI Caneta para Reto projetor;
e 02caixasde massa de modelar com 12 bastões, se possível marca
Soft;
e OI bloco de papel criativo;
r : AO L
AM
o" ! E ULICAD )
e Alfabeto móvel;
Material de uso diário individual (todos identificados):
e OIcaixalápis de cor grande com 12 unidades;
e 03lápisde escrever, 02 borrachas e 01 apontador;
02 cadernos brochurão capa dura, encapados na cor LARANJA — 48
folhas;
Observações importantes:
Os alunos devem vir higienizados e uniformizados.
Não enviar material pela Van escolar.
NÃO RECEBEMOS MATERIAL NO PRIMEIRO DIA DE AULA.
Trazer a lista com os materiais todos identificados para
conferência na escola no dia 11 de janeiro de 2027.`,
    { avisos },
  );
  assert.equal(itens.length, 10);
  assert.deepEqual(
    itens.map((i) => i.quantidade),
    [2000, 1000, 2000, 1000, 1000, 1000, 3000, 2000, 1000, 2000],
  );
  assert.ok(
    itens.some(
      (i) =>
        i.unidade === "CX" &&
        i.texto.includes("massa de modelar") &&
        i.texto.includes("Soft"),
    ),
  );
  assert.ok(itens.some((i) => i.texto.includes("48 folhas")));
  assert.ok(
    !itens.some((i) =>
      /INSTITUTO|ESCOLA|Material coletivo|E-mail|ULICAD|^AM$|Van escolar|Trazer/i.test(
        i.texto,
      ),
    ),
  );
  assert.ok(avisos.some((a) => a.includes("quantidades")));
  assert.equal(extrairLinhas("livro de literatura")[0].quantidade, 1000);
  assert.deepEqual(
    extrairLinhas("03 lápis de escrever, 02 borrachas e 01 apontador;").map(
      (i) => i.quantidade,
    ),
    [3000, 2000, 1000],
  );
  assert.equal(
    extrairLinhas("01 caixa de lápis de cor com 12 unidades;").length,
    1,
  );
});

test("limpa marcações sem remover características e usa quantidade 1 quando ausente", () => {
  assert.equal(
    limparNomeMaterial("() 1- Caixa de lápis de cor"),
    "Caixa de lápis de cor",
  );
  assert.equal(
    limparNomeMaterial("(2) Caderno 96 folhas (capa dura)"),
    "Caderno 96 folhas capa dura",
  );
  assert.equal(limparNomeMaterial("Cola 90 g"), "Cola 90 g");
  const linhas = extrairLinhas(
    "() 1- Caixa de lápis de cor\n[ ] 3- Caderno 96 folhas\nBorracha branca",
  );
  assert.deepEqual(
    linhas.map((i) => i.quantidade),
    [1000, 3000, 1000],
  );
  assert.equal(linhas[0].texto, "lápis de cor");
  assert.equal(linhas[1].texto, "Caderno 96 folhas");
  assert.equal(linhas[0].original, "() 1- Caixa de lápis de cor");
  assert.equal(
    aplicarPrecos(
      [{ texto: "Borracha branca", quantidade: null }],
      new Map(),
    )[0].quantidade,
    1000,
  );
});
