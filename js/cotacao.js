import { mensagemOrcamento } from "./mensagem-orcamento.js";
// ============================================================
// cotacao.js — Mini Excel + CRUD de Cotações
// ============================================================

import {
  criarCotacao,
  atualizarCotacao,
  listarCotacoes,
  excluirCotacao,
  buscarCotacao,
  formatarMoeda,
  formatarData,
  buscarConfigLembreteCotacao,
  registrarLembreteCotacao,
  listarHistoricoLembretes,
} from "./database.js";
import { badgeStatus, escHtml } from "./index.js";
import { gerarPDF } from "./pdf.js";
import { temCargo } from "./auth.js";
import { startListLoading } from "./loading.js";
import { montarPaginacao } from "./paginacao.js";
import { versaoLeituras } from "./operacoes-banco.js";
import {
  calcularTotaisOrcamento,
  calcularItemOrcamento,
  lerTotaisOrcamento,
} from "./orcamento-totais.js";
import { instalarNavegacaoPlanilha } from "./navegacao-planilha.js";

let _usuario = null;
let _dadosUsuario = null;
let _contadorLinhas = 0;
let _modoSomenteLeitura = false;
let _funcionarioCotacaoAtual = null; // nome de quem realmente criou/editou a cotação carregada
let _tipoPessoaAtual = "pf"; // "pf" (CPF) ou "pj" (CNPJ) — controla a máscara do campo cotCnpj
let _tipoOrcamentoAtual = "original";

const TIPOS_ORCAMENTO = {
  original: {
    titulo: "Orçamento Futura",
    singular: "Orçamento Futura",
    loja: "Papelaria Futura",
  },
  fw3: {
    titulo: "Orçamentos FM3",
    singular: "Orçamento FM3",
    loja: "Papelaria FM3",
  },
  avenida: {
    titulo: "Orçamentos HTL",
    singular: "Orçamento HTL",
    loja: "Papelaria HTL",
  },
};

function normalizarTipoOrcamento(tipo) {
  if (tipo === "fm3") return "fw3";
  if (tipo === "htl") return "avenida";
  return TIPOS_ORCAMENTO[tipo] ? tipo : "original";
}

function ocultarColunaEntrega() {
  return ["original", "fw3"].includes(_tipoOrcamentoAtual);
}

function configurarTipoOrcamento(tipo) {
  _tipoOrcamentoAtual = normalizarTipoOrcamento(tipo);
  const config = TIPOS_ORCAMENTO[_tipoOrcamentoAtual];
  const semEntrega = ocultarColunaEntrega();
  const tabela = document.getElementById("tabelaItens");
  tabela?.classList.toggle("cotacao-sem-entrega", semEntrega);
  const fimTotal = tabela?.querySelector(".total-row-acao");
  if (fimTotal) fimTotal.colSpan = semEntrega ? 1 : 2;
  tabela?.querySelectorAll("#tbodyItens td[colspan]").forEach((td) => {
    td.colSpan = semEntrega ? 9 : 10;
  });
  document.querySelectorAll("[data-titulo-orcamento]").forEach((el) => {
    el.textContent = config.titulo;
  });
  document.querySelectorAll("[data-subtitulo-orcamento]").forEach((el) => {
    const prefixo =
      _tipoOrcamentoAtual === "original"
        ? "Gerencie todos os orçamentos"
        : "Gerencie os orçamentos";
    el.textContent = `${prefixo} da ${config.loja}`;
  });
  document.querySelectorAll("[data-nova-cotacao-texto]").forEach((el) => {
    el.textContent =
      _tipoOrcamentoAtual === "original"
        ? "Novo Orçamento Futura"
        : `Novo ${config.singular}`;
  });
}

// Sugestões de produtos já digitados nas cotações. São gravadas apenas no
// navegador e também consideram as linhas abertas na cotação atual.
const CHAVE_SUGESTOES_ITENS_COTACAO = "cotacao_sugestoes_descricao";
const CHAVE_SUGESTOES_MARCAS_COTACAO = "cotacao_sugestoes_marca";

function carregarSugestoesItensCotacao() {
  try {
    const lista = JSON.parse(
      localStorage.getItem(CHAVE_SUGESTOES_ITENS_COTACAO) || "[]",
    );
    return Array.isArray(lista) ? lista : [];
  } catch {
    return [];
  }
}

function salvarSugestaoItemCotacao(descricao) {
  const valor = String(descricao || "")
    .trim()
    .toUpperCase();
  if (!valor) return;
  const lista = carregarSugestoesItensCotacao();
  if (lista.some((item) => item.toUpperCase() === valor)) return;
  localStorage.setItem(
    CHAVE_SUGESTOES_ITENS_COTACAO,
    JSON.stringify([valor, ...lista].slice(0, 200)),
  );
}

function fecharSugestoesItensCotacao() {
  document
    .querySelectorAll(".cotacao-descricao-sugestoes")
    .forEach((el) => el.remove());
}

function mostrarSugestoesItensCotacao(input) {
  fecharSugestoesItensCotacao();
  const termo = String(input.value || "")
    .trim()
    .toUpperCase();
  if (!termo) return;

  const linhasAbertas = Array.from(
    document.querySelectorAll('#tbodyItens [data-campo="descricao"]'),
  ).map((el) => el.value);
  const unicos = new Map();
  [...linhasAbertas, ...carregarSugestoesItensCotacao()].forEach((item) => {
    const descricao = String(item || "")
      .trim()
      .toUpperCase();
    if (
      descricao &&
      descricao !== termo &&
      descricao.startsWith(termo) &&
      !unicos.has(descricao)
    ) {
      unicos.set(descricao, descricao);
    }
  });
  const sugestoes = Array.from(unicos.values()).slice(0, 8);
  if (!sugestoes.length) return;

  const celula = input.closest("td");
  if (!celula) return;
  const lista = document.createElement("div");
  lista.className = "cotacao-descricao-sugestoes";
  lista.setAttribute("role", "listbox");

  sugestoes.forEach((descricao) => {
    const botao = document.createElement("button");
    botao.type = "button";
    botao.className = "cotacao-descricao-sugestao";
    botao.textContent = descricao;
    botao.setAttribute("role", "option");
    botao.addEventListener("mousedown", (evento) => {
      evento.preventDefault();
      input.value = descricao;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      fecharSugestoesItensCotacao();
      input.focus();
    });
    lista.appendChild(botao);
  });
  celula.appendChild(lista);
}

function carregarSugestoesMarcasCotacao() {
  try {
    const lista = JSON.parse(
      localStorage.getItem(CHAVE_SUGESTOES_MARCAS_COTACAO) || "[]",
    );
    return Array.isArray(lista) ? lista : [];
  } catch {
    return [];
  }
}

function salvarSugestaoMarcaCotacao(marca) {
  const valor = String(marca || "")
    .trim()
    .toUpperCase();
  if (!valor) return;
  const lista = carregarSugestoesMarcasCotacao();
  if (lista.some((item) => item.toUpperCase() === valor)) return;
  localStorage.setItem(
    CHAVE_SUGESTOES_MARCAS_COTACAO,
    JSON.stringify([valor, ...lista].slice(0, 200)),
  );
}

function fecharSugestoesMarcasCotacao() {
  document
    .querySelectorAll(".cotacao-marca-sugestoes")
    .forEach((el) => el.remove());
}

function mostrarSugestoesMarcasCotacao(input) {
  fecharSugestoesMarcasCotacao();
  const termo = String(input.value || "")
    .trim()
    .toUpperCase();
  if (!termo) return;

  const marcasAbertas = Array.from(
    document.querySelectorAll('#tbodyItens [data-campo="marca"]'),
  ).map((el) => el.value);
  const unicos = new Map();
  [...marcasAbertas, ...carregarSugestoesMarcasCotacao()].forEach((item) => {
    const marca = String(item || "")
      .trim()
      .toUpperCase();
    if (
      marca &&
      marca !== termo &&
      marca.startsWith(termo) &&
      !unicos.has(marca)
    )
      unicos.set(marca, marca);
  });
  const sugestoes = Array.from(unicos.values()).slice(0, 8);
  if (!sugestoes.length) return;

  const celula = input.closest("td");
  if (!celula) return;
  const lista = document.createElement("div");
  lista.className = "cotacao-marca-sugestoes";
  lista.setAttribute("role", "listbox");
  sugestoes.forEach((marca) => {
    const botao = document.createElement("button");
    botao.type = "button";
    botao.className = "cotacao-marca-sugestao";
    botao.textContent = marca;
    botao.setAttribute("role", "option");
    botao.addEventListener("mousedown", (evento) => {
      evento.preventDefault();
      input.value = marca;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      fecharSugestoesMarcasCotacao();
      input.focus();
    });
    lista.appendChild(botao);
  });
  celula.appendChild(lista);
}

function filtroDoUsuarioAtual() {
  // Cotações são visíveis para toda a equipe. O Firestore e os botões
  // abaixo preservam edição/exclusão somente para autor ou administrador.
  return null;
}

function podeGerenciarCotacao(cotacao) {
  return (
    temCargo(_dadosUsuario, "admin") ||
    (!!_usuario?.uid && cotacao?.criadoPor === _usuario.uid)
  );
}

// Aplica a máscara de CPF ou CNPJ de acordo com o tipo informado.
function aplicarMascaraDocumento(valorBruto, tipo) {
  if (tipo === "pj") {
    let v = valorBruto.replace(/\D/g, "").substring(0, 14);
    if (v.length > 12)
      v = v.replace(
        /^(\d{2})(\d{3})(\d{3})(\d{4})(\d{0,2})$/,
        "$1.$2.$3/$4-$5",
      );
    else if (v.length > 8)
      v = v.replace(/^(\d{2})(\d{3})(\d{3})(\d{0,4})$/, "$1.$2.$3/$4");
    else if (v.length > 5)
      v = v.replace(/^(\d{2})(\d{3})(\d{0,3})$/, "$1.$2.$3");
    else if (v.length > 2) v = v.replace(/^(\d{2})(\d{0,3})$/, "$1.$2");
    return v;
  }
  let v = valorBruto.replace(/\D/g, "").substring(0, 11);
  if (v.length > 9)
    v = v.replace(/^(\d{3})(\d{3})(\d{3})(\d{0,2})$/, "$1.$2.$3-$4");
  else if (v.length > 6) v = v.replace(/^(\d{3})(\d{3})(\d{0,3})$/, "$1.$2.$3");
  else if (v.length > 3) v = v.replace(/^(\d{3})(\d{0,3})$/, "$1.$2");
  return v;
}

// Alterna o tipo de pessoa selecionado, atualizando botões, label,
// placeholder do campo e reformatando o valor já digitado.
function definirTipoPessoa(tipo) {
  _tipoPessoaAtual = tipo;

  const btnPf = document.getElementById("btnTipoPessoaFisica");
  const btnPj = document.getElementById("btnTipoPessoaJuridica");
  btnPf?.classList.toggle("is-active", tipo === "pf");
  btnPj?.classList.toggle("is-active", tipo === "pj");

  const label = document.getElementById("labelCotCnpj");
  const input = document.getElementById("cotCnpj");
  if (label) label.textContent = tipo === "pj" ? "CNPJ" : "CPF";
  if (input) {
    input.placeholder = tipo === "pj" ? "00.000.000/0001-00" : "000.000.000-00";
    input.value = aplicarMascaraDocumento(input.value, tipo);
  }
}

