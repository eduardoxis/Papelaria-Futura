import { validadeEscolar, dadosValidadeEscolar } from "./escolar-validade.js";
import { lerListaEscolarJson, PROMPT_LISTA_ESCOLAR } from "./escolar-lista-json.js";
import {
  AVALIAR_PAPELARIA,
  CREDITO_DESENVOLVIMENTO,
  INSTAGRAM_PAPELARIA,
  MAPS_PAPELARIA,
  WHATSAPP_PAPELARIA,
  telefoneNaArte,
} from "./contato-papelaria.js";
import { abrirEnvioEscolar } from "./escolar-envio.js";
import { desenharResumoEscolar } from "./escolar-resumo-pdf.js";
import { conferirLeitura, dividirMaterial, unirMateriais } from "./escolar-conferencia.js";
import {
  centavos,
  moeda,
  limparNomeMaterial,
  normalizar,
  quantidadeMil,
  subtotalItemEscolar,
  resumir,
  UNIDADES,
  MAX_ITENS,
  converter,
  agruparItensPdfEscolar,
} from "./escolar-core.js";
import {
  lerArquivos,
  tipoArquivo,
  serializarArquivos,
  LIMITE_ARQUIVOS,
  LIMITE_BYTES,
} from "./escolar-leitura.js";
import { startListLoading, withLoading } from "./loading.js";
import { montarPaginacao } from "./paginacao.js";
import { iniciarPaginacaoTabelas, revelarRegistroPaginado } from "./tabelas-paginadas.js";
import { lerCatalogo, revisarImportacao } from "./escolar-importacao.js";
import { formatarTextoPdf } from "./escolar-texto-pdf.js";
import { blobPdfComLinksNovaAba } from "./pdf-links.js";

const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch],
  );
const dinheiro = (c) => (Number.isInteger(c) ? moeda.format(c / 100) : "—");
const qtd = (n) => ((n ?? 1000) / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const btn = (texto, acao, classe = "", extra = "") =>
  `<button type="button" class="${classe.startsWith("btn-") ? classe : "es-btn " + classe}" data-es="${acao}" ${extra}>${texto}</button>`;
const statusItem = {
  identificado: "Identificado",
  confirmar: "Necessita confirmação",
  nao_identificado: "Não identificado",
};
const nota = (msg) => `<p class="es-nota">${esc(msg)}</p>`;
const tabela = (cab, linhas) =>
  `<table class="es-tabela"><thead><tr>${cab.map((t) => `<th scope="col">${t}</th>`).join("")}</tr></thead><tbody>${linhas.map((valores) => `<tr>${valores.map((v, i) => `<td data-rotulo="${esc(cab[i])}">${v}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
const dados = (id) => `data-id="${esc(id)}"`;
const botaoRevisar = (id, leitura) =>
  `<button type="button" class="btn-action btn-action--edit" data-es="revisar" ${dados(id)}><svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor"><path d="M13.586 3.586a2 2 0 112.828 2.828l-.793.793-2.828-2.828.793-.793zM11.379 5.793L3 14.172V17h2.828l8.38-8.379-2.83-2.828z"/></svg>${leitura ? "Ver detalhes" : "Revisar"}</button>`;
const novaId = () => crypto.randomUUID();
const dataLista = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeZone: "America/Sao_Paulo",
});
const diaLista = new Intl.DateTimeFormat("sv-SE", {
  dateStyle: "short",
  timeZone: "America/Sao_Paulo",
});

function baixar(blob, nome) {
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement("a"), {
    href: url,
    download: nome,
  });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
async function pdfOrcamento(itens, avisos, orcamento) {
  if (!window.jspdf?.jsPDF)
    throw new Error("Não foi possível carregar o gerador de PDF. Verifique a conexão.");
  const pdf = new window.jspdf.jsPDF();
  if (!pdf.autoTable) throw new Error("O gerador de tabelas do PDF está indisponível.");
  const tabelaPdf = (opcoes) =>
    pdf.autoTable({
      ...opcoes,
      ...(opcoes.head ? { head: opcoes.head.map((linha) => linha.map(formatarTextoPdf)) } : {}),
      body: opcoes.body.map((linha) => linha.map(formatarTextoPdf)),
    });

  const artes = await Promise.all(
    ["cabecalho"].map(async (parte) => {
      const imagem = new Image();
      imagem.src = new URL("../img/lista-escolar-" + parte + ".png", import.meta.url).href;
      await imagem.decode();
      return imagem;
    }),
  );
  const imagemRodape = new Image();
  imagemRodape.src = new URL("../img/rodape-orcamento-localizacao.png", import.meta.url).href;
  await imagemRodape.decode();
  const largura = pdf.internal.pageSize.getWidth();
  const altura = pdf.internal.pageSize.getHeight();
  const alturaArte = (arte) => (largura * arte.naturalHeight) / arte.naturalWidth;
  const margens = {
    top: 11,
    bottom: alturaArte(imagemRodape) + 6,
    left: 11,
    right: 11,
  };
  const azul = [0, 58, 151];
  const linhas = agruparItensPdfEscolar(itens);
  const resumo = resumir(itens, orcamento?.desconto);
  const emissao = new Date(orcamento?.criadoEm || Date.now());
  const data = (opcoes) =>
    new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      ...opcoes,
    }).format(emissao);
  const prazo = dadosValidadeEscolar(orcamento);
  const validade = prazo.texto;
  const parcial =
    avisos.length > 0 ||
    linhas.some(({ item, preco }) => !item.emFalta && !Number.isInteger(preco));

  const dadosCliente = [orcamento?.cliente || "Consumidor final"];
  if (orcamento?.cnpj) dadosCliente.push("CNPJ: " + orcamento.cnpj);
  if (orcamento?.colegio) dadosCliente.push("COLÉGIO: " + orcamento.colegio);
  if (orcamento?.turma) dadosCliente.push("TURMA: " + orcamento.turma);
  tabelaPdf({
    margin: margens,
    startY: alturaArte(artes[0]) + 5,
    theme: "plain",
    head: [["CLIENTE", orcamento?.numero ? "LISTA Nº " + orcamento.numero : "LISTA ESCOLAR"]],
    body: [
      [
        dadosCliente.join("\n"),
        "EMISSÃO: " +
          data({ dateStyle: "short" }) +
          "\nVALIDADE: " +
          prazo.formatada +
          " (" +
          validade +
          ")\nVENDEDOR: CARLOS EDUARDO - 1006",
      ],
    ],
    styles: {
      fontSize: 10,
      cellPadding: 4,
      textColor: [38, 52, 76],
      fillColor: [250, 252, 255],
      valign: "top",
    },
    headStyles: {
      fontSize: 9,
      fontStyle: "bold",
      textColor: azul,
      fillColor: [239, 245, 252],
      cellPadding: { top: 3, right: 4, bottom: 3, left: 4 },
    },
    columnStyles: { 0: { cellWidth: 112 }, 1: { cellWidth: 76 } },
  });

  tabelaPdf({
    margin: margens,
    startY: pdf.lastAutoTable.finalY + 7,
    theme: "grid",
    head: [
      [
        "ITEM",
        "DESCRIÇÃO / PRODUTO",
        "STATUS",
        "UNIDADE DE MEDIDA",
        "QUANTIDADE",
        "VALOR UNITÁRIO",
        "VALOR TOTAL",
      ],
    ],
    body: linhas.map(({ item, descricao, preco }, indice) => {
      const disponibilidade = item.emFalta
        ? "Em falta"
        : Number.isInteger(preco)
          ? "Disponível"
          : "A confirmar";
      return [
        indice + 1,
        descricao,
        disponibilidade,
        item.unidade || "UN",
        qtd(item.quantidade ?? 1000),
        dinheiro(preco),
        item.emFalta ? "—" : dinheiro(item.subtotalCentavos),
      ];
    }),
    styles: {
      fontSize: 8,
      cellPadding: 2.2,
      lineColor: [190, 205, 228],
      lineWidth: 0.15,
      overflow: "linebreak",
    },
    bodyStyles: { fillColor: [235, 243, 254] },
    alternateRowStyles: { fillColor: [244, 248, 254] },
    headStyles: { fillColor: azul, halign: "center", valign: "middle" },
    columnStyles: {
      0: { cellWidth: 13, halign: "center" },
      1: { cellWidth: 44 },
      2: { cellWidth: 25, halign: "center", fontSize: 8, cellPadding: 2 },
      3: { cellWidth: 22, halign: "center" },
      4: { cellWidth: 22, halign: "center" },
      5: { cellWidth: 29, halign: "right" },
      6: { cellWidth: 33, halign: "right", fontStyle: "bold" },
    },
  });

  if (resumo.descontoCentavos)
    tabelaPdf({
      margin: margens,
      startY: pdf.lastAutoTable.finalY + 4,
      theme: "plain",
      rowPageBreak: "avoid",
      body: [
        [
          "SUBTOTAL: " + dinheiro(resumo.subtotalCentavos),
          "DESCONTO: " + dinheiro(resumo.descontoCentavos),
        ],
      ],
      styles: { fontSize: 9, textColor: azul, cellPadding: 2 },
    });

  const legenda = [
    "Legenda: Em falta = indisponível e fora do total. A confirmar = preço pendente.",
  ];
  if (orcamento?.elaboradoPor) legenda.unshift("Elaborado por: " + orcamento.elaboradoPor);
  if (legenda.length)
    tabelaPdf({
      margin: margens,
      startY: pdf.lastAutoTable.finalY + 4,
      theme: "plain",
      body: legenda.map((linha) => [linha]),
      styles: { fontSize: 8, cellPadding: 1.2 },
    });

  let inicioResumo = pdf.lastAutoTable.finalY + 6;
  if (inicioResumo + 24 + 34 > altura - margens.bottom) {
    pdf.addPage();
    inicioResumo = margens.top;
  }
  desenharResumoEscolar(pdf, {
    x: margens.left,
    y: inicioResumo,
    largura: largura - margens.left - margens.right,
    total: dinheiro(resumo.totalCentavos),
    validade,
    data: data({ dateStyle: "long" }),
    parcial,
  });

  const observacoes = [];
  if (orcamento?.observacao?.trim()) observacoes.push([orcamento.observacao.trim()]);
  const faltantes = linhas.filter(({ item }) => item.emFalta);
  if (faltantes.length) {
    observacoes.push(["ITENS EM FALTA NÃO ESTÃO INCLUÍDOS NO TOTAL."]);
    observacoes.push(["ITENS EM FALTA:"]);
    for (const { item, descricao } of faltantes)
      observacoes.push([
        qtd(item.quantidade ?? 1000) + " " + (item.unidade || "UN") + " - " + descricao,
      ]);
  }
  tabelaPdf({
    margin: margens,
    startY: inicioResumo + 30,
    theme: "plain",
    head: [["OBSERVAÇÕES"]],
    body: observacoes.length ? observacoes : [[""]],
    styles: {
      fontSize: 8.5,
      cellPadding: { top: 2, right: 5, bottom: 2, left: 10 },
      textColor: [30, 30, 30],
      fillColor: [247, 249, 252],
      overflow: "linebreak",
      minCellHeight: 7,
    },
    headStyles: {
      fontSize: 9,
      fontStyle: "bold",
      textColor: azul,
      fillColor: [247, 249, 252],
    },
    tableLineColor: [220, 228, 240],
    tableLineWidth: 0.35,
    didDrawCell: (d) => {
      pdf.setFillColor(...azul);
      pdf.rect(d.cell.x, d.cell.y, 1.2, d.cell.height, "F");
    },
  });

  pdf.setPage(1);
  pdf.addImage(artes[0], "PNG", 0, 0, largura, alturaArte(artes[0]), "cabecalho-escolar");
  const escalaCabecalhoEscolar = largura / 1059;
  pdf.link(
    380 * escalaCabecalhoEscolar,
    74 * escalaCabecalhoEscolar,
    300 * escalaCabecalhoEscolar,
    50 * escalaCabecalhoEscolar,
    { url: MAPS_PAPELARIA },
  );
  telefoneNaArte(pdf, "escolarCabecalho", largura);
  pdf.setPage(pdf.getNumberOfPages());
  const alturaRodape = alturaArte(imagemRodape);
  const topoRodape = altura - alturaRodape;
  const deslocamentoRodape = 12;
  const posicaoRodape = topoRodape + deslocamentoRodape;
  pdf.addImage(
    imagemRodape,
    "PNG",
    0,
    posicaoRodape,
    largura,
    alturaRodape,
    "rodape-escolar-localizacao",
  );

  // Links posicionados sobre os contatos e a chamada de avaliação da arte.
  const escalaRodape = largura / 2172;
  pdf.link(
    240 * escalaRodape,
    posicaoRodape + 185 * escalaRodape,
    580 * escalaRodape,
    200 * escalaRodape,
    { url: AVALIAR_PAPELARIA },
  );
  pdf.link(
    850 * escalaRodape,
    posicaoRodape + 210 * escalaRodape,
    425 * escalaRodape,
    155 * escalaRodape,
    { url: INSTAGRAM_PAPELARIA.url },
  );
  pdf.link(
    1300 * escalaRodape,
    posicaoRodape + 210 * escalaRodape,
    405 * escalaRodape,
    155 * escalaRodape,
    { url: WHATSAPP_PAPELARIA },
  );
  pdf.link(
    1720 * escalaRodape,
    posicaoRodape + 205 * escalaRodape,
    445 * escalaRodape,
    165 * escalaRodape,
    { url: MAPS_PAPELARIA },
  );
  pdf.link(
    75 * escalaRodape,
    posicaoRodape + 490 * escalaRodape,
    610 * escalaRodape,
    90 * escalaRodape,
    { url: CREDITO_DESENVOLVIMENTO.url },
  );

  // A arte traz uma paginação de exemplo; substituímos pela contagem real.
  const totalPaginas = pdf.getNumberOfPages();
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(11);
  pdf.setTextColor(190, 232, 255);
  pdf.text(
    "Página " + totalPaginas + " de " + totalPaginas,
    largura - 7,
    posicaoRodape + 550 * escalaRodape,
    { align: "right" },
  );
  return pdf;
}

export function iniciarEscolar(isAdmin, endpoint) {
  iniciarPaginacaoTabelas();
  const acessar = endpoint;
  endpoint = (...args) => withLoading(() => acessar(...args), "Processando lista escolar");
  const cliente = document.getElementById("page-listas-escolares");
  const produtosPage = document.getElementById("page-produtos-escolares");
  const registrosPage = document.getElementById("page-orcamentos-escolares");
  const estado = {
    cadastro: {},
    arquivos: [],
    itens: [],
    avisos: [],
    catalogo: [],
    orcamento: null,
    progresso: null,
    cancelar: null,
    registros: [],
    cursor: null,
    selecionados: new Set(),
    importacao: null,
    envio: false,
    revisaoEm: null,
    arquivar: false,
  };
  async function executar(pagina, fn) {
    try {
      await withLoading(fn, "Processando lista escolar");
    } catch (e) {
      avisar(pagina, e.message || "Ocorreu um erro. Tente novamente.", true);
    }
  }
  function avisar(pagina, msg, erro = false) {
    const regiao = pagina.querySelector(".es-feedback");
    regiao.textContent = msg;
    regiao.dataset.erro = erro ? "true" : "false";
  }
  function montar(pagina, titulo, descricao) {
    pagina.innerHTML = `<div class="${pagina === registrosPage || pagina === cliente ? "es-editor-padrao" : "es-wrap"}"><header class="page-header"><div><h2 class="page-title">${titulo}</h2><p class="page-subtitle">${descricao}</p></div>${pagina === registrosPage ? '<button type="button" class="btn-primary" data-es="nova-lista"><svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M10 3a1 1 0 011 1v5h5a1 1 0 110 2h-5v5a1 1 0 11-2 0v-5H4a1 1 0 110-2h5V4a1 1 0 011-1z" clip-rule="evenodd"/></svg><span>Nova lista</span></button>' : pagina === cliente && isAdmin ? '<button type="button" class="btn-secondary" data-es="listas-salvas">Listas salvas</button>' : ""}</header>
      <div class="es-feedback" role="status" aria-live="polite"></div><div class="${pagina === registrosPage || pagina === cliente ? "es-corpo es-corpo-padrao" : "es-corpo"}"></div></div>`;
  }
  montar(
    cliente,
    "Listas Escolares",
    "Envie sua lista para calcular o orçamento com os preços da Papelaria Futura.",
  );
  if (isAdmin) {
    montar(
      produtosPage,
      "Produtos Escolares",
      "Gerencie os produtos e preços usados nas listas escolares.",
    );
    montar(
      registrosPage,
      "Orçamentos Escolares",
      "Acompanhe os orçamentos e revise as pendências.",
    );
    const cabecalho = registrosPage.querySelector(".page-header"),
      acoes = document.createElement("div");
    acoes.className = "page-header-actions";
    acoes.innerHTML =
      btn("Importar JSON", "importar-lista-json", "btn-secondary") +
      btn("Prompt para o GPT", "prompt-lista-json", "btn-secondary") +
      '<input type="file" id="es-importar-lista-registros" name="es-importar-lista-registros" class="es-importar-lista-json" accept="application/json,.json" aria-label="Importar nova lista escolar em JSON" hidden>';
    acoes.append(cabecalho.lastElementChild);
    cabecalho.append(acoes);
  }
  const corpo = (p) => p.querySelector(".es-corpo");
  const acoesLista = () => btn("Escolher arquivos", "escolher") + btn("Tirar foto", "camera");
  const podeEditar = () => !["Finalizado", "Cancelado"].includes(estado.orcamento?.status);
  const estaOcupado = () => Boolean(estado.progresso || estado.envio);
  function desenharProgresso() {
    const regiao = cliente.querySelector(".es-progresso");
    if (!regiao) return;
    regiao.hidden = !estado.progresso;
    if (estado.progresso) {
      regiao.querySelector("strong").textContent = estado.progresso.etapa;
      regiao.querySelector("small").textContent = estado.progresso.detalhe;
    }
  }
  const svgVoltar =
    '<svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M9.707 16.707a1 1 0 01-1.414 0l-6-6a1 1 0 010-1.414l6-6a1 1 0 011.414 1.414L5.414 9H17a1 1 0 110 2H5.414l4.293 4.293a1 1 0 010 1.414z" clip-rule="evenodd"/></svg>';
  function paginaAtualDosItens() {
    return cliente.querySelector(".excel-table tbody")?.dataset.paginacaoLocalPagina;
  }
  function localizarMaterialPendente() {
    const item = estado.itens.find((i) => i.status !== "identificado");
    if (!item) return;
    const revisar = [...cliente.querySelectorAll('.excel-table [data-es="revisar"]')].find(
      (botao) => botao.dataset.id === item.id,
    );
    if (!revisar) return;
    revelarRegistroPaginado(revisar.closest("tr"));
    revisar.scrollIntoView({ block: "center", behavior: "smooth" });
    revisar.focus({ preventScroll: true });
  }

  function renderCliente(paginaItens = 1) {
    if (!estado.cadastro.validade) estado.cadastro.validade = validadeEscolar(estado.orcamento);
    const r = resumir(estado.itens, estado.orcamento?.desconto);
    const semEdicao = !podeEditar();
    const topo = cliente.querySelector(".page-header");
    topo.innerHTML = `<div class="page-title-com-voltar">${isAdmin ? '<button type="button" class="btn-icon" aria-label="Voltar para listas salvas" data-es="listas-salvas">' + svgVoltar + "</button>" : ""}<div><h2 class="page-title">${estado.orcamento ? "Editar lista escolar" : "Nova lista escolar"}</h2><p class="page-subtitle">Preencha os dados e adicione os materiais</p></div></div><div class="page-header-actions">${semEdicao ? "" : btn("Importar JSON", "importar-lista-json", "btn-secondary")}${btn("Prompt para o GPT", "prompt-lista-json", "btn-secondary")}${isAdmin ? '<button type="button" class="btn-ghost" data-es="listas-salvas">Listas salvas</button>' : ""}${estado.itens.length && !semEdicao ? btn('<svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor"><path d="M7.707 10.293a1 1 0 10-1.414 1.414l3 3a1 1 0 001.414 0l3-3a1 1 0 00-1.414-1.414L11 11.586V6h5a2 2 0 012 2v7a2 2 0 01-2 2H4a2 2 0 01-2-2V8a2 2 0 012-2h5v5.586l-1.293-1.293zM9 4a1 1 0 012 0v2H9V4z"/></svg> Salvar', "salvar", "btn-secondary") : ""}${estado.itens.length ? btn('<svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M6 2a2 2 0 00-2 2v12a2 2 0 002 2h8a2 2 0 002-2V7.414A2 2 0 0015.414 6L12 2.586A2 2 0 0010.586 2H6zm5 6a1 1 0 10-2 0v3.586l-1.293-1.293a1 1 0 10-1.414 1.414l3 3a1 1 0 001.414 0l3-3a1 1 0 00-1.414-1.414L11 11.586V8z" clip-rule="evenodd"/></svg> Gerar PDF', "pdf", "btn-primary") : ""}</div>`;
    const linhas = (itens) =>
      itens.map((i, indice) => [
        indice + 1,
        esc(limparNomeMaterial(i.nome || i.texto)),
        esc(i.unidade || "UN"),
        '<span class="es-quantidade">' + qtd(i.quantidade) + "</span>",
        !semEdicao && i.status !== "identificado"
          ? `<input id="es-preco-${indice}" name="es-preco-${indice}" class="excel-input es-preco-na-linha" ${dados(i.id)} aria-label="Preço unitário de ${esc(i.texto)}" inputmode="decimal" placeholder="0,00" value="${i.precoManualCentavos == null ? "" : dinheiro(i.precoManualCentavos)}">`
          : dinheiro(i.valorCentavos),
        i.emFalta ? "—" : dinheiro(i.subtotalCentavos),
        `<span class="es-status ${i.status}">${i.emFalta ? "Em falta" : statusItem[i.status]}</span>`,
        semEdicao
          ? i.emFalta ? "Em falta" : "Disponível"
          : `<select class="excel-input es-disponibilidade" ${dados(i.id)} aria-label="Disponibilidade de ${esc(i.nome || i.texto)}"><option value="disponivel" ${i.emFalta ? "" : "selected"}>Disponível</option><option value="em-falta" ${i.emFalta ? "selected" : ""}>Em falta</option></select>`,
        botaoRevisar(i.id, semEdicao) +
          (semEdicao ? "" : btn("Remover", "remover-item", "es-discreto", dados(i.id))),
      ]);
    const cab = [
      "#",
      "Descrição / Produto",
      "Unid. Medida",
      "Qtd.",
      "Valor Unit.",
      "Valor Total",
      "Situação",
      "Disponibilidade",
      "Ações",
    ];
    const pendentes = estado.itens.filter((i) => i.status !== "identificado");
    corpo(cliente).innerHTML = `
      ${estado.orcamento ? `<p class="es-referencia">Orçamento ${esc(estado.orcamento.numero ?? estado.orcamento.id)} · ${esc(estado.orcamento.status)}</p>` : ""}
      <section class="card" aria-label="Dados da lista"><h3 class="card-section-title">Cliente, colégio e turma</h3><div class="form-grid">${[
        ["cliente", "Nome do cliente"],
        ["colegio", "Colégio"],
        ["turma", "Turma"],
      ]
        .map(
          ([campo, rotulo]) =>
            `<label class="field"><span class="field-label">${rotulo}</span><input id="es-cadastro-${campo}" name="es-cadastro-${campo}" class="field-input field-input--plain" maxlength="100" data-es-cadastro="${campo}" value="${esc(estado.cadastro[campo])}" ${semEdicao ? "readonly" : ""}></label>`,
        )
        .join(
          "",
        )}<label class="field"><span class="field-label">Telefone / WhatsApp do cliente</span><input id="es-cadastro-telefone" name="es-cadastro-telefone" type="tel" autocomplete="tel" class="field-input field-input--plain" data-es-cadastro="telefone" maxlength="30" placeholder="(61) 99999-9999" value="${esc(estado.cadastro.telefone || "")}" ${semEdicao ? "readonly" : ""}></label><label class="field"><span class="field-label">Validade do orçamento</span><input id="es-cadastro-validade" name="es-cadastro-validade" type="date" class="field-input field-input--plain" data-es-cadastro="validade" value="${esc(estado.cadastro.validade)}" required ${semEdicao ? "readonly" : ""}></label></div></section>
      ${
        !estado.orcamento
          ? `<section class="es-painel">
        <div class="es-upload" data-soltar>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 16V4m-4 4 4-4 4 4M4 16v4h16v-4"/></svg>
          <h2>Envie sua lista escolar</h2><p>Arraste os arquivos ou escolha PDF, JPG, PNG ou WEBP. Até 12 arquivos e 20 MB no total.</p>
          <div class="es-acoes">${acoesLista()}</div>
          <input type="file" id="es-entrada-arquivos" name="es-entrada-arquivos" class="es-entrada" aria-label="Escolher arquivos" accept=".pdf,.jpg,.jpeg,.png,.webp" multiple hidden>
          <input type="file" id="es-camera-arquivo" name="es-camera-arquivo" class="es-camera" aria-label="Tirar foto" accept="image/*" capture="environment" hidden>
          <input type="file" id="es-substituto-arquivo" name="es-substituto-arquivo" class="es-substituto" aria-label="Substituir arquivo" accept=".pdf,.jpg,.jpeg,.png,.webp" hidden>
        </div>
        ${
          estado.arquivos.length
            ? `<ul class="es-arquivos">${estado.arquivos
                .map(
                  (
                    a,
                    i,
                  ) => `<li><span>${esc(a.name)} <small>${Math.ceil(a.size / 1024)} KB</small></span><div class="es-acoes">
          ${btn("Visualizar", "visualizar", "", dados(i))}${btn("Substituir", "substituir", "", dados(i))}${btn("Remover", "remover-arquivo", "es-discreto", dados(i))}</div></li>`,
                )
                .join("")}</ul>`
            : ""
        }
        <div class="es-acoes es-envio">${btn("Gerar orçamento", "gerar", "es-primario", estado.arquivos.length ? "" : "disabled")}
          ${btn("Adicionar material manualmente", "adicionar")}</div>
        <p class="es-nota">A leitura acontece no dispositivo. O texto dos materiais entra no histórico ao gerar o orçamento. Salve os arquivos originais apenas se forem necessários.</p>
      </section>`
          : ""
      }
      <section class="es-painel es-progresso" hidden><progress aria-label="Processamento da lista"></progress><div role="status"><strong></strong><small></small></div>${btn("Cancelar leitura", "cancelar-leitura")}</section>
      ${
        estado.avisos.length
          ? `<section class="es-painel es-aviso" id="es-avisos" tabindex="-1"><h2>Páginas para revisar</h2>
        <ul>${estado.avisos.map((a) => `<li>${esc(a)}</li>`).join("")}</ul>
        ${semEdicao ? "" : btn("Confirmar que revisei as páginas", "revisar-paginas")}</section>`
          : ""
      }
      ${
        estado.itens.length
          ? `
        <section class="card"><div class="es-cab-linha"><h3 class="card-section-title">Itens da lista</h3><div class="es-acoes">${semEdicao ? "" : btn("+ Adicionar material", "adicionar", "btn-secondary") + btn("Consolidar repetidos", "consolidar", "btn-ghost")}</div></div>
          <div class="excel-wrap">${tabela(cab, linhas(estado.itens))
            .replace('class="es-tabela"', 'class="excel-table es-lista-grade"')
            .replace(
              '<table class="excel-table es-lista-grade">',
              '<table class="excel-table es-lista-grade" role="grid" aria-label="Itens da lista escolar">',
            )
            .replace(/<td /g, '<td tabindex="-1" ')
            .replace(
              "</table>",
              '<tfoot><tr class="total-row"><td colspan="8" class="total-label es-total-lista-label">VALOR TOTAL DA LISTA</td><td class="total-value es-total-lista-value">' +
                dinheiro(r.totalCentavos) +
                "</td></tr></tfoot></table>",
            )}</div>
          <p class="es-nota es-navegacao-grade">Use as setas do teclado para navegar pelas linhas e colunas.</p>
          <div class="cotacao-desconto" aria-label="Desconto do orçamento escolar">
            ${
              isAdmin && !semEdicao && estado.orcamento
                ? `<form class="cotacao-desconto-campos es-desconto-form">
              <label class="field">Desconto no orçamento<select name="tipo" class="field-input field-input--plain"><option value="real">Em reais (R$)</option><option value="percentual" ${estado.orcamento.desconto?.tipo === "percentual" ? "selected" : ""}>Em percentual (%)</option></select></label>
              <label class="field">Valor do desconto<input class="field-input field-input--plain" name="valor" inputmode="decimal" value="${(estado.orcamento.desconto?.valor ?? 0) / 100}" required></label>
              <button class="es-btn es-primario" type="submit">Salvar desconto</button>
            </form>`
                : ""
            }
            <div class="cotacao-desconto-resumo"><p><span>Subtotal dos itens</span><strong>${dinheiro(r.subtotalCentavos)}</strong></p><p><span>Desconto aplicado</span><strong>${dinheiro(r.descontoCentavos)}</strong></p><p><span>Total com desconto</span><strong>${dinheiro(r.totalCentavos)}</strong></p></div>
          </div><label class="field es-observacao-pdf"><span class="field-label">Observações para o PDF</span><textarea id="es-cadastro-observacao" name="es-cadastro-observacao" class="field-input field-input--plain" data-es-cadastro="observacao" maxlength="4000" rows="4" placeholder="Digite a observação para o cliente" ${semEdicao ? "readonly" : ""}>${esc(estado.cadastro.observacao || "")}</textarea></label><p class="es-nota">Os nomes dos materiais em falta também aparecem automaticamente na caixa de observações do PDF.</p></section>
        <section class="es-painel es-final">
          ${!semEdicao && estado.arquivos.length && !estado.orcamento?.arquivos.length ? `<label class="es-check"><input type="checkbox" id="es-arquivar-originais" name="es-arquivar-originais" class="es-arquivar" ${estado.arquivar ? "checked" : ""}> Guardar os originais com o orçamento (até 2 MB)</label>` : ""}
          ${estado.orcamento?.arquivos.length ? `<h2>Arquivos originais</h2><ul class="es-arquivos">${estado.orcamento.arquivos.map((a) => `<li><span>${esc(a.nome)}</span>${btn("Visualizar", "arquivo-salvo", "", dados(a.id))}</li>`).join("")}</ul>` : ""}
          <div class="es-acoes">
          ${pendentes.length || estado.avisos.length ? btn("Revisar pendências", "pendencias") : ""}
          ${btn("Enviar ao cliente", "enviar-cliente")}${btn("Compartilhar", "compartilhar")}${btn("Imprimir", "imprimir")}${btn("Nova lista", "nova")}
          ${isAdmin && estado.orcamento && !semEdicao ? btn("Atualizar preços do orçamento", "reprecificar") + btn("Finalizar", "finalizar") + btn("Cancelar orçamento", "cancelar-orcamento") : ""}
          ${isAdmin && semEdicao ? btn("Reabrir para revisão", "reabrir") : ""}
          ${estado.orcamento ? btn("Excluir orçamento", "excluir-orcamento", "es-discreto") : ""}</div>
        </section>`
          : estado.orcamento
            ? `<section class="es-painel"><div class="es-acoes">${semEdicao ? "" : btn("Adicionar material", "adicionar", "es-primario")}${isAdmin && semEdicao ? btn("Reabrir para revisão", "reabrir") : ""}${btn("Nova lista", "nova")}${btn("Excluir orçamento", "excluir-orcamento")}</div></section>`
            : ""
      }
      ${!estado.orcamento && !isAdmin ? `<section class="es-painel"><div class="es-cab-linha"><h2>Meus orçamentos</h2>${btn("Carregar histórico", "meus")}</div><div class="es-historico"></div></section>` : ""}
      ${semEdicao ? "" : '<input type="file" id="es-importar-itens-json" name="es-importar-itens-json" class="es-importar-lista-json" accept="application/json,.json" aria-label="Importar itens da lista escolar em JSON" hidden>'}
      <dialog class="es-dialog" aria-labelledby="es-dialog-titulo"></dialog>`;
    const corpoItens = cliente.querySelector(".excel-table tbody");
    if (corpoItens) corpoItens.dataset.paginacaoLocalPagina = String(paginaItens);
    desenharProgresso();
  }
  renderCliente();

  async function aceitar(arquivos, substituto) {
    const validos = [],
      problemas = [];
    for (const arquivo of arquivos) {
      try {
        await tipoArquivo(arquivo);
        validos.push(arquivo);
      } catch (e) {
        problemas.push(arquivo.name + " — " + e.message);
      }
    }
    const proxima = [...estado.arquivos];
    if (substituto != null && validos.length) proxima.splice(substituto, 1, validos[0]);
    else
      for (const arquivo of validos) {
        if (
          !proxima.some(
            (a) =>
              a.name === arquivo.name &&
              a.size === arquivo.size &&
              a.lastModified === arquivo.lastModified,
          )
        )
          proxima.push(arquivo);
      }
    if (proxima.length > LIMITE_ARQUIVOS || proxima.reduce((n, a) => n + a.size, 0) > LIMITE_BYTES)
      throw new Error("Selecione até 12 arquivos, somando no máximo 20 MB.");
    estado.arquivos = proxima;
    renderCliente();
    avisar(cliente, problemas.length ? problemas.join(" ") : "", !!problemas.length);
  }
  function alterarInputs(ativo) {
    cliente.querySelectorAll("button,input,select,textarea").forEach((el) => {
      if (el.dataset.es !== "cancelar-leitura") {
        if (!ativo && !el.disabled) {
          el.dataset.esBloqueado = "";
          el.disabled = true;
        }
        if (ativo && "esBloqueado" in el.dataset) {
          el.disabled = false;
          delete el.dataset.esBloqueado;
        }
      }
    });
  }
  async function registrarLeitura(itens, avisos, { cadastro, anexar = false }, sinal, progresso) {
    const anteriores = anexar ? estado.itens : [],
      atual = anexar ? estado.orcamento : null;
    if (anteriores.length + itens.length > MAX_ITENS)
      throw Error(
        "A lista aceita até " +
          MAX_ITENS +
          " materiais. Importe menos itens ou crie uma nova lista.",
      );
    let inicio;
    try {
      sinal.throwIfAborted();
      progresso("Consultando produtos cadastrados");
      const resultado = await endpoint("identificar", { itens }, sinal);
      sinal.throwIfAborted();
      const todos = [...anteriores, ...resultado.itens];
      const destino = atual
        ? { id: atual.id, versao: atual.versao }
        : (inicio = await endpoint("inicio"));
      sinal.throwIfAborted();
      progresso("Calculando valores e registrando orçamento");
      const cancelar = cliente.querySelector('[data-es="cancelar-leitura"]');
      if (cancelar) cancelar.disabled = true;
      const alertas = [...new Set([...(anexar ? estado.avisos : []), ...avisos])].slice(0, 40);
      let salvo;
      try {
        salvo = await endpoint("salvar", {
          ...destino,
          itens: todos,
          avisos: alertas,
          cadastro,
        });
      } catch (erro) {
        const recuperado = await endpoint("orcamento", {
          id: destino.id,
        }).catch(() => null);
        if (
          !recuperado ||
          recuperado.versao <= destino.versao ||
          !todos.every((i) => recuperado.itens.some((r) => r.id === i.id))
        )
          throw erro;
        salvo = recuperado;
      }
      inicio = null;
      const sugestoes = new Map(todos.map((i) => [i.id, i.sugestoes]));
      estado.orcamento = salvo;
      estado.cadastro = {
        cliente: salvo.cliente,
        colegio: salvo.colegio,
        turma: salvo.turma,
        validade: validadeEscolar(salvo),
        observacao: salvo.observacao || "",
        telefone: salvo.telefone || "",
      };
      estado.itens = salvo.itens.map((i) => ({
        ...i,
        sugestoes: sugestoes.get(i.id),
      }));
      estado.avisos = salvo.avisos;
      if (resultado.catalogoVazio)
        avisar(
          cliente,
          "O catálogo escolar está vazio. Revise os materiais após o cadastro dos produtos.",
          true,
        );
    } catch (erro) {
      if (inicio)
        await endpoint("excluir", {
          id: inicio.id,
          versao: inicio.versao,
        }).catch(() => {});
      throw erro;
    }
  }
  function mostrarPromptListaJson() {
    document.querySelector(".es-prompt-lista-json[open]")?.close();
    const dialog = document.createElement("dialog");
    dialog.className = "es-dialog es-prompt-lista-json";
    dialog.setAttribute("aria-labelledby", "es-json-prompt-titulo");
    dialog.innerHTML =
      '<header class="modal-header"><h2 class="modal-title" id="es-json-prompt-titulo">Prompt para o GPT — Lista escolar</h2><button type="button" class="modal-close" aria-label="Fechar">×</button></header><div class="modal-body"><p>Copie este prompt e envie ao GPT junto com a lista. Depois, baixe o arquivo .json e use Importar JSON aqui.</p><textarea id="es-prompt-lista-json" name="es-prompt-lista-json" class="field-input field-input--plain" rows="16" readonly aria-label="Prompt da lista escolar"></textarea><p role="status" class="es-nota"></p></div><footer class="modal-footer"><button type="button" class="btn-secondary" data-copiar-prompt>Copiar prompt</button><button type="button" class="btn-ghost" data-fechar-prompt>Fechar</button></footer>';
    const campo = dialog.querySelector("textarea");
    campo.value = PROMPT_LISTA_ESCOLAR;
    dialog.querySelector(".modal-close").onclick = () => dialog.close();
    dialog.querySelector("[data-fechar-prompt]").onclick = () => dialog.close();
    dialog.querySelector("[data-copiar-prompt]").onclick = async () => {
      let copiou = false;
      try {
        await navigator.clipboard.writeText(campo.value);
        copiou = true;
      } catch {
        campo.focus();
        campo.select();
        try {
          copiou = document.execCommand("copy");
        } catch {}
      }
      dialog.querySelector("[role=status]").textContent = copiou
        ? "Prompt copiado. Cole no GPT junto com a lista."
        : "Selecione o texto e copie manualmente.";
    };
    dialog.addEventListener("close", () => dialog.remove(), { once: true });
    document.body.append(dialog);
    dialog.showModal();
  }
  async function importarListaJson(arquivo, nova = false) {
    if (estaOcupado()) throw Error("Aguarde a operação em andamento.");
    if (!nova && !podeEditar()) throw Error("Reabra o orçamento antes de importar materiais.");
    if (!/\.json$/i.test(arquivo.name) || arquivo.size > 2000000)
      throw Error("Selecione um arquivo .json de até 2 MB.");
    const leitura = lerListaEscolarJson(await arquivo.text(), {
      colegio: nova ? "" : estado.cadastro.colegio,
    });
    if (estaOcupado()) throw Error("Aguarde a operação em andamento.");
    if (
      nova &&
      estado.itens.length &&
      !confirm(
        "Criar uma nova lista a partir do JSON? A edição atual será substituída depois da importação.",
      )
    )
      return;
    const controle = new AbortController(),
      sinal = controle.signal,
      pagina = nova ? registrosPage : cliente;
    estado.cancelar = controle;
    const progresso = (etapa, detalhe = "") => {
      estado.progresso = { etapa, detalhe };
      desenharProgresso();
    };
    progresso("Conferindo o arquivo JSON");
    alterarInputs(false);
    avisar(pagina, "");
    try {
      const itens = await conferirLeitura(leitura.itens, leitura.avisos, sinal);
      const cadastro = Object.fromEntries(
        ["cliente", "colegio", "turma", "validade", "observacao", "telefone"].map((c) => [
          c,
          (!nova && estado.cadastro[c]) ||
            leitura.cadastro[c] ||
            (c === "validade" ? validadeEscolar() : ""),
        ]),
      );
      await registrarLeitura(itens, leitura.avisos, { cadastro, anexar: !nova }, sinal, progresso);
      if (nova) {
        estado.arquivos = [];
        estado.arquivar = false;
        window.navegar("listas-escolares");
      }
      avisar(
        cliente,
        "JSON importado e orçamento salvo. Os materiais foram consultados no catálogo.",
      );
    } catch (erro) {
      if (erro.name !== "AbortError") throw erro;
      avisar(pagina, "Importação cancelada. A lista anterior foi preservada.");
    } finally {
      estado.cancelar = null;
      estado.progresso = null;
      renderCliente();
    }
  }
  async function gerar() {
    if (!estado.arquivos.length || estaOcupado()) return;
    const controle = new AbortController();
    estado.cancelar = controle;
    const progresso = (etapa, detalhe = "") => {
      estado.progresso = { etapa, detalhe };
      desenharProgresso();
    };
    const sinal = controle.signal;
    avisar(cliente, "");
    progresso("Preparando leitura");
    alterarInputs(false);
    try {
      sinal.throwIfAborted();
      const leitura = await lerArquivos(estado.arquivos, { sinal, progresso });
      const avisos = leitura.avisos;
      let itens = leitura.itens;
      if (!itens.length) {
        estado.avisos = avisos;
        throw new Error(
          "Nenhum material pôde ser lido. Tente novamente ou adicione os itens manualmente.",
        );
      }
      progresso("Conferindo materiais antes da consulta ao catálogo");
      itens = await conferirLeitura(itens, avisos, sinal, estado.arquivos);
      sinal.throwIfAborted();
      await registrarLeitura(itens, avisos, { cadastro: estado.cadastro }, sinal, progresso);
    } catch (e) {
      if (e.name === "AbortError" && !sinal.aborted) controle.abort();
      if (sinal.aborted)
        avisar(cliente, "Leitura cancelada. Os arquivos estão disponíveis para tentar novamente.");
      else throw e;
    } finally {
      estado.cancelar = null;
      estado.progresso = null;
      renderCliente();
    }
  }
  function escolherProduto(item) {
    const dialog = cliente.querySelector("dialog");
    const semEdicao = !podeEditar();
    dialog.innerHTML = `<form class="es-form es-revisao">
      <header class="modal-header"><h2 class="modal-title" id="es-dialog-titulo">${item ? "Detalhes do material" : "Adicionar material"}</h2><button type="button" class="modal-close" data-es="fechar" aria-label="Fechar">×</button></header><div class="modal-body es-form">
      ${item?.original ? `<p class="es-nota"><strong>Texto original</strong><br>${esc(item.original)}</p>` : ""}
      ${item?.motivo ? nota(item.motivo) : ""}
      <label class="field"><span class="field-label">Texto do material</span><input class="field-input field-input--plain" name="texto" maxlength="220" required value="${esc(limparNomeMaterial(item?.texto))}" ${semEdicao ? "readonly" : ""}></label>
      <div class="es-campos">
        <label class="field"><span class="field-label">Quantidade</span><input name="quantidade" class="field-input field-input--plain es-quantidade-material" inputmode="decimal" value="${(item?.quantidade ?? 1000) / 1000}" ${semEdicao ? "readonly" : ""}></label>
        <label class="field"><span class="field-label">Unidade da lista</span><select class="field-input field-input--plain" name="unidade" data-unidade-inferida="${item?.unidadeInferida || !item?.unidade ? "true" : "false"}" ${semEdicao ? "disabled" : ""}>${item?.unidade && !UNIDADES.includes(item.unidade) ? '<option hidden selected value="' + esc(item.unidade) + '">' + esc(item.unidade) + "</option>" : ""}${UNIDADES.map((u) => '<option value="' + u + '" ' + ((item?.unidade || "UN") === u ? "selected" : "") + ">" + u + "</option>").join("")}</select></label>
      </div>
      ${
        semEdicao
          ? ""
          : `<label class="field"><span class="field-label">Pesquisar no catálogo</span><input id="es-pesquisa-material" name="es-pesquisa-material" class="field-input field-input--plain es-pesquisar-material" type="search" placeholder="Digite pelo menos 3 letras do nome"></label>
      <input type="hidden" name="produto"><div class="es-acoes es-resultados-produto" aria-label="Resultados da busca"></div>
      <p class="es-nota es-unidade-venda"></p>
      <label class="field"><span class="field-label">Preço unitário neste orçamento</span><input class="field-input field-input--plain" name="precoManual" inputmode="decimal" value="${(item?.produtoId ? item.valorCentavos : item?.precoManualCentavos) != null ? ((item.produtoId ? item.valorCentavos : item.precoManualCentavos) / 100).toFixed(2).replace(".", ",") : ""}"></label>
      <p class="es-nota">Para usar o preço do catálogo em um produto vinculado, deixe o campo em branco. O preço informado vale somente para este orçamento.</p>
      <label class="es-check"><input type="checkbox" name="emFalta" ${item?.emFalta ? "checked" : ""}> Em falta</label>
      ${item ? `<div class="es-acoes">${btn("Dividir material", "dividir-material", "btn-secondary", dados(item.id))}${estado.itens.findIndex((i) => i.id === item.id) > 0 ? btn("Unir com anterior", "unir-material", "btn-secondary", dados(item.id)) : ""}</div>` : ""}
      ${isAdmin ? `<label class="es-check"><input type="checkbox" name="aprender" checked> Memorizar para próximas listas (cadastra o produto se necessário)</label><p class="es-nota">Ao aplicar, a associação é salva no banco de dados para outras listas, mesmo depois de fechar o sistema. Para cadastrar um material novo, informe unidade e preço. Desmarque para alterar somente esta lista.</p>` : ""}
      `
      }</div><footer class="modal-footer"><button type="button" class="btn-ghost" data-es="fechar">${semEdicao ? "Fechar" : "Cancelar"}</button>${semEdicao ? "" : '<button class="btn-primary" type="submit">Aplicar alteração</button>'}</footer>
      </form>`;
    estado.revisaoEm = item;
    estado.produtosRevisao = [];
    if (!semEdicao) renderOpcoes(dialog, item?.produtoId);
    dialog.showModal();
  }
  function renderOpcoes(dialog, valor) {
    const select = dialog.querySelector("input[name=produto]");
    const atuais = estado.revisaoEm;
    const candidatos = [...estado.produtosRevisao];
    if (valor && atuais?.produtoId === valor && !candidatos.some((p) => p.id === valor)) {
      candidatos.unshift({
        id: valor,
        nome: atuais.nome,
        unidade: atuais.unidade,
        valorCentavos: atuais.precoCatalogoCentavos ?? atuais.valorCentavos,
      });
    }
    select.value = candidatos.some((p) => p.id === valor) ? valor : "";
    dialog.querySelector(".es-resultados-produto").innerHTML =
      candidatos
        .filter((p) => p.id !== select.value)
        .map((p) =>
          btn(
            esc(p.nome) + " · " + esc(p.unidade) + " · " + dinheiro(p.valorCentavos),
            "selecionar-produto",
            "btn-secondary",
            dados(p.id),
          ),
        )
        .join("") +
      (select.value ? btn("Desvincular produto", "selecionar-produto", "btn-ghost") : "");
    atualizarUnidade(dialog);
  }
  function atualizarUnidade(dialog) {
    const id = dialog.querySelector("input[name=produto]").value;
    const p =
      estado.produtosRevisao.find((p) => p.id === id) ||
      (id && estado.revisaoEm?.produtoId === id ? estado.revisaoEm : null);
    dialog.querySelector(".es-unidade-venda").textContent = p
      ? "Selecionado: " +
        p.nome +
        " · unidade de venda: " +
        p.unidade +
        " · preço do catálogo: " +
        dinheiro(p.precoCatalogoCentavos ?? p.valorCentavos) +
        "."
      : "";
  }
  async function aplicarMaterial(form) {
    const d = new FormData(form),
      antigo = estado.revisaoEm;
    const q = d.get("quantidade").trim() ? quantidadeMil(d.get("quantidade")) : 1000;
    const texto = limparNomeMaterial(d.get("texto")),
      unidade = d.get("unidade").trim().toUpperCase();
    if (!texto || (d.get("quantidade").trim() && !q))
      throw new Error("Informe o material e uma quantidade válida.");
    let p = estado.produtosRevisao.find((p) => p.id === d.get("produto"));
    if (!p && antigo?.produtoId && antigo.produtoId === d.get("produto"))
      p = { ...antigo, id: antigo.produtoId };
    if (p && !q) throw new Error("Confirme a quantidade antes de associar o produto.");
    if (!antigo && estado.itens.length >= MAX_ITENS)
      throw new Error("O orçamento aceita até 150 materiais.");
    const precoManual = d.get("precoManual").trim();
    const memorizar = isAdmin && d.has("aprender");
    if (memorizar && !p) {
      if (!q || !unidade || !precoManual)
        throw new Error("Informe quantidade, unidade e preço para cadastrar o produto.");
      p = await endpoint("produto_memorizar", {
        produto: { nome: texto, unidade, valorUnitario: precoManual },
      });
    }
    const precoInformado = precoManual ? centavos(precoManual) : null;
    const novo = {
      emFalta: d.has("emFalta"),
      precoManualCentavos: !p ? precoInformado : null,
      id: antigo?.id ?? novaId(),
      original: antigo?.original ?? "",
      texto,
      quantidade: q,
      unidade: unidade || "UN",
      unidadeInferida:
        form.elements.unidade.dataset.unidadeInferida === "true" && (!unidade || unidade === "UN"),
    };
    if (p) {
      const converterQ =
        unidade && unidade !== p.unidade && !novo.unidadeInferida ? converter(novo, p) : q;
      if (converterQ == null)
        throw new Error(
          "Preencha a quantidade na unidade de venda " +
            p.unidade +
            " e ajuste a unidade no campo acima.",
        );
      if (memorizar) {
        const memoria = await endpoint("associar", {
          texto: antigo?.texto || texto,
          textos: [antigo?.texto, texto].filter(Boolean),
          produtoId: p.id,
          emFalta: novo.emFalta,
        });
        if (memoria?.salvoNoBanco !== true || memoria.produtoId !== p.id || !memoria.associacoes) {
          throw new Error(
            "Não foi possível confirmar a gravação da associação no banco. Tente novamente.",
          );
        }
      }
      if (antigo?.produtoId === p.id)
        p = {
          ...p,
          nome: antigo.nome,
          unidade: antigo.unidade,
          valorCentavos: antigo.precoCatalogoCentavos ?? antigo.valorCentavos,
        };
      const precoCatalogo = p.precoCatalogoCentavos ?? p.valorCentavos;
      const precoPersonalizadoCentavos =
        precoInformado != null && precoInformado !== precoCatalogo ? precoInformado : null;
      const valorCentavos = precoPersonalizadoCentavos ?? precoCatalogo;
      Object.assign(novo, {
        quantidade: converterQ,
        nome: p.nome,
        unidade: p.unidade,
        unidadeInferida: false,
        produtoId: p.id,
        status: "identificado",
        precoCatalogoCentavos: precoCatalogo,
        precoPersonalizadoCentavos,
        valorCentavos,
        subtotalCentavos: subtotalItemEscolar({ ...novo, quantidade: converterQ }, valorCentavos),
      });
    } else {
      Object.assign(novo, {
        status: "nao_identificado",
        motivo: "Material sem associação no catálogo.",
      });
    }
    if (novo.status !== "identificado" && novo.precoManualCentavos != null) {
      novo.valorCentavos = novo.precoManualCentavos;
      novo.subtotalCentavos = subtotalItemEscolar(novo, novo.precoManualCentavos);
    }
    if (antigo) estado.itens = estado.itens.map((i) => (i.id === antigo.id ? novo : i));
    else estado.itens.push(novo);
    form.closest("dialog").close();
    renderCliente(paginaAtualDosItens());
    if (memorizar) {
      try {
        if (!(await salvar()))
          throw new Error("Aguarde a operação em andamento e salve o orçamento.");
      } catch (erro) {
        throw new Error(
          "A associação foi salva no banco para próximas listas, mas o orçamento ainda precisa ser salvo. " +
            erro.message,
        );
      }
      avisar(cliente, "Orçamento salvo e associação memorizada no banco para próximas listas.");
    }
  }
  function abrirBlob(blob, nome) {
    baixar(blob, nome);
    avisar(cliente, "Arquivo disponível nos downloads do navegador.");
  }
  function previaArquivo(arquivo, tipo) {
    const dialog = cliente.querySelector("dialog");
    const url = URL.createObjectURL(arquivo);
    dialog.innerHTML = `<div class="es-cab-linha"><h2 id="es-dialog-titulo">${esc(arquivo.name || "Arquivo original")}</h2>${btn("Fechar", "fechar")}</div>`;
    const previa = document.createElement(tipo === "application/pdf" ? "iframe" : "img");
    previa.src = url;
    previa.title = "Prévia de " + (arquivo.name || "arquivo");
    previa.alt = previa.title;
    dialog.append(previa);
    dialog.addEventListener("close", () => URL.revokeObjectURL(url), {
      once: true,
    });
    dialog.showModal();
  }
  function carregarOrcamento(o, paginaItens) {
    estado.orcamento = o;
    estado.cadastro = {
      cliente: o.cliente,
      colegio: o.colegio,
      turma: o.turma,
      validade: validadeEscolar(o),
      observacao: o.observacao || "",
      telefone: o.telefone || "",
    };
    estado.itens = o.itens;
    estado.avisos = o.avisos;
    estado.arquivar = false;
    renderCliente(paginaItens);
  }
  function dadosVersao() {
    return { id: estado.orcamento?.id, versao: estado.orcamento?.versao };
  }

  async function salvar(desconto) {
    if (estaOcupado()) return;
    estado.envio = true;
    alterarInputs(false);
    avisar(cliente, "Salvando orçamento…");
    try {
      const arquivos = estado.arquivar ? await serializarArquivos(estado.arquivos) : [];
      const salvo = await endpoint("salvar", {
        ...dadosVersao(),
        itens: estado.itens,
        avisos: estado.avisos,
        arquivos,
        desconto,
        cadastro: estado.cadastro,
      });
      carregarOrcamento(salvo, paginaAtualDosItens());
      if (arquivos.length) estado.arquivos = [];
      avisar(cliente, "Orçamento salvo.");
      return salvo;
    } finally {
      estado.envio = false;
      alterarInputs(true);
    }
  }
  function consolidar() {
    const mapa = new Map(),
      resultado = [];
    for (const item of estado.itens) {
      const chave = JSON.stringify([
        item.produtoId,
        item.unidade,
        item.valorCentavos,
        Boolean(item.emFalta),
      ]);
      const outro = item.produtoId && mapa.get(chave);
      if (!outro || outro.quantidade + item.quantidade > 10000000) {
        const copia = { ...item };
        mapa.set(chave, copia);
        resultado.push(copia);
      } else {
        outro.quantidade += item.quantidade;
        outro.subtotalCentavos = subtotalItemEscolar(outro);
        outro.original = [...new Set([outro.original, item.original].filter(Boolean))]
          .join(" / ")
          .slice(0, 300);
      }
    }
    estado.itens = resultado;
    renderCliente();
    avisar(cliente, "Materiais iguais foram agrupados e as quantidades foram somadas.");
  }
  async function arquivoParaCompartilhar(orcamento = null) {
    return new File(
      [
        blobPdfComLinksNovaAba(
          await pdfOrcamento(
            orcamento?.itens || estado.itens,
            orcamento?.avisos || estado.avisos,
            orcamento || {
              ...estado.orcamento,
              validade: estado.cadastro.validade,
              observacao: estado.cadastro.observacao,
            },
          ),
        ),
      ],
      "orcamento-escolar.pdf",
      { type: "application/pdf" },
    );
  }
  async function compartilhar(mensagem = "", orcamento = null) {
    const arquivo = await arquivoParaCompartilhar(orcamento);
    if (navigator.canShare?.({ files: [arquivo] })) {
      try {
        await navigator.share({
          files: [arquivo],
          title: "Orçamento escolar",
          ...(mensagem ? { text: mensagem } : {}),
        });
      } catch (e) {
        if (e.name !== "AbortError") throw e;
      }
    } else {
      baixar(arquivo, arquivo.name);
      avisar(cliente, "PDF baixado para compartilhar como anexo.");
    }
  }
  async function enviarSalvo(id) {
    const orcamento = await endpoint("orcamento", { id });
    abrirEnvioEscolar(
      orcamento.cliente,
      (mensagem) => compartilhar(mensagem, orcamento),
      orcamento.resumo.totalCentavos,
      {
        telefone: orcamento.telefone || "",
        prepararPdf: () => arquivoParaCompartilhar(orcamento),
        baixarPdf: (arquivo) => baixar(arquivo, arquivo.name),
      },
    );
  }
  function reset() {
    Object.assign(estado, {
      cadastro: {},
      arquivos: [],
      itens: [],
      avisos: [],
      orcamento: null,
      arquivar: false,
    });
    renderCliente();
    avisar(cliente, "");
  }
  const clienteAcoes = {
    "importar-lista-json": () => cliente.querySelector(".es-importar-lista-json")?.click(),
    "prompt-lista-json": mostrarPromptListaJson,
    "selecionar-produto": (id) => {
      const dialog = cliente.querySelector("dialog");
      if (!id) estado.produtosRevisao = [];
      renderOpcoes(dialog, id);
      const produto =
        estado.produtosRevisao.find((p) => p.id === id) ||
        (id && estado.revisaoEm?.produtoId === id ? estado.revisaoEm : null);
      const preco = produto?.precoCatalogoCentavos ?? produto?.valorCentavos;
      dialog.querySelector("[name=precoManual]").value =
        preco != null ? (preco / 100).toFixed(2).replace(".", ",") : "";
    },
    escolher: () => cliente.querySelector(".es-entrada").click(),
    camera: () => cliente.querySelector(".es-camera").click(),
    substituir: (id) => {
      const campo = cliente.querySelector(".es-substituto");
      campo.dataset.indice = id;
      campo.click();
    },
    "remover-arquivo": (id) => {
      estado.arquivos.splice(Number(id), 1);
      renderCliente();
    },
    visualizar: async (id) =>
      previaArquivo(estado.arquivos[id], await tipoArquivo(estado.arquivos[id])),
    "arquivo-salvo": async (id) => {
      const arquivo = await endpoint("arquivo", {
        id: estado.orcamento.id,
        arquivo: id,
      });
      const blob = new File(
        [Uint8Array.from(atob(arquivo.base64), (c) => c.charCodeAt(0))],
        arquivo.nome,
        { type: arquivo.tipo },
      );
      previaArquivo(blob, arquivo.tipo);
    },
    gerar,
    "cancelar-leitura": () => estado.cancelar?.abort(),
    fechar: () => cliente.querySelector("dialog").close(),
    revisar: (id) => escolherProduto(estado.itens.find((i) => i.id === id)),
    adicionar: () => escolherProduto(null),
    "remover-item": (id) => {
      const item = estado.itens.find((i) => i.id === id);
      if (!item || !podeEditar()) return;
      const dialog = cliente.querySelector("dialog");
      dialog.dataset.removerItem = id;
      dialog.innerHTML = `<div class="es-confirmacao-remocao"><header class="modal-header"><h2 class="modal-title" id="es-dialog-titulo">Remover material?</h2><button type="button" class="modal-close" data-es="fechar" aria-label="Fechar">×</button></header><div class="modal-body"><p>Deseja remover este material da lista?</p><p><strong>${esc(item.nome || item.texto)}</strong></p></div><footer class="modal-footer"><button type="button" class="btn-ghost" data-es="fechar">Cancelar</button>${btn("Remover material", "confirmar-remover-item", "btn-danger", dados(id))}</footer></div>`;
      dialog.addEventListener("close", () => delete dialog.dataset.removerItem, { once: true });
      dialog.showModal();
      dialog.querySelector('.modal-footer [data-es="fechar"]').focus();
    },
    "confirmar-remover-item": (id) => {
      const dialog = cliente.querySelector("dialog");
      if (!podeEditar() || !dialog.open || dialog.dataset.removerItem !== id) return;
      const paginaItens = paginaAtualDosItens();
      estado.itens = estado.itens.filter((i) => i.id !== id);
      dialog.close();
      renderCliente(paginaItens);
    },
    "dividir-material": (id) => {
      const item = estado.itens.find((i) => i.id === id);
      if (!item || !podeEditar()) return;
      const dialog = cliente.querySelector("dialog"),
        texto = dialog.querySelector('[name="texto"]')?.value || item.texto;
      dialog.innerHTML =
        '<header class="modal-header"><h2 class="modal-title" id="es-dialog-titulo">Dividir material</h2><button type="button" class="modal-close" data-es="fechar" aria-label="Fechar">×</button></header><div class="modal-body"><p>Escreva um produto por linha, com sua quantidade. Exemplo: 1 Caixa de lápis de cor e, na linha seguinte, 4 Cadernos 96 folhas. Os preços e associações serão revisados para cada novo produto.</p><textarea id="es-texto-divisao" name="es-texto-divisao" class="field-input es-texto-divisao" rows="6" aria-label="Um produto por linha"></textarea></div><footer class="modal-footer"><button type="button" class="btn-ghost" data-es="fechar">Cancelar</button>' +
        btn("Confirmar divisão", "confirmar-divisao", "btn-primary", dados(id)) +
        "</footer>";
      dialog.querySelector("textarea").value = texto;
    },
    "confirmar-divisao": (id) => {
      const i = estado.itens.findIndex((item) => item.id === id);
      if (i < 0 || !podeEditar()) return;
      const dialog = cliente.querySelector("dialog"),
        novos = dividirMaterial(estado.itens[i], dialog.querySelector("textarea").value);
      if (estado.itens.length + novos.length - 1 > MAX_ITENS)
        throw Error("Limite de 150 materiais.");
      estado.itens.splice(i, 1, ...novos);
      dialog.close();
      renderCliente();
    },
    "unir-material": (id) => {
      const i = estado.itens.findIndex((item) => item.id === id);
      if (i < 1 || !podeEditar()) return;
      const dialog = cliente.querySelector("dialog");
      dialog.innerHTML =
        '<header class="modal-header"><h2 class="modal-title" id="es-dialog-titulo">Unir descrições?</h2><button type="button" class="modal-close" data-es="fechar" aria-label="Fechar">×</button></header><div class="modal-body"><p>' +
        esc(estado.itens[i - 1].texto) +
        " + " +
        esc(estado.itens[i].texto) +
        '</p><p>A quantidade do material anterior será preservada. Confira novamente o produto e o preço antes de salvar.</p></div><footer class="modal-footer"><button type="button" class="btn-ghost" data-es="fechar">Cancelar</button>' +
        btn("Confirmar união", "confirmar-uniao", "btn-primary", dados(id)) +
        "</footer>";
    },
    "confirmar-uniao": (id) => {
      const i = estado.itens.findIndex((item) => item.id === id);
      if (i < 1 || !podeEditar()) return;
      estado.itens.splice(i - 1, 2, unirMateriais(estado.itens[i - 1], estado.itens[i]));
      cliente.querySelector("dialog").close();
      renderCliente();
    },
    consolidar: () => {
      if (confirm("Somar as quantidades de materiais iguais?")) consolidar();
    },
    pendencias: () => {
      const avisos = cliente.querySelector("#es-avisos");
      if (avisos) {
        avisos.scrollIntoView({ block: "start" });
        avisos.focus({ preventScroll: true });
      } else localizarMaterialPendente();
    },
    "revisar-paginas": () => {
      if (confirm("Confirma que conferiu as páginas com aviso e incluiu os materiais faltantes?")) {
        estado.avisos = [];
        renderCliente();
      }
    },
    salvar: () => salvar(),
    pdf: async () => {
      const pdf = await pdfOrcamento(estado.itens, estado.avisos, {
        ...estado.orcamento,
        validade: estado.cadastro.validade,
      });
      baixar(blobPdfComLinksNovaAba(pdf), "orcamento-escolar.pdf");
      if (estado.itens.some((i) => i.status !== "identificado")) localizarMaterialPendente();
    },
    "enviar-cliente": () =>
      abrirEnvioEscolar(
        estado.cadastro.cliente || estado.orcamento?.cliente,
        compartilhar,
        resumir(estado.itens, estado.orcamento?.desconto).totalCentavos,
        {
          telefone: estado.cadastro.telefone || "",
          prepararPdf: () => arquivoParaCompartilhar(),
          baixarPdf: (arquivo) => baixar(arquivo, arquivo.name),
        },
      ),
    "enviar-salvo": enviarSalvo,
    compartilhar,
    imprimir: async () => {
      const pdf = await pdfOrcamento(estado.itens, estado.avisos, {
        ...estado.orcamento,
        validade: estado.cadastro.validade,
      });
      pdf.autoPrint();
      const blob = blobPdfComLinksNovaAba(pdf),
        url = URL.createObjectURL(blob);
      if (!window.open(url, "_blank")) abrirBlob(blob, "orcamento-escolar.pdf");
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    },
    nova: () => {
      if (
        !estado.itens.length ||
        confirm("Iniciar uma nova lista? Alterações sem salvar serão descartadas.")
      )
        reset();
    },
    meus: () => carregarMeus(),
    "meus-mais": (id) => carregarMeus(id),
    "abrir-orcamento": async (id) => {
      const salvo = await endpoint("orcamento", { id });
      estado.arquivos = [];
      carregarOrcamento(salvo);
      avisar(cliente, "");
    },
    reprecificar: async () => {
      if (
        confirm(
          "Atualizar os preços do orçamento salvo com os valores atuais do cadastro? Alterações locais precisam ser salvas antes.",
        )
      ) {
        carregarOrcamento(await endpoint("reprecificar", dadosVersao()));
      }
    },
    finalizar: () => trocarStatus("Finalizado"),
    "cancelar-orcamento": () => trocarStatus("Cancelado"),
    reabrir: () => trocarStatus("Aguardando revisão"),
    "excluir-orcamento": async () => {
      if (!confirm("Excluir este orçamento e seus documentos originais?")) return;
      await endpoint("excluir", dadosVersao());
      reset();
      avisar(cliente, "Orçamento excluído.");
    },
  };
  async function trocarStatus(status) {
    if (!confirm(`Alterar o status para “${status}”? Salve as alterações antes de continuar.`))
      return;
    carregarOrcamento(await endpoint("status", { ...dadosVersao(), status }));
  }
  async function carregarMeus(cursor) {
    const r = await endpoint("orcamentos", { cursor, apenasMeus: true });
    const area = cliente.querySelector(".es-historico");
    if (!cursor) area.replaceChildren();
    area.querySelector('[data-es="meus-mais"]')?.remove();
    if (cursor && area.querySelector("tbody")) {
      const lote = document.createElement("div");
      lote.innerHTML = htmlOrcamentos(r.registros);
      area.querySelector("tbody").append(...(lote.querySelector("tbody")?.children || []));
    } else area.insertAdjacentHTML("beforeend", htmlOrcamentos(r.registros));
    if (r.proximo)
      area.insertAdjacentHTML("beforeend", btn("Carregar mais", "meus-mais", "", dados(r.proximo)));
  }
  function acionar(pagina, acoes) {
    pagina.addEventListener("click", (e) => {
      const controle = e.target.closest("button[data-es]");
      const func = acoes[controle?.dataset.es];
      if (controle && func) executar(pagina, () => func(controle.dataset.id));
    });
  }
  clienteAcoes["listas-salvas"] = () => window.navegar("orcamentos-escolares");
  acionar(cliente, clienteAcoes);
  cliente.addEventListener("click", (e) => {
    const celula = e.target.closest(".es-lista-grade tbody td");
    if (celula && !e.target.closest("input,button,select,textarea,a")) celula.focus();
  });
  cliente.addEventListener("keydown", (e) => {
    const celula = e.target.closest(".es-lista-grade tbody td");
    if (!celula || !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) return;
    const campo = e.target.closest("input,textarea");
    if (
      campo &&
      (e.key === "ArrowLeft" || e.key === "ArrowRight") &&
      typeof campo.selectionStart === "number"
    ) {
      const noComeco = campo.selectionStart === 0 && campo.selectionEnd === 0;
      const noFim =
        campo.selectionStart === campo.value.length && campo.selectionEnd === campo.value.length;
      if ((e.key === "ArrowLeft" && !noComeco) || (e.key === "ArrowRight" && !noFim)) return;
    }
    const tabela = celula.closest("table"),
      linhas = [...tabela.tBodies[0].rows].filter(
        (linha) => !linha.hasAttribute("data-pf-pagina-oculta"),
      );
    let linha = linhas.indexOf(celula.parentElement),
      coluna = celula.cellIndex;
    if (e.key === "ArrowUp") linha--;
    if (e.key === "ArrowDown") linha++;
    if (e.key === "ArrowLeft") coluna--;
    if (e.key === "ArrowRight") coluna++;
    e.preventDefault();
    const destino = linhas[linha]?.cells[coluna];
    if (!destino) return;
    const controle = destino.querySelector(
      "input:not([disabled]),button:not([disabled]),select:not([disabled]),textarea:not([disabled])",
    );
    (controle || destino).focus();
  });
  function atualizarTotaisDaLista() {
    const resumo = resumir(estado.itens, estado.orcamento?.desconto);
    const total = cliente.querySelector(".total-value");
    if (total) total.textContent = dinheiro(resumo.totalCentavos);
    const valores = [resumo.subtotalCentavos, resumo.descontoCentavos, resumo.totalCentavos];
    cliente.querySelectorAll(".cotacao-desconto-resumo strong").forEach((el, i) => {
      el.textContent = dinheiro(valores[i]);
    });
  }
  cliente.addEventListener("change", (e) => {
    const el = e.target;
    if (el.matches(".es-disponibilidade")) {
      const item = estado.itens.find((i) => i.id === el.dataset.id);
      if (!item || !podeEditar()) return;
      item.emFalta = el.value === "em-falta";
      item.subtotalCentavos = subtotalItemEscolar(item, item.valorCentavos);
      const linha = el.closest("tr");
      const total = linha?.querySelectorAll("td")[5];
      const status = linha?.querySelectorAll("td")[6];
      if (total) total.textContent = item.emFalta ? "—" : dinheiro(item.subtotalCentavos);
      if (status) status.innerHTML = `<span class="es-status ${item.status}">${item.emFalta ? "Em falta" : statusItem[item.status]}</span>`;
      atualizarTotaisDaLista();
      avisar(cliente, "Disponibilidade atualizada. Salve o orçamento para guardar a alteração.");
      return;
    }
    if (el.matches(".es-importar-lista-json")) {
      const arquivo = el.files[0];
      el.value = "";
      if (arquivo) executar(cliente, () => importarListaJson(arquivo));
      return;
    }
    if (el.matches(".es-preco-na-linha")) {
      executar(cliente, () => {
        const item = estado.itens.find((i) => i.id === el.dataset.id);
        if (!item || !podeEditar() || item.status === "identificado") return;
        try {
          const preco = el.value.trim() ? centavos(el.value) : null;
          item.precoManualCentavos = item.valorCentavos = preco;
          item.subtotalCentavos = subtotalItemEscolar(item, preco);
          el.closest("td").nextElementSibling.textContent = item.emFalta
            ? "—"
            : dinheiro(item.subtotalCentavos);
          atualizarTotaisDaLista();
          avisar(cliente, "Preço atualizado. Salve o orçamento para guardar a alteração.");
        } catch (erro) {
          el.value = item.precoManualCentavos == null ? "" : dinheiro(item.precoManualCentavos);
          throw erro;
        }
      });
    }
    if (el.matches(".es-arquivar")) {
      estado.arquivar = el.checked;
      return;
    }
    if (el.matches(".es-entrada,.es-camera,.es-substituto") && el.files.length)
      executar(cliente, () => aceitar([...el.files], el.dataset.indice));
  });
  let temporizadorProdutos;
  cliente.addEventListener("input", (e) => {
    if (e.target.matches("[name=unidade]")) e.target.dataset.unidadeInferida = "false";
    if (e.target.matches("[data-es-cadastro]"))
      estado.cadastro[e.target.dataset.esCadastro] = e.target.value;
    if (e.target.matches(".es-pesquisar-material")) {
      const campo = e.target,
        dialog = campo.closest("dialog");
      const termo = campo.value.trim();
      clearTimeout(temporizadorProdutos);
      const select = dialog.querySelector("input[name=produto]");
      const selecionado = estado.produtosRevisao.find((p) => p.id === select.value);
      estado.produtosRevisao = selecionado ? [selecionado] : [];
      renderOpcoes(dialog, select.value);
      if (termo.length < 3) return;
      temporizadorProdutos = setTimeout(
        () =>
          executar(cliente, async () => {
            if (!campo.isConnected || !dialog.open || campo.value.trim() !== termo) return;
            const encontrados = await endpoint("pesquisar_produtos", {
              texto: termo,
            });
            if (!campo.isConnected || !dialog.open || campo.value.trim() !== termo) return;
            const valor = select.value;
            const selecionado = estado.produtosRevisao.find((p) => p.id === valor);
            estado.produtosRevisao =
              selecionado && !encontrados.some((p) => p.id === valor)
                ? [selecionado, ...encontrados]
                : encontrados;
            renderOpcoes(dialog, valor);
            if (!encontrados.length)
              dialog.querySelector(".es-unidade-venda").textContent =
                "Nenhum produto encontrado para esse início de nome.";
          }),
        350,
      );
    }
  });
  for (const evento of ["dragover", "dragleave", "drop"])
    cliente.addEventListener(evento, (e) => {
      const zona = e.target.closest("[data-soltar]");
      if (!zona) return;
      e.preventDefault();
      zona.classList.toggle("es-soltar", evento === "dragover");
      if (evento === "drop" && !estaOcupado())
        executar(cliente, () => aceitar([...e.dataTransfer.files]));
    });
  cliente.addEventListener("submit", (e) => {
    if (e.target.matches(".es-desconto-form")) {
      e.preventDefault();
      executar(cliente, () => {
        const campos = new FormData(e.target);
        return salvar({
          tipo: campos.get("tipo"),
          valor: centavos(campos.get("valor")),
        });
      });
      return;
    }
    if (!e.target.matches(".es-revisao")) return;
    e.preventDefault();
    if (e.target.dataset.salvando === "true") return;
    e.target.dataset.salvando = "true";
    const botao = e.target.querySelector("[type=submit]");
    botao.disabled = true;
    executar(cliente, async () => {
      try {
        await aplicarMaterial(e.target);
      } catch (erro) {
        if (!e.target.isConnected) throw erro;
        let msg = e.target.querySelector(".es-form-erro");
        if (!msg) {
          msg = document.createElement("p");
          msg.className = "es-form-erro";
          msg.setAttribute("role", "alert");
          botao.before(msg);
        }
        msg.textContent =
          erro?.code === "resource-exhausted" ||
          /quota exceeded|resource-exhausted/i.test(erro?.message || "")
            ? "O Firebase atingiu o limite temporário de leituras. Esta alteração não foi salva; aguarde a liberação da cota antes de tentar novamente."
            : erro.message;
      } finally {
        botao.disabled = false;
        delete e.target.dataset.salvando;
      }
    });
  });

  function htmlOrcamentos(registros, historico = false) {
    if (!registros.length) return nota("Nenhum orçamento encontrado.");
    return `<div class="table-wrap"><table class="data-table es-orcamentos-tabela" data-pf-abrir-existente ${historico ? 'id="tabelaListasEscolares"' : ""}><thead><tr>
      <th>Cliente</th><th>Colégio</th><th>Turma</th><th class="td-data-col">Data</th><th class="col-right td-valor-col">Valor total</th><th>Status</th><th class="col-center td-actions-col">Ações</th>
      </tr></thead><tbody>${registros
        .map(
          (o) => `<tr>
        <td><strong>${esc(o.cliente || "—")}</strong></td><td>${esc(o.colegio || "—")}</td><td>${esc(o.turma || "—")}</td><td class="td-data-col">${dataLista.format(new Date(o.criadoEm))}</td>
        <td class="col-right td-valor-col"><strong>${dinheiro(o.resumo.totalCentavos)}</strong></td>
        <td><span class="badge ${["Finalizado", "Orçamento completo"].includes(o.status) ? "badge--aprovada" : o.status === "Cancelado" ? "badge--recusada" : "badge--expirada"}">${esc(o.status)}</span></td>
        <td class="td-actions-col col-center"><div class="td-actions-wrap td-actions-wrap--cotacoes"><button type="button" class="btn-action btn-action--view" data-es="abrir-orcamento" ${dados(o.id)}><svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor"><path d="M10 12a2 2 0 100-4 2 2 0 000 4z"/><path fill-rule="evenodd" d="M.458 10C1.732 5.943 5.522 3 10 3s8.268 2.943 9.542 7c-1.274 4.057-5.064 7-9.542 7S1.732 14.057.458 10zM14 10a4 4 0 11-8 0 4 4 0 018 0z" clip-rule="evenodd"/></svg>Abrir</button>
          <button type="button" class="btn-action btn-action--send" data-es="enviar-salvo" ${dados(o.id)} title="Enviar ao cliente" aria-label="Enviar orçamento ao cliente"><svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor"><path d="M2 4h16v12H2V4zm1 1 7 5 7-5H3zm14 2-7 5-7-5v8h14V7z"/></svg>Enviar</button>
          ${isAdmin ? `<button type="button" class="btn-action btn-action--pdf" data-es="pdf-salvo" ${dados(o.id)}><svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M6 2a2 2 0 00-2 2v12a2 2 0 002 2h8a2 2 0 002-2V7.414A2 2 0 0015.414 6L12 2.586A2 2 0 0010.586 2H6zm5 6a1 1 0 10-2 0v3.586l-1.293-1.293a1 1 0 10-1.414 1.414l3 3a1 1 0 001.414 0l3-3a1 1 0 00-1.414-1.414L11 11.586V8z" clip-rule="evenodd"/></svg>PDF</button><button type="button" class="btn-action btn-action--edit" data-es="editar-salvo" ${dados(o.id)}><svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor"><path d="M13.586 3.586a2 2 0 112.828 2.828l-.793.793-2.828-2.828.793-.793zM11.379 5.793L3 14.172V17h2.828l8.38-8.379-2.83-2.828z"/></svg>Editar</button><button type="button" class="btn-action btn-action--delete" data-es="excluir-salvo" ${dados(o.id)}><svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z" clip-rule="evenodd"/></svg>Excluir</button>` : ""}</div></td>
      </tr>`,
        )
        .join("")}</tbody></table></div>`;
  }
  if (!isAdmin) return;
  let paginaProdutos = 1;
  let consultaProdutos = 0,
    buscaProdutosTimer;

  function renderProdutos() {
    corpo(produtosPage).innerHTML = `<section class="es-painel">
      <h2>Novo produto</h2>
      <form class="es-form es-produto">
        <input type="hidden" name="id">
        <div class="es-campos es-campos-produto">
          <label>Nome do produto<input name="nome" maxlength="180" required></label>
          <label>Unidade de medida<input name="unidade" list="es-unidades" maxlength="24" placeholder="Selecione ou digite" required></label>
          <label>Valor unitário (R$)<input name="valorUnitario" inputmode="decimal" placeholder="0,00" required></label>
        </div>
        <datalist id="es-unidades">${UNIDADES.map((v) => `<option value="${v}"></option>`).join("")}</datalist>
        <div class="es-acoes"><button class="es-btn es-primario" type="submit">Salvar produto</button>${btn("Limpar campos", "limpar")}</div>
      </form>
    </section>
    <section class="es-painel">
      <div class="es-cab-linha"><h2>Catálogo escolar</h2><div class="es-acoes">
        ${btn("Importar JSON ou CSV", "importar")}${btn("Exportar JSON", "json")}${btn("Exportar CSV", "csv")}
      </div></div>
      <div class="es-campos">
          <label>Buscar por nome<input id="es-busca-produto" name="es-busca-produto" type="search" class="es-busca-produto" placeholder="Nome do material"></label>
        <label>Unidade<select id="es-filtro-unidade" name="es-filtro-unidade" class="es-filtro-unidade"><option value="">Todas</option>
        ${[...new Set([...UNIDADES, ...estado.catalogo.map((p) => p.unidade)])]
          .sort()
          .map((v) => `<option>${esc(v)}</option>`)
          .join("")}</select></label>
      </div>
      <div class="es-acoes">${btn("Modelo JSON", "modelo-json")}${btn("Modelo CSV", "modelo-csv")}${btn("Excluir selecionados", "excluir-produtos", "es-discreto")}</div>
      <input type="file" id="es-importar-catalogo" name="es-importar-catalogo" class="es-importar-arquivo" accept=".json,.csv" aria-label="Importar catálogo" hidden>
      <div class="es-prod-lista" id="es-produtos-pagina"></div>
    </section>
    <section class="es-painel"><div class="es-cab-linha"><h2>Associações aprendidas</h2>${btn("Carregar associações", "associacoes")}</div><div class="es-associacoes"></div></section>
    <dialog class="es-dialog" aria-labelledby="es-importacao-titulo"></dialog>`;
    produtosPage.querySelector(".es-prod-lista").textContent = "Carregando produtos…";
  }
  async function renderTabelaProdutos(atualizar = false) {
    const token = ++consultaProdutos;
    const filtro = produtosPage.querySelector(".es-filtro-unidade").value;
    const busca = normalizar(produtosPage.querySelector(".es-busca-produto").value);
    const area = produtosPage.querySelector(".es-prod-lista");
    const r = await endpoint("produtos_pagina", {
      pagina: paginaProdutos,
      busca,
      unidade: filtro,
      atualizar,
    });
    if (token !== consultaProdutos || !area.isConnected) return;
    paginaProdutos = r.pagina;
    const visiveis = r.itens;
    const conhecidos = new Map(estado.catalogo.map((p) => [p.id, p]));
    for (const p of visiveis) conhecidos.set(p.id, p);
    estado.catalogo = [...conhecidos.values()];
    const excluir = produtosPage.querySelector('[data-es="excluir-produtos"]');
    excluir.disabled = !estado.selecionados.size;
    excluir.textContent =
      "Excluir selecionados" + (estado.selecionados.size ? ` (${estado.selecionados.size})` : "");
    area.innerHTML = visiveis.length
      ? tabela(
          ["Selecionar", "Nome", "Unidade", "Valor unitário", "Ações"],
          visiveis.map((p) => [
            `<input type="checkbox" class="es-marcar-produto" data-id="${esc(p.id)}" aria-label="Selecionar ${esc(p.nome)}" ${estado.selecionados.has(p.id) ? "checked" : ""}>`,
            esc(p.nome),
            esc(p.unidade),
            dinheiro(p.valorCentavos),
            btn("Editar", "editar-produto", "", dados(p.id)) +
              btn("Excluir", "excluir-produto", "es-discreto", dados(p.id)),
          ]),
        )
      : nota("Nenhum produto encontrado.");
    montarPaginacao(area, r, async (passo) => {
      if (!passo) {
        await executar(produtosPage, () => carregarProdutos(true));
        return;
      }
      paginaProdutos += passo;
      try {
        await renderTabelaProdutos();
      } catch (e) {
        paginaProdutos -= passo;
        throw e;
      }
    });
  }
  async function carregarProdutos(atualizar = false) {
    clearTimeout(buscaProdutosTimer);
    paginaProdutos = 1;
    estado.catalogo = [];
    estado.selecionados.clear();
    renderProdutos();
    try {
      await renderTabelaProdutos(atualizar);
    } catch (e) {
      produtosPage.querySelector(".es-prod-lista").textContent =
        "Não foi possível carregar os produtos. Abra novamente a seção para tentar de novo.";
      throw e;
    }
  }
  async function excluirProdutos(ids) {
    if (!ids.length || !confirm(`Excluir ${ids.length} produto(s) do catálogo?`)) return;
    for (let i = 0; i < ids.length; i += 200)
      await endpoint("produto_excluir", { ids: ids.slice(i, i + 200) });
    await carregarProdutos();
    avisar(produtosPage, "Produtos excluídos.");
  }
  function limparProduto() {
    produtosPage.querySelector(".es-produto").reset();
    produtosPage.querySelector("[name=id]").value = "";
    produtosPage.querySelector(".es-painel h2").textContent = "Novo produto";
  }
  const paraExportar = (produtos) =>
    produtos.map((p) => ({
      nome: p.nome,
      unidade: p.unidade,
      valorUnitario: p.valorCentavos / 100,
    }));
  const exemplo = [{ nome: "Borracha branca", unidade: "UN", valorUnitario: 2 }];
  async function exportarCatalogo(json, modelo) {
    const registros = modelo ? exemplo : paraExportar(await endpoint("catalogo"));
    const csv = (v) => {
      const texto = String(v);
      const seguro = /^[=+@\-\t\r]/.test(texto) ? "'" + texto : texto;
      return '"' + seguro.replaceAll('"', '""') + '"';
    };
    const conteudo = json
      ? JSON.stringify(registros, null, 2)
      : "\uFEFFnome;unidade;valorUnitario\r\n" +
        registros
          .map((p) =>
            [p.nome, p.unidade, p.valorUnitario.toFixed(2).replace(".", ",")].map(csv).join(";"),
          )
          .join("\r\n");
    baixar(
      new Blob([conteudo], {
        type: json ? "application/json" : "text/csv;charset=utf-8",
      }),
      `${modelo ? "modelo" : "produtos"}-escolares.${json ? "json" : "csv"}`,
    );
  }
  async function exibirImportacao(arquivo) {
    if (arquivo.size > 300000) throw new Error("O arquivo de importação aceita até 300 KB.");
    const json = /\.json$/i.test(arquivo.name);
    if (!json && !/\.csv$/i.test(arquivo.name))
      throw new Error("Selecione um arquivo JSON ou CSV.");
    let registros;
    try {
      registros = lerCatalogo(await arquivo.text(), json);
    } catch (e) {
      throw new Error(json ? "JSON inválido. Use o arquivo de modelo." : e.message);
    }
    estado.importacao = revisarImportacao(registros, await endpoint("catalogo"));
    const dialog = produtosPage.querySelector("dialog");
    dialog.innerHTML = `<form class="es-form es-importacao">
      <div class="es-cab-linha"><h2 id="es-importacao-titulo">Prévia da importação</h2>${btn("Fechar", "fechar-importacao")}</div>
      ${tabela(
        ["Nome", "Unidade", "Valor unitário", "Validação"],
        estado.importacao.map(({ produto, erro, nota }) => [
          esc(produto.nome),
          esc(produto.unidade),
          erro ? "—" : dinheiro(centavos(produto.valorUnitario)),
          esc(nota),
        ]),
      )}
      <label>Para produtos já cadastrados
        <select name="duplicados"><option value="ignorar">Ignorar duplicados</option><option value="atualizar">Atualizar valores</option></select>
      </label>
      <p class="es-nota">Linhas inválidas serão ignoradas. Em linhas repetidas no arquivo, vale a última linha válida.</p>
      <button type="submit" class="es-btn es-primario" ${estado.importacao.some((r) => !r.erro) ? "" : "disabled"}>Confirmar importação</button>
    </form>`;
    dialog.showModal();
  }
  async function carregarAssociacoes() {
    const registros = await endpoint("associacoes");
    const associados = new Map(
      (registros.length ? await endpoint("catalogo") : []).map((p) => [p.id, p.nome]),
    );
    produtosPage.querySelector(".es-associacoes").innerHTML = registros.length
      ? tabela(
          ["Texto reconhecido", "Produto", "Ações"],
          registros.map((r) => [
            esc(r.texto),
            esc(associados.get(r.produtoId) || "Produto excluído"),
            btn("Desfazer", "desassociar", "es-discreto", dados(r.id)),
          ]),
        )
      : nota("Nenhuma associação aprendida.");
  }
  acionar(produtosPage, {
    importar: () => produtosPage.querySelector(".es-importar-arquivo").click(),
    limpar: limparProduto,
    "editar-produto": (id) => {
      const p = estado.catalogo.find((p) => p.id === id);
      const form = produtosPage.querySelector("form");
      for (const [k, v] of Object.entries({
        id,
        nome: p.nome,
        unidade: p.unidade,
        valorUnitario: (p.valorCentavos / 100).toFixed(2).replace(".", ","),
      }))
        form.elements[k].value = v;
      produtosPage.querySelector(".es-painel h2").textContent = "Editar produto";
      form.elements.nome.focus();
    },
    "excluir-produto": (id) => excluirProdutos([id]),
    "excluir-produtos": () => excluirProdutos([...estado.selecionados]),
    json: () => exportarCatalogo(true, false),
    csv: () => exportarCatalogo(false, false),
    "modelo-json": () => exportarCatalogo(true, true),
    "modelo-csv": () => exportarCatalogo(false, true),
    "fechar-importacao": () => produtosPage.querySelector("dialog").close(),
    associacoes: carregarAssociacoes,
    desassociar: async (id) => {
      if (confirm("Desfazer esta associação?")) {
        await endpoint("desassociar", { id });
        await carregarAssociacoes();
      }
    },
  });
  produtosPage.addEventListener("input", (e) => {
    if (e.target.matches(".es-busca-produto")) {
      clearTimeout(buscaProdutosTimer);
      consultaProdutos++;
      buscaProdutosTimer = setTimeout(() => {
        paginaProdutos = 1;
        executar(produtosPage, () => renderTabelaProdutos());
      }, 300);
    }
  });
  // Carrega unidades personalizadas somente ao usar esse filtro.
  produtosPage.addEventListener("focusin", (e) => {
    if (!e.target.matches(".es-filtro-unidade")) return;
    const select = e.target;
    executar(produtosPage, async () => {
      const produtos = await endpoint("catalogo");
      if (!select.isConnected) return;
      const atual = select.value;
      select.innerHTML =
        '<option value="">Todas</option>' +
        [...new Set(produtos.map((p) => p.unidade))]
          .sort()
          .map((v) => `<option>${esc(v)}</option>`)
          .join("");
      select.value = atual;
    });
  });
  produtosPage.addEventListener("change", (e) => {
    const el = e.target;
    if (el.matches(".es-filtro-unidade")) {
      clearTimeout(buscaProdutosTimer);
      consultaProdutos++;
      paginaProdutos = 1;
      executar(produtosPage, () => renderTabelaProdutos());
    }
    if (el.matches(".es-marcar-produto")) {
      if (el.checked) estado.selecionados.add(el.dataset.id);
      else estado.selecionados.delete(el.dataset.id);
      const botao = produtosPage.querySelector('[data-es="excluir-produtos"]');
      botao.disabled = !estado.selecionados.size;
      botao.textContent =
        "Excluir selecionados" + (estado.selecionados.size ? ` (${estado.selecionados.size})` : "");
    }
    if (el.matches(".es-importar-arquivo") && el.files.length) {
      const arquivo = el.files[0];
      el.value = "";
      executar(produtosPage, () => exibirImportacao(arquivo));
    }
  });
  produtosPage.addEventListener("submit", (e) => {
    e.preventDefault();
    const form = e.target,
      campos = Object.fromEntries(new FormData(form));
    const botao = form.querySelector("[type=submit]");
    botao.disabled = true;
    executar(produtosPage, async () => {
      try {
        if (form.matches(".es-produto")) {
          centavos(campos.valorUnitario);
          await endpoint("produto_salvar", {
            id: campos.id || null,
            produto: campos,
          });
          await carregarProdutos();
          avisar(produtosPage, "Produto salvo.");
        } else {
          const produtos = estado.importacao.filter((r) => !r.erro).map((r) => r.produto);
          const r = await endpoint("produto_importar", {
            produtos,
            duplicados: campos.duplicados,
          });
          form.closest("dialog").close();
          await carregarProdutos();
          avisar(
            produtosPage,
            `${r.gravados} produto(s) salvo(s) e ${r.ignorados} duplicado(s) ignorado(s).`,
          );
        }
      } catch (e) {
        if (!form.matches(".es-importacao")) throw e;
        let msg = form.querySelector(".es-form-erro");
        if (!msg) {
          msg = document.createElement("p");
          msg.className = "es-form-erro";
          msg.setAttribute("role", "alert");
          botao.before(msg);
        }
        msg.textContent = e.message;
      } finally {
        botao.disabled = false;
      }
    });
  });
  let paginaRegistros = 1;
  let cursoresRegistros = [null];
  async function carregarRegistros(pagina = 1, atualizar = false) {
    const alvo = registrosPage.querySelector("#es-listas-pagina");
    const concluir = startListLoading(alvo, "Carregando orçamentos escolares");
    try {
      const r = await endpoint("orcamentos", {
        cursor: cursoresRegistros[pagina - 1],
        tamanho: 30,
        atualizar,
      });
      if (!alvo.isConnected) return;
      estado.registros = r.registros;
      estado.cursor = r.proximo;
      cursoresRegistros[pagina] = r.proximo;
      cursoresRegistros.length = pagina + 1;
      paginaRegistros = pagina;
      renderRegistros();
    } finally {
      await concluir();
    }
  }
  function renderRegistros() {
    const form = registrosPage.querySelector(".es-filtros-registros");
    const filtros = new FormData(form);
    const busca = normalizar(filtros.get("cliente"));
    const inicio = filtros.get("inicio"),
      fim = filtros.get("fim");
    const registros = estado.registros.filter((o) => {
      const dia = diaLista.format(new Date(o.criadoEm));
      return (
        [o.cliente, o.colegio, o.turma].some((valor) => normalizar(valor).includes(busca)) &&
        (!inicio || dia >= inicio) &&
        (!fim || dia <= fim)
      );
    });
    const alvo = registrosPage.querySelector("#es-listas-pagina");
    alvo.innerHTML =
      htmlOrcamentos(registros, true) +
      (busca || inicio || fim ? nota("Os filtros se aplicam à página atual.") : "");
    montarPaginacao(
      alvo,
      {
        pagina: paginaRegistros,
        anterior: paginaRegistros > 1,
        proxima: Boolean(estado.cursor),
        itens: registros,
      },
      (passo) => carregarRegistros(passo ? paginaRegistros + passo : 1, !passo),
    );
  }
  registrosPage.addEventListener("submit", (evento) => {
    if (!evento.target.matches(".es-filtros-registros")) return;
    evento.preventDefault();
    renderRegistros();
  });
  registrosPage.addEventListener("change", (e) => {
    if (!e.target.matches(".es-importar-lista-json")) return;
    const arquivo = e.target.files[0];
    e.target.value = "";
    if (arquivo) executar(registrosPage, () => importarListaJson(arquivo, true));
  });
  acionar(registrosPage, {
    "importar-lista-json": () => registrosPage.querySelector(".es-importar-lista-json")?.click(),
    "prompt-lista-json": mostrarPromptListaJson,
    "enviar-salvo": enviarSalvo,
    "limpar-filtros": () => {
      registrosPage.querySelector(".es-filtros-registros").reset();
      renderRegistros();
    },
    "nova-lista": () => {
      if (estado.itens.length && !confirm("Iniciar nova lista e descartar alterações sem salvar?"))
        return;
      reset();
      window.navegar("listas-escolares");
    },
    "editar-salvo": async (id) => {
      let o = await endpoint("orcamento", { id });
      if (["Finalizado", "Cancelado"].includes(o.status)) {
        if (!confirm("Reabrir este orçamento para edição?")) return;
        o = await endpoint("status", {
          id,
          versao: o.versao,
          status: "Aguardando revisão",
        });
      }
      estado.arquivos = [];
      carregarOrcamento(o);
      window.navegar("listas-escolares");
    },
    "excluir-salvo": async (id) => {
      if (!confirm("Excluir este orçamento escolar permanentemente?")) return;
      const o = await endpoint("orcamento", { id });
      await endpoint("excluir", { id, versao: o.versao });
      if (estado.orcamento?.id === id) reset();
      await carregarRegistros();
    },
    "pdf-salvo": async (id) => {
      const o = await endpoint("orcamento", { id });
      const pdf = await pdfOrcamento(o.itens, o.avisos, o);
      baixar(blobPdfComLinksNovaAba(pdf), "orcamento-escolar.pdf");
    },
    atualizar: () => carregarRegistros(),
    "abrir-orcamento": async (id) => {
      const orcamento = await endpoint("orcamento", { id });
      estado.arquivos = [];
      carregarOrcamento(orcamento);
      avisar(cliente, "");
      window.navegar("listas-escolares");
    },
  });
  document.addEventListener("navegacao", (e) => {
    if (e.detail.page === "produtos-escolares") {
      renderProdutos();
      executar(produtosPage, carregarProdutos);
    }
    if (e.detail.page === "orcamentos-escolares") {
      corpo(registrosPage).innerHTML = `<form class="es-filtros-registros">
        <div class="filter-bar"><div class="filter-search"><svg class="filter-search-icon" viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M8 4a4 4 0 100 8 4 4 0 000-8zM2 8a6 6 0 1110.89 3.476l4.817 4.817a1 1 0 01-1.414 1.414l-4.816-4.816A6 6 0 012 8z" clip-rule="evenodd"/></svg><input class="filter-input" name="cliente" type="text" autocomplete="off" placeholder="Buscar por cliente, colégio ou turma..." aria-label="Buscar por cliente, colégio ou turma"></div>
        <button class="btn-secondary" type="submit">Buscar</button><button class="btn-ghost" type="button" data-es="limpar-filtros">Limpar</button></div>
        <div class="filter-bar"><label class="filter-periodo"><span class="field-label">Data inicial</span><input type="date" class="filter-input filter-input--date" name="inicio"></label>
        <label class="filter-periodo"><span class="field-label">Data final</span><input type="date" class="filter-input filter-input--date" name="fim"></label>
        <button class="btn-secondary es-filtrar-listas" type="submit">Filtrar</button><button class="btn-ghost" type="button" data-es="limpar-filtros">Limpar</button></div></form>
        <section class="card es-resultados-registros"><div id="es-listas-pagina"></div></section>`;
      cursoresRegistros = [null];
      estado.registros = [];
      estado.cursor = null;
      paginaRegistros = 1;
      executar(registrosPage, () => carregarRegistros());
    }
  });
}