// Detecta pf/pj a partir da quantidade de dígitos de um documento já
// salvo (11 = CPF, 14 = CNPJ) — usado ao abrir uma cotação existente.
function detectarTipoPessoaPorDocumento(documento) {
  const digitos = (documento || "").replace(/\D/g, "");
  return digitos.length > 11 ? "pj" : "pf";
}

// Paginação da lista de cotações
const COTACOES_POR_PAGINA = 30;
let consultaCotacoesAtual = null;

export function iniciarCotacao(usuario, dadosUsuario) {
  _usuario = usuario;
  _dadosUsuario = dadosUsuario;

  instalarNavegacaoPlanilha(document.getElementById("tbodyItens"), {
    aoDescerUltima: () => {
      if (_modoSomenteLeitura) return null;
      const linha = adicionarLinha();
      renumerarLinhas();
      return linha;
    },
    antesFocar: (linha) => window.mostrarRegistroPaginado?.(linha),
  });

  carregarConfigLembrete();

  // Navegação
  document.addEventListener("navegacao", (e) => {
    if (e.detail.page === "cotacoes" || e.detail.page === "nova-cotacao") {
      configurarTipoOrcamento(e.detail.tipoOrcamento ?? _tipoOrcamentoAtual);
    }
    if (e.detail.page === "cotacoes") carregarListaCotacoes();
    if (e.detail.page === "nova-cotacao") prepararNovaCotacao();
  });

  // Toggle Pessoa Física / Pessoa Jurídica
  document
    .getElementById("btnTipoPessoaFisica")
    ?.addEventListener("click", () => definirTipoPessoa("pf"));
  document
    .getElementById("btnTipoPessoaJuridica")
    ?.addEventListener("click", () => definirTipoPessoa("pj"));

  // Máscara CPF / CNPJ, conforme o tipo selecionado
  document.getElementById("cotCnpj")?.addEventListener("input", (e) => {
    e.target.value = aplicarMascaraDocumento(e.target.value, _tipoPessoaAtual);
  });

  // Máscara + validação de Telefone/WhatsApp
  document.getElementById("cotTelefone")?.addEventListener("input", (e) => {
    let v = e.target.value.replace(/\D/g, "").substring(0, 11);
    if (v.length > 10) v = v.replace(/^(\d{2})(\d{5})(\d{0,4})$/, "($1) $2-$3");
    else if (v.length > 6)
      v = v.replace(/^(\d{2})(\d{4})(\d{0,4})$/, "($1) $2-$3");
    else if (v.length > 2) v = v.replace(/^(\d{2})(\d{0,5})$/, "($1) $2");
    else if (v.length > 0) v = v.replace(/^(\d{0,2})$/, "($1");
    e.target.value = v;
    esconderErroTelefone();
  });
  document.getElementById("cotTelefone")?.addEventListener("blur", (e) => {
    validarECorrigirTelefone(e.target.value);
  });

  document
    .getElementById("cotDescontoTipo")
    ?.addEventListener("change", atualizarTotalGeral);
  document
    .getElementById("cotDescontoValor")
    ?.addEventListener("input", atualizarTotalGeral);

  // Botões do formulário
  document
    .getElementById("btnAdicionarLinha")
    ?.addEventListener("click", () => {
      adicionarLinha();
      renumerarLinhas();
    });
  document
    .getElementById("btnImportarJsonItens")
    ?.addEventListener("click", () => {
      document.getElementById("inputImportarJsonItens")?.click();
    });
  document
    .getElementById("inputImportarJsonItens")
    ?.addEventListener("change", importarItensJson);

  document
    .getElementById("btnAjudaFormatoJson")
    ?.addEventListener("click", () => {
      const box = document.getElementById("boxAjudaFormatoJson");
      if (box) box.hidden = !box.hidden;
    });
  document
    .getElementById("btnFecharAjudaFormatoJson")
    ?.addEventListener("click", () => {
      const box = document.getElementById("boxAjudaFormatoJson");
      if (box) box.hidden = true;
    });
  document
    .getElementById("btnCopiarAjudaFormatoJson")
    ?.addEventListener("click", async () => {
      const texto =
        document.getElementById("textoAjudaFormatoJson")?.value || "";
      const btn = document.getElementById("btnCopiarAjudaFormatoJson");
      try {
        await navigator.clipboard.writeText(texto);
      } catch {
        const area = document.getElementById("textoAjudaFormatoJson");
        area.select();
        document.execCommand("copy");
      }
      if (btn) {
        const original = btn.textContent;
        btn.textContent = "Copiado!";
        setTimeout(() => {
          btn.textContent = original;
        }, 1500);
      }
    });

  // Adicionar várias linhas de uma vez (quantidade exata ou 1 por mês)
  document
    .getElementById("btnAbrirAdicionarLote")
    ?.addEventListener("click", () => {
      const box = document.getElementById("boxAdicionarLote");
      if (box) box.hidden = !box.hidden;
    });
  document
    .getElementById("btnFecharAdicionarLote")
    ?.addEventListener("click", () => {
      const box = document.getElementById("boxAdicionarLote");
      if (box) box.hidden = true;
    });
  document
    .getElementById("btnAdicionarQtdLote")
    ?.addEventListener("click", () => {
      const input = document.getElementById("inputQtdLinhasLote");
      const qtd = parseInt(input?.value, 10);
      if (!qtd || qtd < 1) {
        alert("Informe uma quantidade válida de linhas (número maior que 0).");
        return;
      }
      const limite = Math.min(qtd, 200);
      for (let i = 0; i < limite; i++) adicionarLinha();
      renumerarLinhas();
      if (input) input.value = "";
      atualizarTotalGeral();
    });

  document
    .getElementById("btnSalvarCotacao")
    ?.addEventListener("click", salvarCotacao);
  document
    .getElementById("btnSalvarCotacaoMobile")
    ?.addEventListener("click", salvarCotacao);
  document
    .getElementById("btnGerarPDF")
    ?.addEventListener("click", () => gerarPDFDaTela());
  document
    .getElementById("btnBuscarCotacoes")
    ?.addEventListener("click", () => {
      const termo = document.getElementById("filtroBusca").value.trim();
      const dataInicio =
        document.getElementById("cotFiltroDataInicio").value || null;
      const dataFim = document.getElementById("cotFiltroDataFim").value || null;
      carregarListaCotacoes(termo, dataInicio, dataFim);
    });
  document.getElementById("btnLimparBusca")?.addEventListener("click", () => {
    document.getElementById("filtroBusca").value = "";
    carregarListaCotacoes();
  });
  document.getElementById("filtroBusca")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") carregarListaCotacoes(e.target.value.trim());
  });

  // Busca por intervalo de datas
  document
    .getElementById("btnAplicarFiltroDataCotacoes")
    ?.addEventListener("click", () => {
      const termo = document.getElementById("filtroBusca").value.trim();
      const dataInicio =
        document.getElementById("cotFiltroDataInicio").value || null;
      const dataFim = document.getElementById("cotFiltroDataFim").value || null;
      carregarListaCotacoes(termo, dataInicio, dataFim);
    });
  document
    .getElementById("btnLimparFiltroDataCotacoes")
    ?.addEventListener("click", () => {
      document.getElementById("cotFiltroDataInicio").value = "";
      document.getElementById("cotFiltroDataFim").value = "";
      carregarListaCotacoes(
        document.getElementById("filtroBusca").value.trim(),
      );
    });

  // ── Event delegation na tabela de cotações ─────────────────
  // NÃO usa onclick inline — funciona de forma confiável em mobile.
  document.getElementById("tbodyCotacoes")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const { action, id, cliente } = btn.dataset;
    if (action === "abrir") abrirCotacaoSomenteLeitura(id);
    if (action === "editar") editarCotacaoById(id);
    if (action === "pdf") gerarPDFById(id);
    if (action === "excluir") excluirCotacaoById(id, cliente);
    if (action === "lembrete") abrirLembreteCotacao(id);
    if (action === "enviar-cliente") {
      btn.disabled = true;
      abrirEnvioCotacaoById(id).finally(() => {
        btn.disabled = false;
      });
    }
  });

  // Expor globais para o index.js usar via window.*
  window.abrirCotacaoSomenteLeitura = abrirCotacaoSomenteLeitura;
  window.editarCotacaoById = editarCotacaoById;
  window.excluirCotacaoById = excluirCotacaoById;
  window.gerarPDFById = gerarPDFById;

  definirValidadePadrao();
  preencherDescontoCotacao();
}

// ================================================================
// LISTA DE COTAÇÕES
// ================================================================
async function carregarListaCotacoes(
  termoBusca = "",
  dataInicio = null,
  dataFim = null,
) {
  const consulta = {
    filtros: {
      uidUsuario: filtroDoUsuarioAtual(),
      cliente: termoBusca || null,
      dataInicio,
      dataFim,
      limitQtd: COTACOES_POR_PAGINA,
      tipoOrcamento: _tipoOrcamentoAtual,
    },
    paginas: [],
    indice: 0,
    carregando: false,
    versao: versaoLeituras("cotacoes"),
    validade: Date.now() + 120000,
  };
  consultaCotacoesAtual = consulta;
  await carregarPaginaCotacoes(consulta, 0);
}

async function carregarPaginaCotacoes(consulta, indice) {
  if (consultaCotacoesAtual !== consulta || consulta.carregando || indice < 0)
    return;
  if (
    consulta.validade <= Date.now() ||
    consulta.versao !== versaoLeituras("cotacoes")
  ) {
    return carregarListaCotacoes(
      consulta.filtros.cliente,
      consulta.filtros.dataInicio,
      consulta.filtros.dataFim,
    );
  }
  if (consulta.paginas[indice]) {
    consulta.indice = indice;
    mostrarPaginaCotacoes(consulta);
    return;
  }

  const anterior = consulta.paginas[indice - 1];
  if (indice > 0 && (!anterior?.temMais || !anterior.proximoCursor)) return;
  const tbody = document.getElementById("tbodyCotacoes");
  const concluirLoading = startListLoading(
    tbody.closest(".table-wrap"),
    "Carregando orçamentos",
  );
  consulta.carregando = true;
  try {
    const resultado = await listarCotacoes({
      ...consulta.filtros,
      cursor: anterior?.proximoCursor ?? null,
    });
    if (consultaCotacoesAtual !== consulta) return;
    if (!resultado.sucesso) throw new Error(resultado.erro);

    // Com filtros locais, o último lote pode ter sido completo mesmo quando
    // não restam resultados. Mantém a página anterior se a busca se esgotou.
    if (indice > 0 && !resultado.temMais && !resultado.cotacoes.length) {
      anterior.temMais = false;
    } else {
      consulta.paginas[indice] = resultado;
      consulta.indice = indice;
    }
    mostrarPaginaCotacoes(consulta);
  } catch (erro) {
    if (consultaCotacoesAtual !== consulta) return;
    console.error(erro);
    mostrarPaginaCotacoes(consulta, indice === 0);
    if (indice > 0) {
      window.mostrarToast?.(
        "Não foi possível carregar a próxima página. Tente novamente.",
        "error",
      );
    }
  } finally {
    await concluirLoading();
    consulta.carregando = false;
  }
}

function mostrarPaginaCotacoes(consulta, falhou = false) {
  const tbody = document.getElementById("tbodyCotacoes");
  const { cotacoes = [], temMais = false } =
    consulta.paginas[consulta.indice] ?? {};
  let mensagem = temMais
    ? "Nenhum orçamento encontrado neste trecho."
    : "Nenhum orçamento encontrado.";
  if (falhou)
    mensagem =
      "Não foi possível carregar os orçamentos. Clique em Atualizar para tentar novamente.";
  tbody.innerHTML = cotacoes.length
    ? cotacoes.map(linhaCotacaoHtml).join("")
    : `<tr><td colspan="5" class="empty-cell"${falhou ? ' role="alert"' : ""}>${mensagem}</td></tr>`;

  montarPaginacao(
    tbody,
    {
      itens: cotacoes,
      pagina: consulta.indice + 1,
      anterior: consulta.indice > 0,
      proxima: temMais,
    },
    async (delta) => {
      if (consultaCotacoesAtual !== consulta || consulta.carregando) return;
      if (!delta) {
        const { cliente, dataInicio, dataFim } = consulta.filtros;
        await carregarListaCotacoes(cliente ?? "", dataInicio, dataFim);
        return;
      }
      await carregarPaginaCotacoes(consulta, consulta.indice + delta);
    },
  );
}

function linhaCotacaoHtml(c) {
  const diasParado = precisaLembrete(c);
  const ultimoEnvioDias = diasDesde(c.ultimoLembreteEm);
  const podeGerenciar = podeGerenciarCotacao(c);
  return `
    <tr>
      <td class="td-cliente-row" title="${escHtml(c.cliente || "—")}">
        <strong>${escHtml(c.cliente || "—")}</strong>
      </td>
      <td class="td-data-col">${formatarData(c.dataCriacao)}</td>
      <td class="col-right td-valor-col"><strong class="valor-protegido">${formatarMoeda(c.valorTotal)}</strong></td>
      <td class="td-status-actions-row">
        ${badgeStatus(c.status)}
        ${
          !diasParado && ultimoEnvioDias !== null
            ? `
          <span class="lembrete-enviado-tag" title="${escHtml(c.ultimoLembreteTipo || "Mensagem enviada")}">
            ${escHtml(c.ultimoLembreteTipo || "Lembrete enviado")} ${ultimoEnvioDias === 0 ? "hoje" : `há ${ultimoEnvioDias} dia${ultimoEnvioDias > 1 ? "s" : ""}`}
          </span>`
            : ""
        }
      </td>
      <td class="td-actions-col col-center">
        <div class="td-actions-wrap td-actions-wrap--cotacoes">
          <button class="btn-action btn-action--view"
            data-action="abrir" data-id="${escHtml(c.id)}">
            <svg viewBox="0 0 20 20" fill="currentColor"><path d="M10 12a2 2 0 100-4 2 2 0 000 4z"/><path fill-rule="evenodd" d="M.458 10C1.732 5.943 5.522 3 10 3s8.268 2.943 9.542 7c-1.274 4.057-5.064 7-9.542 7S1.732 14.057.458 10zM14 10a4 4 0 11-8 0 4 4 0 018 0z" clip-rule="evenodd"/></svg>
            Abrir
          </button>
          ${
            podeGerenciar
              ? `
            <div class="cotacao-acoes-extras">
              <button type="button" class="btn-action btn-action--send" data-action="enviar-cliente"
                data-id="${escHtml(c.id)}" aria-label="Enviar ao cliente" title="Enviar orçamento e PDF ao cliente">
                <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M2 5a2 2 0 012-2h12a2 2 0 012 2v.5l-8 5-8-5V5zm0 2.85V15a2 2 0 002 2h12a2 2 0 002-2V7.85l-7.47 4.67a1 1 0 01-1.06 0L2 7.85z"/></svg>
              </button>
              ${
                diasParado
                  ? `
                <button type="button" class="btn-action btn-action--lembrete" data-action="lembrete"
                  data-id="${escHtml(c.id)}" aria-label="Lembrete" title="Enviar lembrete. Orçamento parado há ${diasParado} dias.">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0"/></svg>
                </button>`
                  : ""
              }
            </div>`
              : ""
          }
          <button class="btn-action btn-action--pdf"
            data-action="pdf" data-id="${escHtml(c.id)}">
            <svg viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M6 2a2 2 0 00-2 2v12a2 2 0 002 2h8a2 2 0 002-2V7.414A2 2 0 0015.414 6L12 2.586A2 2 0 0010.586 2H6zm5 6a1 1 0 10-2 0v3.586l-1.293-1.293a1 1 0 10-1.414 1.414l3 3a1 1 0 001.414 0l3-3a1 1 0 00-1.414-1.414L11 11.586V8z" clip-rule="evenodd"/></svg>
            PDF
          </button>
          ${
            podeGerenciar
              ? `<button class="btn-action btn-action--edit"
            data-action="editar" data-id="${escHtml(c.id)}">
            <svg viewBox="0 0 20 20" fill="currentColor"><path d="M13.586 3.586a2 2 0 112.828 2.828l-.793.793-2.828-2.828.793-.793zM11.379 5.793L3 14.172V17h2.828l8.38-8.379-2.83-2.828z"/></svg>
            Editar
          </button>`
              : ""
          }
          ${
            podeGerenciar
              ? `<button class="btn-action btn-action--delete"
            data-action="excluir" data-id="${escHtml(c.id)}" data-cliente="${escHtml(c.cliente || "")}">
            <svg viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z" clip-rule="evenodd"/></svg>
            Excluir
          </button>`
              : ""
          }
        </div>
      </td>
    </tr>
  `;
}

// ================================================================
// LEMBRETE DE FOLLOW-UP (dias sem fechar, prazo configurável)
// ================================================================
let _diasParaLembrete = 4; // valor padrão até carregar a config real

async function carregarConfigLembrete() {
  const resultado = await buscarConfigLembreteCotacao();
  _diasParaLembrete = resultado.sucesso ? resultado.dias : 4;
}

// Quantidade de dias completos desde uma data/Timestamp, ou null se vazio
function diasDesde(timestamp) {
  if (!timestamp) return null;
  const data = timestamp?.toDate ? timestamp.toDate() : new Date(timestamp);
  return Math.floor((Date.now() - data.getTime()) / 86400000);
}

// Retorna a quantidade de dias parada se a cotação precisar de lembrete
// (ainda "ativa", e sem retorno há _diasParaLembrete dias ou mais, contando
// a partir do último lembrete enviado — se nunca enviou, conta da criação).
function precisaLembrete(c) {
  if (c.status !== "ativa" || !c.dataCriacao) return 0;
  const referencia = c.proximoLembreteEm || c.ultimoLembreteEm || c.dataCriacao;
  const diffDias = diasDesde(referencia);
  // Cotações novas usam a data já agendada. As antigas continuam compatíveis
  // com a regra anterior até receberem o primeiro contato.
  const limite = c.proximoLembreteEm ? 0 : _diasParaLembrete;
  return diffDias !== null && diffDias >= limite ? diffDias : 0;
}

// Monta a mensagem de lembrete com saudação de acordo com o horário atual
function gerarMensagemLembrete(etapa) {
  const hora = new Date().getHours();
  let saudacao;
  if (hora >= 5 && hora < 12) saudacao = "Bom dia";
  else if (hora >= 12 && hora < 18) saudacao = "Boa tarde";
  else saudacao = "Boa noite";

  const nomeAtendente = nomeFuncionarioLogado();

  const mensagens = {
    1: `Oi, tudo bem? ${saudacao}! Me chamo ${nomeAtendente}, sou o responsável pelo setor de orçamentos aqui da Papelaria Futura do Centro, e queria saber se restou alguma dúvida sobre o orçamento que te enviamos. Ficamos à disposição para fechar quando for melhor pra você.`,
    2: `Oi, tudo bem? ${saudacao}! Aqui é ${nomeAtendente}, da Papelaria Futura do Centro. Estou retomando nosso orçamento para saber se você precisa ajustar quantidades, produtos ou condições. Posso ajudar?`,
    3: `Oi, tudo bem? ${saudacao}! Aqui é ${nomeAtendente}, da Papelaria Futura do Centro. Este é nosso último retorno sobre o orçamento. Se precisar retomar ou atualizar qualquer item, estaremos à disposição.`,
  };
  return mensagens[etapa] || mensagens[1];
}

function proximaEtapaLembrete(c) {
  return Math.min(3, Math.max(1, (Number(c.etapaLembrete) || 0) + 1));
}

function formatarDataHoraLembrete(data) {
  const d = data?.toDate ? data.toDate() : new Date(data);
  if (Number.isNaN(d.getTime())) return "Data não disponível";
  return d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

// Normaliza um número de telefone para o formato usado pelo link do WhatsApp
function _telefoneParaWhatsapp(telefone) {
  const digitos = String(telefone || "").replace(/\D/g, "");
  if (!digitos) return null;
  return digitos.startsWith("55") ? digitos : `55${digitos}`;
}

async function abrirLembreteCotacao(id) {
  const resultado = await buscarCotacao(id);
  if (!resultado.sucesso) {
    window.mostrarToast?.("Cotação não encontrada.", "error");
    return;
  }
  const c = { id, ...resultado.dados };
  const etapa = proximaEtapaLembrete(c);
  const mensagem = gerarMensagemLembrete(etapa);
  const numeroWhats = _telefoneParaWhatsapp(c.telefone);
  const historicoResultado = await listarHistoricoLembretes(id);
  const historico = historicoResultado.lembretes || [];
  const historicoHtml = historico.length
    ? `<div style="margin-top:18px;border-top:1px solid var(--gray-200);padding-top:12px"><strong style="font-size:13px">Histórico de contatos</strong>${historico.map((h) => `<div style="font-size:12px;color:var(--gray-600);padding:8px 0;border-bottom:1px solid var(--gray-100)"><strong>${escHtml(`Etapa ${h.etapa || "—"} · ${h.tipo || "Contato"}`)}</strong><br>${escHtml(h.atendente || "—")} · ${escHtml(formatarDataHoraLembrete(h.enviadoEm))}<br>${escHtml(h.resultado || "enviado")}</div>`).join("")}</div>`
    : `<p style="font-size:12px;color:var(--gray-500);margin-top:14px">Nenhum contato registrado ainda.</p>`;

  const iconeLembrete = (nome) => {
    const paths = {
      relogio: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
      calendario:
        '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M8 3v4m8-4v4M4 11h16"/>',
      documento: '<path d="M14 3H5v18h14V8zM14 3v5h5M8 12h8m-8 4h5"/>',
      imagem:
        '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="1"/><path d="m3 17 5-5 4 4 4-6 5 7"/>',
      copiar:
        '<rect x="8" y="5" width="12" height="16" rx="2"/><path d="M16 5V3H4v15h4"/>',
      baixar: '<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>',
      chat: '<path d="M21 11a9 9 0 0 1-13 8L3 21l2-5A9 9 0 1 1 21 11Z"/><path d="M8 11h.01M12 11h.01M16 11h.01"/>',
      resultado: '<path d="M4 21V11h4v10m2 0V3h4v18m2 0V7h4v14"/>',
      fechar: '<path d="m6 6 12 12M18 6 6 18"/>',
    };
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[nome] || paths.chat}</svg>`;
  };
  const body = `
    <div class="lembrete-layout">
      <section class="lembrete-formulario" aria-label="Mensagem e contato">
        <div class="lembrete-etapa">
          ${iconeLembrete("relogio")}
          <div><strong>Follow-up ${etapa} de 3</strong><p>${etapa === 3 ? "Último contato: ao confirmar, o orçamento será marcado como Sem retorno." : "A próxima etapa será disponibilizada em 3 dias."}</p></div>
          ${iconeLembrete("calendario")}
        </div>
        <div class="lembrete-label-row">
          <label for="textoLembreteCotacao">${iconeLembrete("documento")}Mensagem sugerida</label>
          <button type="button" class="btn-secondary" id="btnModeloLembrete">${iconeLembrete("documento")}Usar modelo padrão</button>
        </div>
        <textarea class="field-input--plain field-textarea lembrete-mensagem" id="textoLembreteCotacao" rows="7">${escHtml(mensagem)}</textarea>
        <div class="lembrete-contador" id="contadorLembrete" aria-live="polite"></div>
        ${!numeroWhats ? '<p class="lembrete-alerta">Este orçamento não tem telefone cadastrado. Adicione o número para abrir o WhatsApp do cliente.</p>' : ""}
        <label class="lembrete-label" for="tipoLembreteCotacao">${iconeLembrete("chat")}Tipo de contato</label>
        <select class="field-input--plain lembrete-select" id="tipoLembreteCotacao">
          <option value="WhatsApp">WhatsApp</option>
          <option value="Telefone">Telefone</option>
          <option value="E-mail">E-mail</option>
          <option value="Presencial">Presencial</option>
        </select>
        <label class="lembrete-label" for="resultadoLembreteCotacao">${iconeLembrete("resultado")}Resultado do contato</label>
        <select class="field-input--plain lembrete-select" id="resultadoLembreteCotacao" required>
          <option value="">Selecione um resultado</option>
          <option value="enviado">Mensagem enviada</option>
          <option value="conversei">Conversei com o cliente</option>
          <option value="confirmou">Cliente confirmou</option>
          <option value="sem_retorno">Sem retorno</option>
        </select>
        ${historicoHtml}
      </section>
      <aside class="lembrete-imagem-painel">
        <h4>${iconeLembrete("imagem")}Imagem que será enviada</h4>
        <img src="./img/lembrete-equipe-orcamentos-v3.png" alt="Equipe de orçamentos da Papelaria Futura do Centro" class="lembrete-imagem" />
        <p id="statusImagemLembrete" role="status" class="lembrete-instrucao">Preparando imagem...</p>
      </aside>
    </div>`;
  const footer = `
    <button class="btn-ghost" id="btnFecharLembrete">${iconeLembrete("fechar")}Fechar</button>
    <button class="btn-secondary" id="btnCopiarLembrete">${iconeLembrete("copiar")}Copiar mensagem</button>
    <button class="btn-secondary" id="btnBaixarImagemLembrete" disabled>${iconeLembrete("baixar")}Baixar imagem</button>
    <button class="btn-secondary lembrete-whatsapp" id="btnWhatsappTexto" ${!numeroWhats ? "disabled" : ""}>${iconeLembrete("chat")}WhatsApp</button>
    <button class="btn-primary" id="btnEnviarWhatsapp" disabled>${iconeLembrete("chat")}WhatsApp + imagem</button>
    <button class="btn-primary" id="btnConfirmarTipoLembrete">Confirmar</button>`;
  window.abrirModal(`Lembrete — ${c.cliente || "Cliente"}`, body, footer);
  const campoMensagem = document.getElementById("textoLembreteCotacao");
  const atualizarContador = () => {
    document.getElementById("contadorLembrete").textContent =
      `${campoMensagem.value.length} caracteres`;
  };
  campoMensagem.addEventListener("input", atualizarContador);
  atualizarContador();
  document.getElementById("btnModeloLembrete").onclick = () => {
    campoMensagem.value = mensagem;
    atualizarContador();
    campoMensagem.focus();
  };
  document.getElementById("btnWhatsappTexto").onclick = () => {
    if (!numeroWhats) return;
    window.open(
      `https://wa.me/${numeroWhats}?text=${encodeURIComponent(campoMensagem.value)}`,
      "_blank",
      "noopener,noreferrer",
    );
  };
  document.getElementById("btnFecharLembrete").onclick = () =>
    window.fecharModal();

  document.getElementById("btnCopiarLembrete").onclick = () => {
    const texto = document.getElementById("textoLembreteCotacao").value;
    const tipo = document.getElementById("tipoLembreteCotacao")?.value;
    navigator.clipboard
      .writeText(texto)
      .then(() => {
        window.mostrarToast?.("Mensagem copiada!", "success");
      })
      .catch(() => {
        window.mostrarToast?.(
          "Não foi possível copiar. Selecione o texto manualmente.",
          "error",
        );
      });
  };

  const statusImagem = document.getElementById("statusImagemLembrete");
  const btnImagem = document.getElementById("btnBaixarImagemLembrete");
  const btnWhats = document.getElementById("btnEnviarWhatsapp");
  let imagemLembrete = null;
  const baixarImagem = () => {
    const url = URL.createObjectURL(imagemLembrete);
    const link = document.createElement("a");
    link.href = url;
    link.download = imagemLembrete.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  const prepararImagem = async () => {
    btnImagem.disabled = true;
    statusImagem.textContent = "Preparando imagem...";
    try {
      const resposta = await fetch("./img/lembrete-equipe-orcamentos-v3.png");
      if (!resposta.ok) throw new Error("Imagem indisponível");
      const blob = await resposta.blob();
      if (!blob.type.startsWith("image/") || !blob.size)
        throw new Error("Imagem inválida");
      imagemLembrete = new File([blob], "Papelaria-Futura-Orcamentos.png", {
        type: "image/png",
      });
      if (!statusImagem.isConnected) return;
      const podeCompartilhar =
        typeof navigator.share === "function" &&
        !!navigator.canShare?.({ files: [imagemLembrete] });
      statusImagem.textContent = podeCompartilhar
        ? "Clique em WhatsApp + imagem e escolha WhatsApp na tela de compartilhamento. Confira o cliente, a foto e a legenda antes de enviar. Se o WhatsApp separar o texto, copie a mensagem e cole na legenda da foto."
        : "Este navegador não anexa imagens ao WhatsApp. Clique em Preparar imagem e legenda: a imagem será baixada e a mensagem copiada. Na conversa, clique em + > Fotos e vídeos, escolha a imagem baixada e cole a mensagem no campo de legenda. Só então envie.";
      if (btnWhats)
        btnWhats.innerHTML = `${iconeLembrete("chat")}${podeCompartilhar ? "WhatsApp + imagem" : "Preparar imagem e legenda"}`;
      btnImagem.innerHTML = `${iconeLembrete("baixar")}Baixar imagem`;
      btnImagem.onclick = baixarImagem;
      if (btnWhats) btnWhats.disabled = !numeroWhats;
    } catch (erro) {
      if (!statusImagem.isConnected) return;
      statusImagem.textContent =
        "Não foi possível carregar a imagem. Clique em Tentar novamente.";
      btnImagem.textContent = "Tentar novamente";
      btnImagem.onclick = prepararImagem;
    } finally {
      if (btnImagem.isConnected) btnImagem.disabled = false;
    }
  };
  prepararImagem();
  btnWhats?.addEventListener("click", async () => {
    if (!imagemLembrete || btnWhats.disabled) return;
    const campoTexto = document.getElementById("textoLembreteCotacao");
    const texto = campoTexto.value;
    btnWhats.disabled = true;
    const dadosCompartilhamento = { files: [imagemLembrete], text: texto };
    const podeCompartilhar =
      typeof navigator.share === "function" &&
      !!navigator.canShare?.({ files: [imagemLembrete] });
    if (podeCompartilhar) {
      try {
        // Chamada direta no clique: preserva a autorização do navegador para compartilhar.
        await navigator.share(dadosCompartilhamento);
        if (statusImagem.isConnected)
          statusImagem.textContent =
            "Compartilhamento concluído no aplicativo escolhido. Confira no WhatsApp se a imagem e a legenda foram enviadas antes de confirmar o contato aqui.";
      } catch (erro) {
        if (erro.name !== "AbortError") {
          if (statusImagem.isConnected)
            statusImagem.textContent =
              "O aplicativo não aceitou o compartilhamento. Use Baixar imagem e Copiar mensagem, anexe a foto no WhatsApp e cole o texto na legenda.";
          window.mostrarToast?.(
            "Não foi possível compartilhar a imagem. Use o envio manual indicado na janela.",
            "warning",
            9000,
          );
        }
      } finally {
        if (btnWhats.isConnected) btnWhats.disabled = false;
      }
      return;
    }
    let copia;
    try {
      copia = navigator.clipboard?.writeText(texto);
    } catch {
      /* cópia manual abaixo */
    }
    baixarImagem();
    window.open(
      `https://wa.me/${numeroWhats}`,
      "_blank",
      "noopener,noreferrer",
    );
    try {
      if (!copia) throw new Error("Cópia indisponível");
      await copia;
      if (statusImagem.isConnected)
        statusImagem.textContent =
          "Imagem baixada e texto copiado. Ainda não foi enviado nada. No WhatsApp: 1. Clique em + > Fotos e vídeos. 2. Escolha Papelaria-Futura-Orcamentos.png em Downloads. 3. Cole a mensagem na legenda da foto. 4. Confira o cliente e envie.";
      window.mostrarToast?.(
        "Preparado para envio manual: anexe a foto baixada e cole a legenda no WhatsApp.",
        "warning",
        12000,
      );
    } catch {
      if (campoTexto.isConnected) {
        campoTexto.focus();
        campoTexto.select();
      }
      if (statusImagem.isConnected)
        statusImagem.textContent =
          "A imagem foi baixada, mas o texto não foi copiado. Copie a mensagem manualmente, anexe a foto no WhatsApp e cole o texto na legenda antes de enviar.";
      window.mostrarToast?.(
        "Copie o texto manualmente e cole na legenda da foto.",
        "warning",
        10000,
      );
    } finally {
      if (btnWhats.isConnected) btnWhats.disabled = false;
    }
  });
  document.getElementById("btnConfirmarTipoLembrete").onclick = async () => {
    const tipo = document.getElementById("tipoLembreteCotacao")?.value;
    const resultadoContato = document.getElementById(
      "resultadoLembreteCotacao",
    )?.value;
    const texto = document.getElementById("textoLembreteCotacao")?.value || "";
    if (!resultadoContato) {
      document.getElementById("resultadoLembreteCotacao").reportValidity();
      return;
    }
    const salvo = await registrarLembreteCotacao(id, {
      etapa,
      tipo,
      mensagem: texto,
      resultado: resultadoContato,
      atendente: nomeFuncionarioLogado(),
    });
    if (!salvo.sucesso) {
      window.mostrarToast?.("Não foi possível registrar o contato.", "error");
      return;
    }
    window.mostrarToast?.(
      etapa === 3
        ? "Último contato registrado. Cotação marcada como Sem retorno."
        : "Contato registrado!",
      "success",
    );
    window.fecharModal();
    carregarListaCotacoes(
      document.getElementById("filtroBusca")?.value.trim() || "",
    );
  };
}

// ================================================================
// FORMULÁRIO DE COTAÇÃO
// ================================================================
function prepararNovaCotacao() {
  restaurarModoEdicao();
  _funcionarioCotacaoAtual = null;
  document.getElementById("cotacaoEditandoId").value = "";
  const titulo =
    _tipoOrcamentoAtual === "original"
      ? "Nova Cotação"
      : `Novo ${TIPOS_ORCAMENTO[_tipoOrcamentoAtual].singular}`;
  document.getElementById("titleFormCotacao").textContent = titulo;
  const tituloMobile = document.getElementById("titleFormCotacaoMobile");
  if (tituloMobile) tituloMobile.textContent = titulo;

  ["cotCliente", "cotCnpj", "cotEmail", "cotObs"].forEach((id) => {
    document.getElementById(id).value = "";
  });
  definirTipoPessoa("pf");
  document.getElementById("cotStatus").value = "ativa";
  definirValidadePadrao();
  preencherDescontoCotacao();

  document.getElementById("tbodyItens").innerHTML = "";
  _contadorLinhas = 0;
  adicionarLinha();
  adicionarLinha();
  adicionarLinha();

  atualizarTotalGeral();
}

function definirValidadePadrao() {
  const validade = document.getElementById("cotValidade");
  if (!validade) return;
  const data = new Date();
  data.setDate(data.getDate() + 30);
  validade.value = data.toISOString().split("T")[0];
}

// ================================================================
// MINI EXCEL — Linhas
// ================================================================
function adicionarLinha(dados = {}) {
  _contadorLinhas++;
  const n = _contadorLinhas;
  const tbody = document.getElementById("tbodyItens");

  const vazio = tbody.querySelector(".excel-empty-row");
  if (vazio) vazio.remove();

  const tr = document.createElement("tr");
  tr.dataset.linha = n;
  tr.dataset.descontoBase =
    dados.descontoItem && dados.descontoItem.base !== "unitario"
      ? "linha"
      : "unitario";
  const dis = _modoSomenteLeitura ? "disabled" : "";

  tr.innerHTML = `
    <td class="col-item"><span class="item-num">${n}</span></td>
    <td class="col-desc">
      <input class="excel-input" type="text" id="cotacao-${n}-descricao" name="cotacao-${n}-descricao" aria-label="Descrição do produto, linha ${n}" placeholder="Descrição do produto" style="text-transform:uppercase" ${dis}
        data-campo="descricao" value="${escHtml((dados.descricao || "").toUpperCase())}" autocomplete="off" />
    </td>
    <td class="col-marca">
      <input class="excel-input" type="text" id="cotacao-${n}-marca" name="cotacao-${n}-marca" aria-label="Marca, linha ${n}" placeholder="Marca" style="text-transform:uppercase" ${dis}
        data-campo="marca" value="${escHtml((dados.marca || "").toUpperCase())}" autocomplete="off" />
    </td>
    <td class="col-unidade">
      <input class="excel-input excel-input--center" type="text" id="cotacao-${n}-unidade" name="cotacao-${n}-unidade" aria-label="Unidade de medida, linha ${n}" list="listaUnidadesMedida" placeholder="UN" style="text-transform:uppercase" ${dis}
        data-campo="unidade" value="${escHtml((dados.unidade || "").toUpperCase())}" autocomplete="off" />
    </td>
    <td class="col-qtd">
      <input class="excel-input excel-input--center" type="number" id="cotacao-${n}-quantidade" name="cotacao-${n}-quantidade" aria-label="Quantidade, linha ${n}" ${dis}
        min="0" step="any" placeholder="0"
        data-campo="quantidade" value="${dados.quantidade ?? ""}" autocomplete="off" />
    </td>
    <td class="col-unit">
      <input class="excel-input excel-input--right" type="text" id="cotacao-${n}-valor-unitario" name="cotacao-${n}-valor-unitario" aria-label="Valor unitário, linha ${n}" ${dis}
        placeholder="R$ 0,00"
        data-campo="valorUnitario" value="${dados.valorUnitario ? formatarCampoMoeda(dados.valorUnitario) : ""}" autocomplete="off" />
    </td>
    <td class="col-desconto-item">
      <div class="cot-item-desconto">
        <select class="excel-input" id="cotacao-${n}-desconto-tipo" name="cotacao-${n}-desconto-tipo" data-campo="descontoItemTipo" aria-label="Tipo de desconto por unidade, linha ${n}" ${dis}>
          <option value="real">R$</option><option value="percentual">%</option>
        </select>
        <input class="excel-input excel-input--right" type="number" id="cotacao-${n}-desconto-valor" name="cotacao-${n}-desconto-valor" min="0" step="0.01" inputmode="decimal" data-campo="descontoItemValor" aria-label="Desconto por unidade em reais, linha ${n}" value="${escHtml(dados.descontoItem?.valor ?? 0)}" ${dis}>
      </div>
    </td>
    <td class="col-total cell-total" data-campo="valorTotal">
      ${formatarMoeda(calcularTotal(dados.quantidade, dados.valorUnitario))}
    </td>
    <td class="col-entrega">
      <select class="excel-input excel-input--center" id="cotacao-${n}-entrega" name="cotacao-${n}-entrega" aria-label="Entrega, linha ${n}" data-campo="entrega" ${dis}>
        <option value="IMEDIATA" ${dados.entrega === "SOB ENCOMENDA" ? "" : "selected"}>IMEDIATA</option>
        <option value="SOB ENCOMENDA" ${dados.entrega === "SOB ENCOMENDA" ? "selected" : ""}>SOB ENCOMENDA</option>
      </select>
    </td>
    <td class="col-acao">
      <button class="btn-remove-row" aria-label="Remover linha ${n}" ${_modoSomenteLeitura ? 'style="display:none"' : ""}>
        <svg viewBox="0 0 20 20" fill="currentColor">
          <path fill-rule="evenodd" d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z" clip-rule="evenodd"/>
        </svg>
      </button>
    </td>
  `;

  const tipoDesconto = tr.querySelector('[data-campo="descontoItemTipo"]');
  const valorDesconto = tr.querySelector('[data-campo="descontoItemValor"]');
  tipoDesconto.value =
    dados.descontoItem?.tipo === "percentual" ? "percentual" : "real";
  const inputQtd = tr.querySelector('[data-campo="quantidade"]');
  const inputUnit = tr.querySelector('[data-campo="valorUnitario"]');
  const cellTotal = tr.querySelector('[data-campo="valorTotal"]');
  const inputDescricao = tr.querySelector('[data-campo="descricao"]');
  const inputMarca = tr.querySelector('[data-campo="marca"]');

  // Força maiúsculas de verdade (o valor salvo, não só a exibição) nos
  // campos de texto livre: descrição, marca e unidade de medida.
  tr.querySelectorAll(
    '[data-campo="descricao"], [data-campo="marca"], [data-campo="unidade"]',
  ).forEach((campo) => {
    campo.addEventListener("input", () => {
      const posicaoCursor = campo.selectionStart;
      campo.value = campo.value.toUpperCase();
      campo.setSelectionRange(posicaoCursor, posicaoCursor);
    });
  });

  // Busca sugestões a partir das descrições já usadas nas cotações.
  inputDescricao.addEventListener("input", () =>
    mostrarSugestoesItensCotacao(inputDescricao),
  );
  inputDescricao.addEventListener("focus", () =>
    mostrarSugestoesItensCotacao(inputDescricao),
  );
  inputDescricao.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      fecharSugestoesItensCotacao();
      return;
    }
    if (e.key === "Enter") {
      const primeiraSugestao = inputDescricao
        .closest("td")
        ?.querySelector(".cotacao-descricao-sugestao");
      if (primeiraSugestao) {
        e.preventDefault();
        primeiraSugestao.dispatchEvent(
          new MouseEvent("mousedown", { bubbles: true, cancelable: true }),
        );
      }
    }
  });
  inputDescricao.addEventListener("blur", () => {
    salvarSugestaoItemCotacao(inputDescricao.value);
    setTimeout(fecharSugestoesItensCotacao, 150);
  });

  // A Marca segue a mesma busca: somente marcas já digitadas que começam
  // com o texto informado aparecem na lista.
  inputMarca.addEventListener("input", () =>
    mostrarSugestoesMarcasCotacao(inputMarca),
  );
  inputMarca.addEventListener("focus", () =>
    mostrarSugestoesMarcasCotacao(inputMarca),
  );
  inputMarca.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      fecharSugestoesMarcasCotacao();
      return;
    }
    if (e.key === "Enter") {
      const primeiraSugestao = inputMarca
        .closest("td")
        ?.querySelector(".cotacao-marca-sugestao");
      if (primeiraSugestao) {
        e.preventDefault();
        primeiraSugestao.dispatchEvent(
          new MouseEvent("mousedown", { bubbles: true, cancelable: true }),
        );
      }
    }
  });
  inputMarca.addEventListener("blur", () => {
    salvarSugestaoMarcaCotacao(inputMarca.value);
    setTimeout(fecharSugestoesMarcasCotacao, 150);
  });

  function recalcularLinha() {
    let resumo = "Sem desconto";
    valorDesconto.setCustomValidity("");
    valorDesconto.removeAttribute("aria-invalid");
    if (tipoDesconto.value === "percentual") valorDesconto.max = "100";
    else valorDesconto.removeAttribute("max");
    valorDesconto.setAttribute(
      "aria-label",
      tipoDesconto.value === "percentual"
        ? "Desconto por unidade em percentual"
        : "Desconto por unidade em reais",
    );
    try {
      const t = calcularItemOrcamento({
        quantidade: parsearNumero(inputQtd.value),
        valorUnitario: parsearMoeda(inputUnit.value),
        descontoItem: {
          tipo: tipoDesconto.value,
          valor: valorDesconto.value,
          base: tr.dataset.descontoBase,
        },
      });
      cellTotal.textContent = formatarMoeda(t.valorTotal);
      if (t.descontoItemCentavos > 0) {
        const percentual =
          t.descontoItem.tipo === "percentual"
            ? ` (${t.descontoItem.valor}%)`
            : "";
        resumo =
          tr.dataset.descontoBase === "unitario"
            ? `Desconto por unidade${percentual}: ${formatarMoeda(t.descontoUnitarioCentavos / 100)}. Unitário com desconto: ${formatarMoeda(t.valorUnitarioLiquido)}`
            : `Desconto antigo na linha${percentual}: ${formatarMoeda(t.descontoItemCentavos / 100)}. Ao alterar o desconto, ele será aplicado por unidade.`;
      }
    } catch (e) {
      cellTotal.textContent = "—";
      resumo = e.message;
      valorDesconto.setCustomValidity(e.message);
      valorDesconto.setAttribute("aria-invalid", "true");
    }
    cellTotal.title = resumo;
    inputUnit.title = resumo;
    valorDesconto.title = resumo;
    atualizarTotalGeral();
  }

  inputQtd.addEventListener("input", recalcularLinha);
  inputUnit.addEventListener("input", recalcularLinha);
  function alterarDescontoUnitario() {
    tr.dataset.descontoBase = "unitario";
    recalcularLinha();
  }
  tipoDesconto.addEventListener("change", alterarDescontoUnitario);
  valorDesconto.addEventListener("input", alterarDescontoUnitario);

  inputUnit.addEventListener("blur", () => {
    const val = parsearMoeda(inputUnit.value);
    if (val > 0) inputUnit.value = formatarCampoMoeda(val);
  });

  inputQtd.addEventListener("keydown", (e) => {
    if (e.key === "Tab" && !e.shiftKey) {
      e.preventDefault();
      inputUnit.focus();
    }
  });

  tr.querySelector(".btn-remove-row").addEventListener("click", () => {
    tr.remove();
    renumerarLinhas();
    atualizarTotalGeral();
    if (document.getElementById("tbodyItens").rows.length === 0) mostrarVazio();
  });

  tbody.appendChild(tr);
  recalcularLinha();
  return tr;
}

// ================================================================
// IMPORTAR ITENS VIA JSON
// ================================================================
// Formatos aceitos:
//   1) Lista simples de nomes:      ["Caneta azul", "Caderno 10 matérias"]
//   2) Lista de objetos:            [{ "descricao": "Caneta azul", "marca": "BIC",
//                                      "unidade": "UND", "quantidade": 10, "valorUnitario": 2.5, "entrega": "IMEDIATA" }]
//      Aceita variações de nome de campo: descricao/produto/nome/item,
//      marca, unidade/un, quantidade/qtd/qtde, valorUnitario/valor/preco/valorunit e entrega.
function _normalizarItemImportado(entrada) {
  if (typeof entrada === "string") {
    const descricao = entrada.trim();
    return descricao ? { descricao } : null;
  }
  if (!entrada || typeof entrada !== "object") return null;

  const pegar = (chaves) => {
    for (const chave of chaves) {
      const encontrada = Object.keys(entrada).find(
        (k) => k.toLowerCase() === chave,
      );
      if (
        encontrada &&
        entrada[encontrada] !== undefined &&
        entrada[encontrada] !== null &&
        entrada[encontrada] !== ""
      ) {
        return entrada[encontrada];
      }
    }
    return "";
  };

  const descricao = String(
    pegar(["descricao", "descrição", "produto", "nome", "item"]),
  ).trim();
  if (!descricao) return null;

  const qtdBruta = pegar(["quantidade", "qtd", "qtde", "quant"]);
  const valorBruto = pegar([
    "valorunitario",
    "valor",
    "preco",
    "preço",
    "valorunit",
  ]);

  return {
    descricao: descricao.toUpperCase(),
    marca: String(pegar(["marca"]))
      .trim()
      .toUpperCase(),
    unidade: String(pegar(["unidade", "un", "und"]))
      .trim()
      .toUpperCase(),
    quantidade: qtdBruta !== "" ? parsearNumero(qtdBruta) : "",
    valorUnitario: valorBruto !== "" ? parsearMoeda(valorBruto) : "",
    entrega:
      String(pegar(["entrega"]))
        .trim()
        .toUpperCase() === "SOB ENCOMENDA"
        ? "SOB ENCOMENDA"
        : "IMEDIATA",
  };
}

async function importarItensJson(evento) {
  const input = evento.target;
  const arquivo = input.files?.[0];
  if (!arquivo) return;

  try {
    const texto = await arquivo.text();
    const dados = JSON.parse(texto);
    const listaBruta = Array.isArray(dados)
      ? dados
      : Array.isArray(dados?.itens)
        ? dados.itens
        : null;

    if (!listaBruta) {
      alert(
        'JSON inválido: esperado uma lista de produtos (array). Ex.: ["Produto A", "Produto B"] ou [{ "descricao": "Produto A" }].',
      );
      return;
    }

    const itensValidos = listaBruta
      .map(_normalizarItemImportado)
      .filter(Boolean);
    if (itensValidos.length === 0) {
      alert("Nenhum item válido encontrado no arquivo JSON.");
      return;
    }

    // Remove linhas em branco (sem descrição) já presentes na tabela,
    // para não deixar linhas vazias misturadas com as importadas.
    document.querySelectorAll("#tbodyItens tr[data-linha]").forEach((tr) => {
      const descricao = tr
        .querySelector('[data-campo="descricao"]')
        ?.value.trim();
      if (!descricao) tr.remove();
    });

    ordenarItensPorDescricao(itensValidos).forEach((item) =>
      adicionarLinha(item),
    );
    renumerarLinhas();
    atualizarTotalGeral();
  } catch (erro) {
    console.error("Erro ao importar JSON de itens:", erro);
    alert(
      "Não foi possível ler o arquivo JSON. Verifique se o formato está correto.",
    );
  } finally {
    input.value = ""; // permite importar o mesmo arquivo novamente
  }
}

function mostrarVazio() {
  document.getElementById("tbodyItens").innerHTML = `
    <tr class="excel-empty-row">
      <td colspan="${ocultarColunaEntrega() ? 9 : 10}" class="excel-empty">
        <div class="excel-empty-icon">📋</div>
        Nenhum item adicionado. Clique em <strong>Adicionar Item</strong> para começar.
      </td>
    </tr>`;
}

function renumerarLinhas() {
  document.querySelectorAll("#tbodyItens tr[data-linha]").forEach((tr, i) => {
    const num = tr.querySelector(".item-num");
    if (num) num.textContent = i + 1;
  });
}

function atualizarTotalGeral() {
  const campo = document.getElementById("cotDescontoValor");
  const percentual =
    document.getElementById("cotDescontoTipo").value === "percentual";
  document.getElementById("cotDescontoValorLabel").textContent = percentual
    ? "Percentual do desconto (%)"
    : "Valor do desconto (R$)";
  if (percentual) campo.max = "100";
  else campo.removeAttribute("max");
  campo.setCustomValidity("");
  const erro = document.getElementById("cotDescontoErro");
  try {
    const totais = calcularTotaisOrcamento(coletarItens(), descontoDaTela());
    document.getElementById("totalGeral").textContent = formatarMoeda(
      totais.valorTotal,
    );
    document.getElementById("cotSubtotal").textContent = formatarMoeda(
      totais.subtotal,
    );
    document.getElementById("cotDescontoAplicado").textContent =
      "− " + formatarMoeda(totais.descontoCentavos / 100);
    document.getElementById("cotTotalComDesconto").textContent = formatarMoeda(
      totais.valorTotal,
    );
    document.getElementById("cotDescontoAplicadoLabel").textContent = percentual
      ? "Desconto (" + totais.desconto.valor.toLocaleString("pt-BR") + "%)"
      : "Desconto aplicado";
    document.getElementById("cotDescontoResumo").hidden =
      totais.descontoCentavos === 0;
    erro.hidden = true;
    erro.textContent = "";
    return totais.valorTotal;
  } catch (e) {
    campo.setCustomValidity(e.message);
    erro.textContent = e.message;
    erro.hidden = false;
    document.getElementById("totalGeral").textContent = "—";
    document.getElementById("cotDescontoResumo").hidden = true;
    return null;
  }
}

function descontoDaTela() {
  const bruto = document.getElementById("cotDescontoValor")?.value ?? "0";
  return {
    tipo: document.getElementById("cotDescontoTipo")?.value || "real",
    valor: bruto === "" ? 0 : Number(bruto),
  };
}
function preencherDescontoCotacao(desconto = {}) {
  document.getElementById("cotDescontoTipo").value =
    desconto?.tipo === "percentual" ? "percentual" : "real";
  document.getElementById("cotDescontoValor").value = desconto?.valor ?? 0;
}

// ================================================================
// COLETA DE DADOS DO FORMULÁRIO
// ================================================================
function coletarItens() {
  const itens = [];
  document.querySelectorAll("#tbodyItens tr[data-linha]").forEach((tr, idx) => {
    const get = (campo) => tr.querySelector(`[data-campo="${campo}"]`);
    const descricao = get("descricao")?.value?.trim() || "";
    const marca = get("marca")?.value?.trim() || "";
    const unidade = get("unidade")?.value?.trim() || "";
    const quantidade = parsearNumero(get("quantidade")?.value) || 0;
    const valorUnit = parsearMoeda(get("valorUnitario")?.value) || 0;
    const descontoItem = {
      tipo: get("descontoItemTipo")?.value || "real",
      valor: get("descontoItemValor")?.value || 0,
      base: tr.dataset.descontoBase,
    };
    const entrega =
      get("entrega")?.value === "SOB ENCOMENDA" ? "SOB ENCOMENDA" : "IMEDIATA";

    if (descricao || quantidade || valorUnit) {
      const t = calcularItemOrcamento({
        quantidade,
        valorUnitario: valorUnit,
        descontoItem,
      });
      const unitario =
        t.descontoItem.base === "unitario"
          ? {
              valorUnitarioLiquido: t.valorUnitarioLiquido,
              descontoUnitarioCentavos: t.descontoUnitarioCentavos,
            }
          : {};
      itens.push({
        item: idx + 1,
        descricao,
        marca,
        unidade,
        quantidade,
        valorUnitario: valorUnit,
        ...unitario,
        valorTotal: t.valorTotal,
        brutoCentavos: t.brutoCentavos,
        descontoItemCentavos: t.descontoItemCentavos,
        descontoItem: t.descontoItem,
        entrega,
      });
    }
  });
  return ordenarItensPorDescricao(itens);
}

function ordenarItensPorDescricao(itens) {
  return [...(itens || [])]
    .sort((a, b) =>
      String(a.descricao || "").localeCompare(
        String(b.descricao || ""),
        "pt-BR",
        { sensitivity: "base", numeric: true },
      ),
    )
    .map((item, indice) => ({ ...item, item: indice + 1 }));
}

// ================================================================
// VALIDAÇÃO DE TELEFONE
// ================================================================
// Telefone brasileiro válido: DDD (2 dígitos) + número (8 ou 9 dígitos) = 10 ou 11 dígitos
function validarTelefone(telefone) {
  const digitos = String(telefone || "").replace(/\D/g, "");
  if (digitos.length === 0) return true; // campo opcional — vazio é válido
  return digitos.length === 10 || digitos.length === 11;
}

function esconderErroTelefone() {
  const erroEl = document.getElementById("cotTelefoneErro");
  const inputEl = document.getElementById("cotTelefone");
  if (erroEl) erroEl.style.display = "none";
  inputEl?.classList.remove("field-input--erro");
}

function validarECorrigirTelefone(valor) {
  const erroEl = document.getElementById("cotTelefoneErro");
  const inputEl = document.getElementById("cotTelefone");
  if (!erroEl || !inputEl) return true;

  if (validarTelefone(valor)) {
    esconderErroTelefone();
    return true;
  }

  erroEl.textContent =
    "Telefone incompleto. Informe o DDD + número (10 ou 11 dígitos).";
  erroEl.style.display = "block";
  inputEl.classList.add("field-input--erro");
  return false;
}

function coletarDadosCotacao() {
  const cliente = document.getElementById("cotCliente").value.trim();
  const cnpj = document.getElementById("cotCnpj").value.trim();
  const telefone = document.getElementById("cotTelefone")?.value.trim() || "";
  const email = document.getElementById("cotEmail").value.trim();
  const validade = document.getElementById("cotValidade").value;
  const obs = document.getElementById("cotObs").value.trim();
  const status = document.getElementById("cotStatus").value;
  const itens = coletarItens();
  const totais = calcularTotaisOrcamento(itens, descontoDaTela());

  return {
    cliente,
    cnpj,
    telefone,
    email,
    validade,
    observacoes: obs,
    status,
    itens,
    ...totais,
    funcionario: nomeFuncionarioLogado(),
    tipoOrcamento: _tipoOrcamentoAtual,
  };
}

// ================================================================
// SALVAR COTAÇÃO
// ================================================================
async function abrirEnvioCotacaoById(id) {
  try {
    const resultado = await buscarCotacao(id);
    if (!resultado.sucesso) {
      window.mostrarToast?.(
        "Não foi possível carregar o orçamento. Tente novamente.",
        "error",
      );
      return;
    }
    const cotacao = { ...resultado.dados, id };
    if (!podeGerenciarCotacao(cotacao)) {
      window.mostrarToast?.(
        "Você não tem permissão para enviar este orçamento.",
        "warning",
      );
      return;
    }
    await oferecerEnvioCotacao(cotacao);
  } catch (erro) {
    console.error("Erro ao preparar envio da cotação:", erro);
    window.mostrarToast?.(
      "Não foi possível preparar o envio. Tente novamente.",
      "error",
    );
  }
}
async function oferecerEnvioCotacao(cotacao) {
  const modelo = normalizarTipoOrcamento(cotacao.tipoOrcamento);
  const { totalCentavos } = lerTotaisOrcamento(cotacao);
  const mensagem = mensagemOrcamento(cotacao.cliente, new Date(), {
    loja: TIPOS_ORCAMENTO[modelo].loja,
    totalCentavos,
  });
  const iconeEnvio = (nome) => {
    const paths = {
      documento: '<path d="M14 3H5v18h14V8zM14 3v5h5M8 12h8m-8 4h5"/>',
      copiar:
        '<rect x="8" y="5" width="12" height="16" rx="2"/><path d="M16 5V3H4v15h4"/>',
      baixar: '<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>',
      email:
        '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 6 9 7 9-7"/>',
      info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10h.01"/>',
      whats:
        '<path d="M21 11a9 9 0 0 1-13 8L3 21l2-5A9 9 0 1 1 21 11Z"/><path d="M8 7c0 5 4 9 8 9l1-3-3-1-1 1-3-3 1-1-1-3z"/>',
    };
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[nome]}</svg>`;
  };
  window.abrirModal(
    "Orçamento salvo — enviar ao cliente",
    `<div class="envio-orcamento-form">
       <div class="envio-orcamento-label-row">
         <label for="envioCotacaoTexto">Mensagem</label>
         <button class="btn-secondary" id="envioCotacaoModelo" type="button">${iconeEnvio("documento")}Usar modelo padrão</button>
       </div>
       <textarea id="envioCotacaoTexto" class="field-input--plain field-textarea" rows="6" maxlength="2000">${escHtml(mensagem)}</textarea>
       <div class="envio-orcamento-contador" id="envioCotacaoContador" aria-live="polite"></div>
       <label for="envioCotacaoTelefone">WhatsApp do cliente</label>
       <input id="envioCotacaoTelefone" type="tel" autocomplete="tel" class="field-input--plain" value="${escHtml(cotacao.telefone || "")}" />
       <div class="envio-orcamento-label-row">
         <label for="envioCotacaoEmail">E-mail do cliente</label>
         <button class="btn-secondary" id="envioCotacaoSalvarEmail" type="button">Salvar e-mail no orçamento</button>
       </div>
       <input id="envioCotacaoEmail" type="email" autocomplete="email" required class="field-input--plain" placeholder="Ex.: cliente@email.com" value="${escHtml(cotacao.email || "")}" />
       <div class="envio-orcamento-aviso">${iconeEnvio("info")}<p id="envioCotacaoStatus" role="status">Preparando PDF...</p></div>
     </div>`,
    `<button class="btn-secondary" id="envioCotacaoCopiar" type="button">${iconeEnvio("copiar")}Copiar mensagem</button>
     <button class="btn-secondary envio-orcamento-whatsapp" id="envioCotacaoWhatsTexto" type="button">${iconeEnvio("whats")}WhatsApp (só mensagem)</button>
     <button class="btn-secondary" id="envioCotacaoBaixar" disabled>${iconeEnvio("baixar")}Baixar PDF</button>
     <button class="btn-primary" id="envioCotacaoWhats" disabled>${iconeEnvio("whats")}WhatsApp + PDF</button>
     <button class="btn-primary" id="envioCotacaoMail" disabled>${iconeEnvio("email")}E-mail + PDF</button>`,
  );
  const campoTextoEnvio = document.getElementById("envioCotacaoTexto");
  const campoEmailEnvio = document.getElementById("envioCotacaoEmail");
  const botaoSalvarEmail = document.getElementById("envioCotacaoSalvarEmail");
  botaoSalvarEmail.onclick = async () => {
    campoEmailEnvio.value = campoEmailEnvio.value.trim();
    if (!campoEmailEnvio.reportValidity()) return;
    if (campoEmailEnvio.value === (cotacao.email || "")) return;
    botaoSalvarEmail.disabled = true;
    campoEmailEnvio.disabled = true;
    try {
      const resultado = await atualizarCotacao(
        cotacao.id,
        { email: campoEmailEnvio.value },
        nomeFuncionarioLogado(),
      );
      if (!resultado.sucesso) throw new Error(resultado.erro);
      cotacao.email = campoEmailEnvio.value;
      if (document.getElementById("cotacaoEditandoId").value === cotacao.id) {
        document.getElementById("cotEmail").value = cotacao.email;
      }
      window.mostrarToast?.("E-mail salvo no orçamento.", "success");
    } catch {
      window.mostrarToast?.(
        "Não foi possível salvar o e-mail. Tente novamente.",
        "error",
      );
    } finally {
      botaoSalvarEmail.disabled = false;
      campoEmailEnvio.disabled = false;
    }
  };
  const atualizarContadorEnvio = () => {
    document.getElementById("envioCotacaoContador").textContent =
      `${campoTextoEnvio.value.length}/2000`;
  };
  campoTextoEnvio.addEventListener("input", atualizarContadorEnvio);
  atualizarContadorEnvio();
  document.getElementById("envioCotacaoModelo").onclick = () => {
    campoTextoEnvio.value = mensagem.slice(0, 2000);
    atualizarContadorEnvio();
    campoTextoEnvio.focus();
  };
  document.getElementById("envioCotacaoCopiar").onclick = async () => {
    try {
      await navigator.clipboard.writeText(campoTextoEnvio.value);
      window.mostrarToast?.("Mensagem copiada!", "success");
    } catch {
      campoTextoEnvio.focus();
      campoTextoEnvio.select();
      window.mostrarToast?.(
        "Selecione e copie a mensagem manualmente.",
        "warning",
      );
    }
  };
  document.getElementById("envioCotacaoWhatsTexto").onclick = () => {
    const telefone = document.getElementById("envioCotacaoTelefone").value;
    if (!/^\d{10,15}$/.test(telefone.replace(/\D/g, ""))) {
      window.mostrarToast?.(
        "Informe o WhatsApp do cliente com DDD.",
        "warning",
      );
      document.getElementById("envioCotacaoTelefone").focus();
      return;
    }
    window.open(
      `https://wa.me/${_telefoneParaWhatsapp(telefone)}?text=${encodeURIComponent(campoTextoEnvio.value)}`,
      "_blank",
      "noopener,noreferrer",
    );
  };
  const status = document.getElementById("envioCotacaoStatus");
  try {
    const arquivo = await gerarPDF(cotacao, modelo, true);
    if (!arquivo)
      throw new Error(
        "Não foi possível preparar o PDF. Tente salvar novamente.",
      );
    if (!status.isConnected) return;
    const compartilha = !!navigator.canShare?.({ files: [arquivo] });
    status.textContent = compartilha
      ? "Na tela de compartilhamento, escolha WhatsApp ou e-mail e confirme o destinatário. O PDF vai junto."
      : "Neste navegador, o PDF será baixado e a mensagem aberta. Anexe o PDF baixado antes de enviar.";
    const baixar = () => {
      const url = URL.createObjectURL(arquivo);
      const a = document.createElement("a");
      a.href = url;
      a.download = arquivo.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    };
    document.getElementById("envioCotacaoBaixar").onclick = baixar;
    const enviar = async (canal) => {
      const texto = document.getElementById("envioCotacaoTexto").value;
      const email = document.getElementById("envioCotacaoEmail");
      const telefone = document.getElementById("envioCotacaoTelefone").value;
      if (canal === "mail" && (!email.value.trim() || !email.checkValidity())) {
        email.reportValidity();
        email.focus();
        return;
      }
      if (
        canal === "whats" &&
        !/^\d{10,15}$/.test(telefone.replace(/\D/g, ""))
      ) {
        window.mostrarToast?.(
          "Informe o WhatsApp do cliente com DDD.",
          "warning",
        );
        return;
      }
      if (compartilha) {
        try {
          await navigator.share({
            files: [arquivo],
            title: `Orçamento — ${cotacao.cliente}`,
            text: texto,
          });
        } catch (erro) {
          if (erro.name !== "AbortError")
            window.mostrarToast?.(
              "Não foi possível compartilhar. Use Baixar PDF para anexar manualmente.",
              "warning",
            );
        }
        return;
      }
      baixar();
      if (canal === "whats") {
        window.open(
          `https://wa.me/${_telefoneParaWhatsapp(telefone)}?text=${encodeURIComponent(texto)}`,
          "_blank",
          "noopener,noreferrer",
        );
      } else {
        window.location.href = `mailto:${encodeURIComponent(email.value.trim())}?subject=${encodeURIComponent(`Orçamento — ${cotacao.cliente}`)}&body=${encodeURIComponent(texto)}`;
      }
    };
    document.getElementById("envioCotacaoWhats").onclick = () =>
      enviar("whats");
    document.getElementById("envioCotacaoMail").onclick = () => enviar("mail");
    ["envioCotacaoWhats", "envioCotacaoMail", "envioCotacaoBaixar"].forEach(
      (id) => {
        document.getElementById(id).disabled = false;
      },
    );
  } catch (erro) {
    if (status.isConnected)
      status.textContent = erro.message || "Não foi possível gerar o PDF.";
  }
}
async function salvarCotacao() {
  let dados;
  try {
    dados = coletarDadosCotacao();
  } catch (erro) {
    atualizarTotalGeral();
    window.mostrarToast?.(erro.message, "warning");
    document.getElementById("cotDescontoValor").reportValidity();
    return;
  }

  const campoEmail = document.getElementById("cotEmail");
  campoEmail.value = dados.email;
  if (!campoEmail.reportValidity()) return;

  if (!dados.cliente) {
    window.mostrarToast?.("Informe o nome do cliente.", "warning");
    document.getElementById("cotCliente").focus();
    return;
  }
  if (!validarECorrigirTelefone(dados.telefone)) {
    window.mostrarToast?.(
      "Telefone incompleto. Corrija antes de salvar.",
      "warning",
    );
    document.getElementById("cotTelefone").focus();
    return;
  }
  if (!dados.validade) {
    window.mostrarToast?.("Informe a validade da cotação.", "warning");
    document.getElementById("cotValidade").focus();
    return;
  }
  if (dados.itens.length === 0) {
    window.mostrarToast?.("Adicione ao menos um item.", "warning");
    return;
  }

  const botoesSalvar = [
    document.getElementById("btnSalvarCotacao"),
    document.getElementById("btnSalvarCotacaoMobile"),
  ].filter(Boolean);
  botoesSalvar.forEach((btn) => {
    btn.disabled = true;
    btn.textContent = "Salvando...";
  });

  const idEditando = document.getElementById("cotacaoEditandoId").value;
  const resultado = idEditando
    ? await atualizarCotacao(idEditando, dados)
    : await criarCotacao(dados, _usuario.uid, _diasParaLembrete);

  const btnSalvar = document.getElementById("btnSalvarCotacao");
  if (btnSalvar) {
    btnSalvar.disabled = false;
    btnSalvar.innerHTML = `
    <svg viewBox="0 0 20 20" fill="currentColor"><path d="M7.707 10.293a1 1 0 10-1.414 1.414l3 3a1 1 0 001.414 0l3-3a1 1 0 00-1.414-1.414L11 11.586V6h5a2 2 0 012 2v7a2 2 0 01-2 2H4a2 2 0 01-2-2V8a2 2 0 012-2h5v5.586l-1.293-1.293zM9 4a1 1 0 012 0v2H9V4z"/></svg>
    Salvar`;
  }
  const btnSalvarMobile = document.getElementById("btnSalvarCotacaoMobile");
  if (btnSalvarMobile) {
    btnSalvarMobile.disabled = false;
    btnSalvarMobile.textContent = "Salvar";
  }

  if (resultado.sucesso) {
    window.mostrarToast?.("Orçamento salvo com sucesso!", "success");
    oferecerEnvioCotacao({ ...dados, id: idEditando || resultado.id });
    if (!idEditando && resultado.id) {
      document.getElementById("cotacaoEditandoId").value = resultado.id;
      document.getElementById("titleFormCotacao").textContent =
        "Editar Cotação";
      document.getElementById("titleFormCotacaoMobile").textContent =
        "Editar Cotação";
    }
  } else {
    window.mostrarToast?.("Erro ao salvar: " + resultado.erro, "error");
  }
}

// ================================================================
// ABRIR (SOMENTE LEITURA) — sem exigir senha
// ================================================================
async function abrirCotacaoSomenteLeitura(id) {
  window.navegar?.("nova-cotacao", _tipoOrcamentoAtual);
  await new Promise((r) => setTimeout(r, 50));
  _modoSomenteLeitura = true;

  const resultado = await buscarCotacao(id);
  if (!resultado.sucesso) {
    window.mostrarToast?.("Cotação não encontrada.", "error");
    _modoSomenteLeitura = false;
    return;
  }

  const c = resultado.dados;
  _funcionarioCotacaoAtual = c.funcionario || null;
  preencherDescontoCotacao(c.desconto);

  const tituloVisualizacao =
    _tipoOrcamentoAtual === "original"
      ? "Visualizar Cotação"
      : `Visualizar ${TIPOS_ORCAMENTO[_tipoOrcamentoAtual].singular}`;
  document.getElementById("cotacaoEditandoId").value = id;
  document.getElementById("titleFormCotacao").textContent = tituloVisualizacao;
  const tituloMobile = document.getElementById("titleFormCotacaoMobile");
  if (tituloMobile) tituloMobile.textContent = tituloVisualizacao;

  [
    "cotCliente",
    "cotCnpj",
    "cotTelefone",
    "cotEmail",
    "cotValidade",
    "cotStatus",
    "cotObs",
    "cotDescontoTipo",
    "cotDescontoValor",
  ].forEach((campoId) => {
    const el = document.getElementById(campoId);
    if (el) el.disabled = true;
  });
  document.getElementById("cotCliente").value = c.cliente || "";
  definirTipoPessoa(detectarTipoPessoaPorDocumento(c.cnpj));
  document.getElementById("cotCnpj").value = c.cnpj || "";
  document.getElementById("cotTelefone").value = c.telefone || "";
  document.getElementById("cotEmail").value = c.email || "";
  document.getElementById("cotValidade").value = c.validade || "";
  document.getElementById("cotObs").value = c.observacoes || "";
  document.getElementById("cotStatus").value = c.status || "ativa";
  document.getElementById("btnTipoPessoaFisica").disabled = true;
  document.getElementById("btnTipoPessoaJuridica").disabled = true;

  document.getElementById("btnSalvarCotacao")?.setAttribute("hidden", "true");
  document.getElementById("btnAdicionarLinha")?.setAttribute("hidden", "true");

  document.getElementById("tbodyItens").innerHTML = "";
  _contadorLinhas = 0;
  const itens = ordenarItensPorDescricao(c.itens || []);
  if (itens.length === 0) {
    document.getElementById("tbodyItens").innerHTML =
      `<tr><td colspan="${ocultarColunaEntrega() ? 9 : 10}" class="empty-cell">Nenhum item nesta cotação.</td></tr>`;
  } else {
    itens.forEach((item) => adicionarLinha(item));
  }

  atualizarTotalGeral();
}

// Restaura o formulário ao modo normal (edição/criação) ao saída da
// tela de visualização — chamado pela navegação ao trocar de página.
function restaurarModoEdicao() {
  if (!_modoSomenteLeitura) return;
  _modoSomenteLeitura = false;
  [
    "cotCliente",
    "cotCnpj",
    "cotTelefone",
    "cotEmail",
    "cotValidade",
    "cotStatus",
    "cotObs",
    "cotDescontoTipo",
    "cotDescontoValor",
  ].forEach((campoId) => {
    const el = document.getElementById(campoId);
    if (el) el.disabled = false;
  });
  document.getElementById("btnTipoPessoaFisica").disabled = false;
  document.getElementById("btnTipoPessoaJuridica").disabled = false;
  document.getElementById("btnSalvarCotacao")?.removeAttribute("hidden");
  document.getElementById("btnAdicionarLinha")?.removeAttribute("hidden");
}

// ================================================================
// EDITAR COTAÇÃO
// ================================================================
async function editarCotacaoById(id) {
  window.navegar?.("nova-cotacao", _tipoOrcamentoAtual);
  await new Promise((r) => setTimeout(r, 50));

  const resultado = await buscarCotacao(id);
  if (!resultado.sucesso) {
    window.mostrarToast?.("Cotação não encontrada.", "error");
    return;
  }

  const c = resultado.dados;
  _funcionarioCotacaoAtual = c.funcionario || null;
  preencherDescontoCotacao(c.desconto);

  const tituloEdicao =
    _tipoOrcamentoAtual === "original"
      ? "Editar Cotação"
      : `Editar ${TIPOS_ORCAMENTO[_tipoOrcamentoAtual].singular}`;
  document.getElementById("cotacaoEditandoId").value = id;
  document.getElementById("titleFormCotacao").textContent = tituloEdicao;
  const tituloMobile = document.getElementById("titleFormCotacaoMobile");
  if (tituloMobile) tituloMobile.textContent = tituloEdicao;
  document.getElementById("cotCliente").value = c.cliente || "";
  definirTipoPessoa(detectarTipoPessoaPorDocumento(c.cnpj));
  document.getElementById("cotCnpj").value = c.cnpj || "";
  document.getElementById("cotTelefone").value = c.telefone || "";
  document.getElementById("cotEmail").value = c.email || "";
  document.getElementById("cotValidade").value = c.validade || "";
  document.getElementById("cotObs").value = c.observacoes || "";
  document.getElementById("cotStatus").value = c.status || "ativa";

  document.getElementById("tbodyItens").innerHTML = "";
  _contadorLinhas = 0;
  const itens = ordenarItensPorDescricao(c.itens || []);
  if (itens.length === 0) {
    adicionarLinha();
    adicionarLinha();
    adicionarLinha();
  } else {
    itens.forEach((item) => adicionarLinha(item));
  }

  atualizarTotalGeral();
}

// ================================================================
// EXCLUIR COTAÇÃO
// ================================================================
async function excluirCotacaoById(id, cliente) {
  window.abrirModal?.(
    "Excluir Cotação",
    `<div class="delete-warning">
      <strong>⚠ Atenção!</strong>
      Você está prestes a excluir permanentemente a cotação de <strong>${escHtml(cliente)}</strong>.
      Esta ação não pode ser desfeita.
    </div>`,
    `<button class="btn-ghost" id="cancelarExclusao">Cancelar</button>
     <button class="btn-danger" id="confirmarExclusao">Excluir permanentemente</button>`,
  );

  // Usa addEventListener em vez de onclick inline no modal também
  document.getElementById("cancelarExclusao")?.addEventListener("click", () => {
    window.fecharModal?.();
  });

  document
    .getElementById("confirmarExclusao")
    ?.addEventListener("click", async () => {
      const resultado = await excluirCotacao(id);
      window.fecharModal?.();

      if (resultado.sucesso) {
        window.mostrarToast?.("Cotação excluída.", "success");
        carregarListaCotacoes();
      } else {
        window.mostrarToast?.("Erro ao excluir: " + resultado.erro, "error");
      }
    });
}

// ================================================================
// GERAR PDF
// ================================================================
function nomeFuncionarioLogado() {
  return _dadosUsuario?.nome || _usuario?.email?.split("@")[0] || "—";
}

function gerarPDFDaTela() {
  let dados;
  try {
    dados = coletarDadosCotacao();
  } catch (erro) {
    atualizarTotalGeral();
    window.mostrarToast?.(erro.message, "warning");
    document.getElementById("cotDescontoValor").reportValidity();
    return;
  }
  if (!dados.cliente) {
    window.mostrarToast?.(
      "Informe o nome do cliente antes de gerar o PDF.",
      "warning",
    );
    return;
  }
  if (dados.itens.length === 0) {
    window.mostrarToast?.("Adicione ao menos um item.", "warning");
    return;
  }
  // Só usa o usuário logado como "elaborado por" se for uma cotação nova
  // (ainda não salva). Se já existe (visualizando/editando), mantém o
  // nome de quem realmente criou/editou pela última vez via salvarCotacao.
  const idEditando = document.getElementById("cotacaoEditandoId").value;
  dados.funcionario = idEditando
    ? _funcionarioCotacaoAtual || "—"
    : nomeFuncionarioLogado();
  gerarPDF(dados, _tipoOrcamentoAtual);
}

async function gerarPDFById(id) {
  const resultado = await buscarCotacao(id);
  if (!resultado.sucesso) {
    window.mostrarToast?.("Cotação não encontrada.", "error");
    return;
  }
  const dados = resultado.dados;
  dados.itens = ordenarItensPorDescricao(dados.itens || []);
  // Mantém o elaborador real já salvo na cotação — apenas baixar/abrir o
  // PDF não deve mudar quem aparece como responsável.
  dados.funcionario = dados.funcionario || "—";
  gerarPDF(dados, normalizarTipoOrcamento(dados.tipoOrcamento));
}

// ================================================================
// UTILITÁRIOS NUMÉRICOS
// ================================================================
function parsearNumero(valor) {
  return parseFloat(String(valor || "0").replace(",", ".")) || 0;
}

function parsearMoeda(valor) {
  if (typeof valor !== "string") return Number(valor) || 0;
  return (
    parseFloat(
      valor
        .replace(/[R$\s]/g, "")
        .replace(/\./g, "")
        .replace(",", "."),
    ) || 0
  );
}

function calcularTotal(qtd, unit) {
  return (
    Math.round(
      (parsearNumero(qtd) * parsearNumero(unit) + Number.EPSILON) * 100,
    ) / 100
  );
}

function formatarCampoMoeda(valor) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(Number(valor) || 0);
}
