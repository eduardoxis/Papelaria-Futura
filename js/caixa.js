import { sessaoAtual, abrirSessaoPdv, acompanharCaixa } from "./pdv-db.js";
import {
  mostrarComprovante,
  fecharPdv,
  movimentarPdv,
  historicoVendasPdv,
  iniciarPdvUi,
} from "./pdv-ui.js";
import { centavos } from "./vendas-comissoes-core.js";
import { ehCotaFirebase, MENSAGEM_COTA_FIREBASE } from "./firebase-limites.js";
import { salvarVendaComComissao } from "./vendas-comissoes-db.js";
// ============================================================
// caixa.js — Módulo Caixa (PDV) — Papelaria Futura
// Registra serviços e lança a comissão na planilha selecionada.
// ============================================================
import {
  collection,
  doc,
  getDocs,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
} from "./operacoes-banco.js";
import { db } from "./firebase-config.js";
import {
  formatarMoeda,
  formatarDataHora,
  listarComissoes,
  adicionarRegistroComissao,
  listarUsuarios,
  buscarSessaoCaixaAberta,
  abrirCaixaSessao,
  fecharCaixaSessao,
  listarVendasDesde,
} from "./database.js";
import { gerarPdfFechamentoCaixa } from "./pdf.js";
import { COL_SERVICOS } from "./servicos.js";
import { escHtml } from "./index.js";
import { temCargo } from "./auth.js";

const COL_VENDAS = "pf_vendas";

// Mapa forma de pagamento do Caixa → categoria usada na Comissão
const MAPA_CATEGORIA_COMISSAO = {
  Dinheiro: "Dinheiro",
  "Cartão de Débito": "Débito",
  "Cartão de Crédito": "Crédito",
  Pix: "Pix celular",
  Convênio: "Convênio",
  Fiado: "Convênio",
  "Top Conta": "Top Conta",
};

let _usuario = null;
let _dadosUsuario = null;

let _itens = []; // { produtoId, nome, qtd, unitario, descontoValor, total }
let _descontoTotalTipo = "RS"; // "RS" | "PCT"
let _descontoTotalValor = 0;
let _acrescimoTipo = "RS";
let _acrescimoValor = 0;
let _cpfCnpj = "";
let _observacao = "";
let _contadorVenda = 1;

let _produtosCache = null; // lista de produtos carregada do Firestore
let _produtosCacheEm = 0;

let _vendedorSelecionadoId = null;
let _comissaoSelecionadaId = null;
let _vendaPersistenciaId = null;
let _sessaoCaixa = null; // { id, abertoEm, operadorAberturaNome, ... } | null se fechado
let _estadoSessaoCaixa = "verificando";
let _consultaSessaoCaixa = null;
let _preparandoFinalizacao = false;
let _sessaoFinalizacaoId = null;
let _ultimaConsultaSessaoCaixa = 0;
let _desligarControleCaixa = null;
let _controleCaixaNumero = null;

// ----------------------------------------------------------------
// Inicialização
// ----------------------------------------------------------------
export function iniciarCaixa(usuario, dadosUsuario) {
  _usuario = usuario;
  _dadosUsuario = dadosUsuario;
  iniciarPdvUi(dadosUsuario);

  // Confirma a sessão ao entrar no caixa, sem ler sessões na tela inicial.

  document
    .getElementById("btnAbrirCaixa")
    ?.addEventListener("click", abrirCaixaFluxo);
  document
    .getElementById("btnFecharCaixa")
    ?.addEventListener("click", fecharCaixaFluxo);
  document
    .getElementById("btnAtualizarSessaoCaixa")
    ?.addEventListener("click", () => atualizarStatusCaixa(true));

  document.addEventListener("navegacao", (e) => {
    if (e.detail.page !== "caixa") {
      _desligarControleCaixa?.();
      _desligarControleCaixa = null;
      _controleCaixaNumero = null;
    }
    if (e.detail.page === "caixa") {
      atualizarStatusCaixa(true);
      document.getElementById("caixaTerminalInput")?.focus();
    }
  });
  window.addEventListener("pagehide", () => _desligarControleCaixa?.());
  window.addEventListener("focus", () => {
    if (!document.getElementById("page-caixa")?.hidden) atualizarStatusCaixa();
  });
  window.addEventListener("online", () => {
    if (!document.getElementById("page-caixa")?.hidden) atualizarStatusCaixa();
  });

  const terminal = document.getElementById("caixaTerminalInput");
  terminal?.addEventListener("keydown", onTerminalKeydown);
  document.addEventListener("keydown", confirmarVendaPorEnter);

  document.querySelectorAll(".caixa-atalho-card").forEach((el) => {
    el.addEventListener("click", () => {
      executarAtalho(el.dataset.atalho, lerBufferNumero());
      limparBufferTerminal();
      terminal?.focus();
    });
  });

  document
    .getElementById("btnFinalizarVenda")
    ?.addEventListener("click", () => executarAtalho("F", null));
  document
    .getElementById("btnLimparTudoCaixa")
    ?.addEventListener("click", () => confirmarLimparTudo());

  document
    .getElementById("selCaixaFormaPagto")
    ?.addEventListener("change", () => {
      document.getElementById("pdvPagamentosMistos").hidden =
        document.getElementById("selCaixaFormaPagto").value !== "Misto";
      atualizarTroco();
    });
  document
    .getElementById("pdvMovimentar")
    ?.addEventListener("click", async () => {
      try {
        await movimentarPdv();
      } catch (e) {
        window.mostrarToast?.(e.message, "error");
      }
    });
  document
    .getElementById("inputValorRecebido")
    ?.addEventListener("input", atualizarTroco);
  document
    .getElementById("inputCaixaCpfCnpj")
    ?.addEventListener("input", (e) => (_cpfCnpj = e.target.value));
  document
    .getElementById("inputCaixaObservacao")
    ?.addEventListener("input", (e) => (_observacao = e.target.value));

  document
    .getElementById("inputDescontoTotalValor")
    ?.addEventListener("input", (e) => {
      _descontoTotalValor = parseFloat(e.target.value) || 0;
      renderResumo();
    });
  document
    .getElementById("inputAcrescimoValor")
    ?.addEventListener("input", (e) => {
      _acrescimoValor = parseFloat(e.target.value) || 0;
      renderResumo();
    });

  document
    .getElementById("btnDescTotalTipoRS")
    ?.addEventListener("click", () => setToggleTipo("desconto", "RS"));
  document
    .getElementById("btnDescTotalTipoPct")
    ?.addEventListener("click", () => setToggleTipo("desconto", "PCT"));
  document
    .getElementById("btnAcresTipoRS")
    ?.addEventListener("click", () => setToggleTipo("acrescimo", "RS"));
  document
    .getElementById("btnAcresTipoPct")
    ?.addEventListener("click", () => setToggleTipo("acrescimo", "PCT"));

  document.getElementById("tbodyCaixaItens")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const idx = Number(btn.dataset.idx);
    if (btn.dataset.action === "remover") removerItem(idx);
    if (btn.dataset.action === "editar-preco") abrirModalEditarPreco(idx);
  });

  renderTudo();
}

// ----------------------------------------------------------------
// Abrir / Fechar Caixa
// ----------------------------------------------------------------
async function atualizarStatusCaixa(forcar = false) {
  if (
    !forcar &&
    _estadoSessaoCaixa === "confirmado" &&
    Date.now() - _ultimaConsultaSessaoCaixa < 15000
  )
    return true;
  while (_consultaSessaoCaixa) {
    const resultado = await _consultaSessaoCaixa;
    if (!forcar) return resultado;
  }
  _estadoSessaoCaixa = "verificando";
  renderStatusCaixa();
  const consulta = (async () => {
    try {
      _sessaoCaixa = await sessaoAtual();
      _ultimaConsultaSessaoCaixa = Date.now();
      _estadoSessaoCaixa = "confirmado";
      const numero = _sessaoCaixa?.caixaNumero || "CX-01";
      if (!_desligarControleCaixa || _controleCaixaNumero !== numero) {
        _desligarControleCaixa?.();
        _controleCaixaNumero = numero;
        _desligarControleCaixa = acompanharCaixa(
          numero,
          _sessaoCaixa?.id,
          () => atualizarStatusCaixa(true),
          (erro) => {
            _desligarControleCaixa = null;
            _controleCaixaNumero = null;
            _estadoSessaoCaixa = ehCotaFirebase(erro) ? "cota" : "erro";
            renderStatusCaixa();
          },
        );
      }
      return true;
    } catch (e) {
      _estadoSessaoCaixa = ehCotaFirebase(e) ? "cota" : "erro";
      const mensagem = ehCotaFirebase(e)
        ? MENSAGEM_COTA_FIREBASE
        : e.code === "permission-denied"
          ? "Não foi possível consultar seu caixa. Peça ao administrador para conferir seu acesso e as regras do sistema."
          : ["unavailable", "deadline-exceeded"].includes(e.code)
            ? "Não foi possível consultar o caixa no servidor. Confira a conexão e tente novamente."
            : e.message ||
              "Não foi possível verificar o caixa. Confira a conexão e tente novamente.";
      window.mostrarToast?.(mensagem, "error");
      return false;
    } finally {
      renderStatusCaixa();
    }
  })();
  _consultaSessaoCaixa = consulta;
  try {
    return await consulta;
  } finally {
    if (_consultaSessaoCaixa === consulta) _consultaSessaoCaixa = null;
  }
}

function renderStatusCaixa() {
  const elDot = document.getElementById("caixaStatusDot");
  const elTexto = document.getElementById("caixaStatusTexto");
  const elNome = document.getElementById("caixaOperadorNome");
  const elHora = document.getElementById("caixaHoraAbertura");
  const btnAbrir = document.getElementById("btnAbrirCaixa");
  const btnFechar = document.getElementById("btnFecharCaixa");
  const btnAtualizar = document.getElementById("btnAtualizarSessaoCaixa");
  if (btnAtualizar)
    btnAtualizar.style.display = ["erro", "cota"].includes(_estadoSessaoCaixa)
      ? ""
      : "none";
  if (_estadoSessaoCaixa !== "confirmado") {
    elDot?.classList.add("caixa-status-dot--fechado");
    if (elNome) elNome.textContent = "—";
    if (elHora) elHora.textContent = "—";
    if (elTexto)
      elTexto.textContent =
        _estadoSessaoCaixa === "cota"
          ? "Firebase com cota excedida"
          : _estadoSessaoCaixa === "erro"
            ? "Não foi possível verificar o caixa"
            : "Verificando caixa…";
    if (btnAbrir) btnAbrir.style.display = "none";
    if (btnFechar) btnFechar.style.display = "none";
    return;
  }
  if (_sessaoCaixa) {
    elDot?.classList.remove("caixa-status-dot--fechado");
    if (elTexto) elTexto.textContent = "Aberto";
    if (elNome) elNome.textContent = _sessaoCaixa.operadorAberturaNome || "—";
    if (elHora)
      elHora.textContent =
        formatarDataHora(_sessaoCaixa.abertoEm)?.split(" ")[1] || "—";
    if (btnAbrir) btnAbrir.style.display = "none";
    if (btnFechar) btnFechar.style.display = "";
  } else {
    elDot?.classList.add("caixa-status-dot--fechado");
    if (elTexto) elTexto.textContent = "Fechado";
    if (elNome) elNome.textContent = "—";
    if (elHora) elHora.textContent = "—";
    if (btnAbrir) btnAbrir.style.display = "";
    if (btnFechar) btnFechar.style.display = "none";
  }
}

function abrirCaixaFluxo(aposAbrir = null) {
  const body = `
    ${typeof aposAbrir === "function" ? "<p>Abra o caixa para continuar esta venda. Os itens e o pagamento informado serão preservados.</p>" : ""}
    <p>Informe o valor inicial (fundo de troco) e o identificador do caixa.</p><label class="field-label">Número do caixa<input id="pdvNumeroCaixa" class="field-input--plain" value="CX-01" maxlength="24"></label>
    <div class="field" style="margin-top:12px">
      <label class="field-label" for="mAbrirCaixaValor">Valor de abertura (opcional)</label>
      <input type="number" step="0.01" min="0" class="field-input--plain" id="mAbrirCaixaValor" placeholder="0,00" autocomplete="off" />
    </div>
    <p id="mAbrirCaixaErro" role="alert" hidden style="margin-top:12px;color:#b91c1c"></p>
  `;
  window.abrirModal(
    "Abrir Caixa",
    body,
    `
    <button class="btn-ghost" id="btnCancelarAbrirCaixa">Cancelar</button>
    <button class="btn-primary" id="btnConfirmarAbrirCaixa">Abrir Caixa</button>
  `,
  );

  document.getElementById("btnCancelarAbrirCaixa").onclick = () =>
    window.fecharModal();
  document.getElementById("btnConfirmarAbrirCaixa").onclick = async () => {
    const valorAbertura =
      parseFloat(document.getElementById("mAbrirCaixaValor")?.value) || 0;
    const btn = document.getElementById("btnConfirmarAbrirCaixa");
    if (btn.disabled) return;
    btn.disabled = true;
    btn.textContent = "Abrindo...";

    const nome = _dadosUsuario?.nome || _usuario?.email?.split("@")[0] || "—";
    let resultado;
    try {
      const id = await abrirSessaoPdv({
        numero: document.getElementById("pdvNumeroCaixa").value,
        inicial: centavos(valorAbertura),
        nome,
      });
      resultado = { sucesso: true, id };
    } catch (e) {
      resultado = {
        sucesso: false,
        erro: ehCotaFirebase(e) ? MENSAGEM_COTA_FIREBASE : e.message,
        cota: ehCotaFirebase(e),
      };
    }

    if (resultado.sucesso) {
      window.fecharModal();
      window.mostrarToast?.("Caixa aberto com sucesso!", "success");
      const confirmado = await atualizarStatusCaixa(true);
      if (
        confirmado &&
        _sessaoCaixa?.id === resultado.id &&
        typeof aposAbrir === "function"
      )
        await aposAbrir();
    } else {
      const erroModal = document.getElementById("mAbrirCaixaErro");
      if (erroModal) {
        erroModal.hidden = false;
        erroModal.textContent =
          resultado.erro || "Não foi possível abrir o caixa.";
      }
      window.mostrarToast?.(
        resultado.erro || "Erro ao abrir o caixa. Tente novamente.",
        "error",
      );
      btn.disabled = !!resultado.cota;
      btn.textContent = resultado.cota
        ? "Cota do Firebase excedida"
        : "Abrir Caixa";
      if (resultado.cota) {
        _estadoSessaoCaixa = "cota";
        renderStatusCaixa();
      }
    }
  };
}

async function fecharCaixaFluxo() {
  if (!(await atualizarStatusCaixa(true))) return;
  if (!_sessaoCaixa) return;
  try {
    await fecharPdv(
      _sessaoCaixa.id,
      _dadosUsuario?.nome || _usuario.email,
      atualizarStatusCaixa,
    );
  } catch (e) {
    window.mostrarToast?.(e.message, "error");
  }
}

function modalAberto() {
  const backdrop = document.getElementById("modalBackdrop");
  return backdrop && backdrop.style.display === "flex";
}

function lerBufferNumero() {
  const raw = (document.getElementById("caixaTerminalInput")?.value || "")
    .trim()
    .replace(",", ".");
  const n = parseFloat(raw);
  return isNaN(n) ? null : n;
}

function limparBufferTerminal() {
  const el = document.getElementById("caixaTerminalInput");
  if (el) el.value = "";
}

function confirmarVendaPorEnter(e) {
  if (
    e.key !== "Enter" ||
    e.isComposing ||
    e.ctrlKey ||
    e.altKey ||
    e.metaKey ||
    e.shiftKey ||
    !modalAberto()
  )
    return;
  const confirmar = document.getElementById("btnConfirmarVendedor");
  if (!confirmar) return;
  const alvo = e.target;
  if (
    alvo?.closest?.(
      'select,textarea,[contenteditable="true"],#btnCancelarVendedor',
    )
  )
    return;
  const vendedor = alvo?.closest?.(".caixa-vendedor-opcao");
  if (vendedor && vendedor.dataset.uid !== _vendedorSelecionadoId) return;
  e.preventDefault();
  if (e.repeat || confirmar.disabled) return;
  confirmar.click();
}

function onTerminalKeydown(e) {
  if (modalAberto()) return; // não interferir com inputs de modal aberto

  if (e.key === "Enter") {
    e.preventDefault();
    executarAtalho("F", lerBufferNumero());
    limparBufferTerminal();
    return;
  }
  if (e.key === "Escape") {
    limparBufferTerminal();
    return;
  }
  // dígitos, ponto e vírgula seguem digitação normal no input
  if (
    /^[0-9.,]$/.test(e.key) ||
    e.key === "Backspace" ||
    e.key === "Delete" ||
    e.key === "ArrowLeft" ||
    e.key === "ArrowRight" ||
    e.key === "Tab"
  ) {
    return;
  }
  if (/^[a-zA-Z]$/.test(e.key)) {
    e.preventDefault();
    const letra = e.key.toUpperCase();
    const numero = lerBufferNumero();
    limparBufferTerminal();
    executarAtalho(letra, numero);
  } else {
    e.preventDefault();
  }
}

function executarAtalho(letra, numero) {
  switch (letra) {
    case "P":
      abrirModalBuscarProduto(numero && numero > 0 ? numero : 1);
      break;
    case "Q":
      abrirModalQuantidade();
      break;
    case "E":
      abrirModalEditarQuantidade(numero);
      break;
    case "D":
      abrirModalDeletarItem(numero);
      break;
    case "I":
      abrirModalDescontoItem(numero);
      break;
    case "C":
      confirmarCancelarCompra();
      break;
    case "T":
      document.getElementById("inputDescontoTotalValor")?.focus();
      break;
    case "A":
      document.getElementById("inputAcrescimoValor")?.focus();
      break;
    case "N":
      document.getElementById("inputCaixaCpfCnpj")?.focus();
      break;
    case "O":
      document.getElementById("inputCaixaObservacao")?.focus();
      break;
    case "H":
      abrirModalHistorico();
      break;
    case "L":
      limparBufferTerminal();
      break;
    case "F":
      iniciarFinalizacaoVenda();
      break;
    default:
      break;
  }
}

function setToggleTipo(campo, tipo) {
  if (campo === "desconto") {
    _descontoTotalTipo = tipo;
    document
      .getElementById("btnDescTotalTipoRS")
      ?.classList.toggle("caixa-toggle-btn--ativo", tipo === "RS");
    document
      .getElementById("btnDescTotalTipoPct")
      ?.classList.toggle("caixa-toggle-btn--ativo", tipo === "PCT");
  } else {
    _acrescimoTipo = tipo;
    document
      .getElementById("btnAcresTipoRS")
      ?.classList.toggle("caixa-toggle-btn--ativo", tipo === "RS");
    document
      .getElementById("btnAcresTipoPct")
      ?.classList.toggle("caixa-toggle-btn--ativo", tipo === "PCT");
  }
  renderResumo();
}

// ----------------------------------------------------------------
// Serviços Personalizados — cache + busca
// (o Caixa busca SOMENTE em Serviços Personalizados, não no
// estoque de produtos)
// ----------------------------------------------------------------
async function carregarProdutosCache(forcar = false) {
  const agora = Date.now();
  if (!forcar && _produtosCache && agora - _produtosCacheEm < 60000)
    return _produtosCache;
  try {
    const snapServicos = await getDocs(
      query(collection(db, COL_SERVICOS), orderBy("nome")),
    );
    _produtosCache = snapServicos.docs
      .map((d) => ({ ...d.data(), id: d.id, tipo: "servico" }))
      .filter((s) => s.ativo !== false); // só serviços ativos aparecem no Caixa
    _produtosCacheEm = agora;
  } catch (err) {
    console.error("Erro ao carregar serviços:", err);
    window.mostrarToast?.("Erro ao carregar serviços personalizados.", "error");
    _produtosCache = _produtosCache || [];
  }
  return _produtosCache;
}

function buscarProdutosLocal(termo) {
  const t = (termo || "").trim().toLowerCase();
  const lista = _produtosCache || [];
  if (!t) return lista.slice(0, 30);
  return lista
    .filter(
      (p) =>
        (p.nome || "").toLowerCase().includes(t) ||
        (p.codigo || "").toLowerCase() === t ||
        (p.codigoBarras || "").toLowerCase() === t ||
        (p.codigo || "").toLowerCase().includes(t) ||
        (p.categoria || "").toLowerCase().includes(t),
    )
    .slice(0, 30);
}

// ----------------------------------------------------------------
// Modal: buscar/adicionar produto (P)
// ----------------------------------------------------------------
async function abrirModalBuscarProduto(qtdInicial) {
  await carregarProdutosCache();

  const body = `
    <div class="field-label">Buscar por nome, código ou código de barras</div>
    <input type="text" class="field-input--plain" id="mCaixaBuscaProd" placeholder="Digite para buscar..." autocomplete="off" />
    <div class="caixa-lista-itens-modal" id="mCaixaListaProd" style="margin-top:12px"></div>
  `;
  window.abrirModal(
    "Buscar Produto",
    body,
    `<button class="btn-ghost" id="btnFecharBuscaProd">Fechar</button>`,
  );
  document.getElementById("btnFecharBuscaProd").onclick = () =>
    window.fecharModal();

  const renderLista = (termo) => {
    const resultados = buscarProdutosLocal(termo);
    const cont = document.getElementById("mCaixaListaProd");
    if (!cont) return;
    if (resultados.length === 0) {
      cont.innerHTML = `<p class="empty-cell" style="padding:12px 0">Nenhum produto encontrado.</p>`;
      return;
    }
    cont.innerHTML = resultados
      .map(
        (p) => `
      <div class="caixa-lista-item-linha">
        <div>
          <strong>${escHtml(p.nome || "—")}</strong>
          ${p.tipo === "servico" ? `<span class="caixa-tag-servico">Serviço</span>` : ""}
          <br/>
          <small>${escHtml(p.codigo || "s/ código")}${p.tipo === "produto" && p.estoque != null ? ` · Estoque: ${p.estoque}` : ""}</small>
        </div>
        <div class="caixa-preco-add-wrap">
          <span class="caixa-preco-add-prefixo">R$</span>
          <input type="number" min="0.01" step="0.01" class="field-input--plain caixa-preco-add-input"
                 data-preco-id="${escHtml(p.id)}" placeholder="0,00" autocomplete="off" />
          <button type="button" class="btn-primary" data-id="${escHtml(p.id)}">Adicionar</button>
        </div>
      </div>
    `,
      )
      .join("");
    cont.querySelectorAll("[data-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const produto = resultados.find((p) => p.id === btn.dataset.id);
        const inputPreco = cont.querySelector(
          `[data-preco-id="${btn.dataset.id}"]`,
        );
        const precoCustom = parseFloat(inputPreco?.value);
        if (isNaN(precoCustom) || precoCustom <= 0) {
          window.mostrarToast?.("Informe o valor cobrado neste item.", "error");
          inputPreco?.focus();
          return;
        }
        if (produto) {
          adicionarItem(produto, qtdInicial || 1, precoCustom);
          window.fecharModal();
        }
      });
    });
    // Enter no campo de preço já adiciona o item (fluxo rápido no balcão)
    cont.querySelectorAll(".caixa-preco-add-input").forEach((inp) => {
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          cont.querySelector(`[data-id="${inp.dataset.precoId}"]`)?.click();
        }
      });
    });
    // Foco automático no primeiro campo de preço quando há um único resultado
    if (resultados.length === 1)
      cont.querySelector(".caixa-preco-add-input")?.focus();
  };

  renderLista("");
  const inputBusca = document.getElementById("mCaixaBuscaProd");
  inputBusca?.addEventListener("input", () => renderLista(inputBusca.value));
  inputBusca?.focus();
}

function adicionarItem(produto, qtd, precoCustom) {
  qtd = Number(qtd) || 1;
  const unitario =
    precoCustom != null && !isNaN(precoCustom) && precoCustom >= 0
      ? precoCustom
      : Number(produto.preco) || 0;
  const tipo = produto.tipo === "servico" ? "servico" : "produto";
  if (tipo === "produto" && produto.estoque != null && produto.estoque <= 0) {
    window.mostrarToast?.(`"${produto.nome}" está sem estoque.`, "warning");
  }
  const existente = _itens.find(
    (i) => i.produtoId === produto.id && i.unitario === unitario,
  );
  if (existente) {
    existente.qtd += qtd;
    existente.total = calcularTotalItem(existente);
  } else {
    _itens.push({
      produtoId: produto.id,
      codigo: produto.codigo || produto.codigoBarras || produto.id,
      tipo,
      nome: produto.nome || "—",
      precoOriginal: Number(produto.preco) || 0,
      unitario: centavos(unitario) / 100,
      qtd,
      descontoValor: 0,
      total: unitario * qtd,
    });
  }
  renderTudo();
  window.mostrarToast?.(
    `${produto.nome} adicionado (${qtd}x).`,
    "success",
    2000,
  );
}

function calcularTotalItem(item) {
  const bruto = item.unitario * item.qtd;
  return Math.max(0, bruto - (item.descontoValor || 0));
}

function removerItem(idx) {
  if (idx < 0 || idx >= _itens.length) return;
  const removido = _itens.splice(idx, 1)[0];
  renderTudo();
  window.mostrarToast?.(
    `${removido?.nome || "Item"} removido.`,
    "warning",
    2000,
  );
}

// ----------------------------------------------------------------
// Modal: quantidade (Q) — define qtd. do último item adicionado
// ----------------------------------------------------------------
function abrirModalQuantidade() {
  if (_itens.length === 0) {
    window.mostrarToast?.(
      "Adicione um produto antes de definir a quantidade.",
      "warning",
    );
    return;
  }
  const ultimo = _itens[_itens.length - 1];
  const body = `
    <div class="field-label">Quantidade para "${escHtml(ultimo.nome)}"</div>
    <input type="number" min="0.01" step="0.01" class="field-input--plain" id="mCaixaQtd" value="${ultimo.qtd}" autocomplete="off" />
  `;
  window.abrirModal(
    "Definir Quantidade",
    body,
    `
    <button class="btn-ghost" id="btnCancQtd">Cancelar</button>
    <button class="btn-primary" id="btnOkQtd">Confirmar</button>
  `,
  );
  document.getElementById("btnCancQtd").onclick = () => window.fecharModal();
  document.getElementById("btnOkQtd").onclick = () => {
    const v = parseFloat(document.getElementById("mCaixaQtd").value);
    if (!v || v <= 0) {
      window.mostrarToast?.("Quantidade inválida.", "error");
      return;
    }
    ultimo.qtd = v;
    ultimo.total = calcularTotalItem(ultimo);
    renderTudo();
    window.fecharModal();
  };
  document.getElementById("mCaixaQtd")?.focus();
}

// ----------------------------------------------------------------
// Modal: editar quantidade de item específico (E)
// ----------------------------------------------------------------
function abrirModalEditarQuantidade(numeroItem) {
  if (_itens.length === 0) {
    window.mostrarToast?.("Não há itens na venda.", "warning");
    return;
  }
  if (numeroItem && _itens[numeroItem - 1]) {
    abrirEdicaoQtdItem(numeroItem - 1);
    return;
  }
  const body = `<div class="caixa-lista-itens-modal">${_itens
    .map(
      (it, idx) => `
    <div class="caixa-lista-item-linha">
      <div><strong>#${idx + 1} ${escHtml(it.nome)}</strong><br/><small>Qtd. atual: ${it.qtd}</small></div>
      <button type="button" class="btn-secondary" data-idx="${idx}">Editar</button>
    </div>`,
    )
    .join("")}</div>`;
  window.abrirModal(
    "Editar Quantidade — Selecione o item",
    body,
    `<button class="btn-ghost" id="btnFecharEditQtd">Fechar</button>`,
  );
  document.getElementById("btnFecharEditQtd").onclick = () =>
    window.fecharModal();
  document.querySelectorAll("#modalBody [data-idx]").forEach((btn) => {
    btn.addEventListener("click", () =>
      abrirEdicaoQtdItem(Number(btn.dataset.idx)),
    );
  });
}

function abrirEdicaoQtdItem(idx) {
  const item = _itens[idx];
  if (!item) return;
  const body = `
    <div class="field-label">Nova quantidade para "${escHtml(item.nome)}"</div>
    <input type="number" min="0.01" step="0.01" class="field-input--plain" id="mCaixaQtdEdit" value="${item.qtd}" autocomplete="off" />
  `;
  window.abrirModal(
    "Editar Quantidade",
    body,
    `
    <button class="btn-ghost" id="btnCancQtdEdit">Cancelar</button>
    <button class="btn-primary" id="btnOkQtdEdit">Salvar</button>
  `,
  );
  document.getElementById("btnCancQtdEdit").onclick = () =>
    window.fecharModal();
  document.getElementById("btnOkQtdEdit").onclick = () => {
    const v = parseFloat(document.getElementById("mCaixaQtdEdit").value);
    if (!v || v <= 0) {
      window.mostrarToast?.("Quantidade inválida.", "error");
      return;
    }
    item.qtd = v;
    item.total = calcularTotalItem(item);
    renderTudo();
    window.fecharModal();
  };
}

// ----------------------------------------------------------------
// Editar valor unitário de um item já adicionado (preço variável —
// ex: bolo, presente personalizado, produto sem preço fixo)
// ----------------------------------------------------------------
function abrirModalEditarPreco(idx) {
  const item = _itens[idx];
  if (!item) return;
  const precoOriginalInfo =
    item.precoOriginal != null && item.precoOriginal !== item.unitario
      ? `<small style="color:var(--gray-500)">Preço cadastrado: ${formatarMoeda(item.precoOriginal)}</small>`
      : "";
  const body = `
    <div class="field-label">Valor unitário para "${escHtml(item.nome)}"</div>
    <div class="caixa-toggle-input" style="max-width:220px">
      <span class="caixa-preco-add-prefixo" style="padding:0 10px;display:flex;align-items:center;background:var(--gray-100);font-size:var(--text-xs);font-weight:700;color:var(--gray-500)">R$</span>
      <input type="number" min="0" step="0.01" class="field-input--plain" id="mCaixaPrecoEdit" value="${item.unitario.toFixed(2)}" autocomplete="off" />
    </div>
    <div style="margin-top:6px">${precoOriginalInfo}</div>
  `;
  window.abrirModal(
    "Editar Valor Unitário",
    body,
    `
    <button class="btn-ghost" id="btnCancPrecoEdit">Cancelar</button>
    <button class="btn-primary" id="btnOkPrecoEdit">Salvar</button>
  `,
  );
  document.getElementById("btnCancPrecoEdit").onclick = () =>
    window.fecharModal();
  document.getElementById("btnOkPrecoEdit").onclick = () => {
    const v = parseFloat(document.getElementById("mCaixaPrecoEdit").value);
    if (isNaN(v) || v < 0) {
      window.mostrarToast?.("Valor inválido.", "error");
      return;
    }
    item.unitario = v;
    item.total = calcularTotalItem(item);
    renderTudo();
    window.fecharModal();
  };
  document.getElementById("mCaixaPrecoEdit")?.focus();
  document.getElementById("mCaixaPrecoEdit")?.select();
}

function abrirModalDeletarItem(numeroItem) {
  if (_itens.length === 0) {
    window.mostrarToast?.("Não há itens na venda.", "warning");
    return;
  }
  if (numeroItem && _itens[numeroItem - 1]) {
    removerItem(numeroItem - 1);
    return;
  }
  const body = `<div class="caixa-lista-itens-modal">${_itens
    .map(
      (it, idx) => `
    <div class="caixa-lista-item-linha">
      <div><strong>#${idx + 1} ${escHtml(it.nome)}</strong><br/><small>Qtd: ${it.qtd} · ${formatarMoeda(it.total)}</small></div>
      <button type="button" class="btn-ghost" style="color:#DC2626" data-idx="${idx}">Excluir</button>
    </div>`,
    )
    .join("")}</div>`;
  window.abrirModal(
    "Deletar Item — Selecione",
    body,
    `<button class="btn-ghost" id="btnFecharDelItem">Fechar</button>`,
  );
  document.getElementById("btnFecharDelItem").onclick = () =>
    window.fecharModal();
  document.querySelectorAll("#modalBody [data-idx]").forEach((btn) => {
    btn.addEventListener("click", () => {
      removerItem(Number(btn.dataset.idx));
      window.fecharModal();
    });
  });
}

// ----------------------------------------------------------------
// Modal: desconto por item (I)
// ----------------------------------------------------------------
function abrirModalDescontoItem(numeroItem) {
  if (_itens.length === 0) {
    window.mostrarToast?.("Não há itens na venda.", "warning");
    return;
  }
  if (numeroItem && _itens[numeroItem - 1]) {
    abrirEdicaoDescontoItem(numeroItem - 1);
    return;
  }
  const body = `<div class="caixa-lista-itens-modal">${_itens
    .map(
      (it, idx) => `
    <div class="caixa-lista-item-linha">
      <div><strong>#${idx + 1} ${escHtml(it.nome)}</strong><br/><small>Desconto atual: ${formatarMoeda(it.descontoValor || 0)}</small></div>
      <button type="button" class="btn-secondary" data-idx="${idx}">Dar Desconto</button>
    </div>`,
    )
    .join("")}</div>`;
  window.abrirModal(
    "Desconto no Item — Selecione",
    body,
    `<button class="btn-ghost" id="btnFecharDescItem">Fechar</button>`,
  );
  document.getElementById("btnFecharDescItem").onclick = () =>
    window.fecharModal();
  document.querySelectorAll("#modalBody [data-idx]").forEach((btn) => {
    btn.addEventListener("click", () =>
      abrirEdicaoDescontoItem(Number(btn.dataset.idx)),
    );
  });
}

function abrirEdicaoDescontoItem(idx) {
  const item = _itens[idx];
  if (!item) return;
  const body = `
    <div class="field-label">Desconto em R$ para "${escHtml(item.nome)}"</div>
    <input type="number" min="0" step="0.01" class="field-input--plain" id="mCaixaDescItem" value="${item.descontoValor || 0}" autocomplete="off" />
  `;
  window.abrirModal(
    "Desconto no Item",
    body,
    `
    <button class="btn-ghost" id="btnCancDescItem">Cancelar</button>
    <button class="btn-primary" id="btnOkDescItem">Salvar</button>
  `,
  );
  document.getElementById("btnCancDescItem").onclick = () =>
    window.fecharModal();
  document.getElementById("btnOkDescItem").onclick = () => {
    const v = parseFloat(document.getElementById("mCaixaDescItem").value) || 0;
    item.descontoValor =
      Math.min(centavos(item.unitario * item.qtd), centavos(Math.max(0, v))) /
      100;
    item.total = calcularTotalItem(item);
    renderTudo();
    window.fecharModal();
  };
}

// ----------------------------------------------------------------
// Cancelar compra (C) / Limpar tudo
// ----------------------------------------------------------------
function confirmarCancelarCompra() {
  if (_itens.length === 0) return;
  const body = `<p>Tem certeza que deseja cancelar a venda atual? Todos os itens e valores serão perdidos.</p>`;
  window.abrirModal(
    "Cancelar Compra",
    body,
    `
    <button class="btn-ghost" id="btnNaoCancComp">Voltar</button>
    <button class="btn-primary" style="background:#DC2626;border-color:#DC2626" id="btnSimCancComp">Sim, Cancelar</button>
  `,
  );
  document.getElementById("btnNaoCancComp").onclick = () =>
    window.fecharModal();
  document.getElementById("btnSimCancComp").onclick = () => {
    resetarTerminal();
    window.fecharModal();
    window.mostrarToast?.("Venda cancelada.", "warning");
  };
}

function confirmarLimparTudo() {
  confirmarCancelarCompra();
}

// ----------------------------------------------------------------
// Histórico (H) — últimas vendas
// ----------------------------------------------------------------
async function abrirModalHistorico() {
  try {
    await historicoVendasPdv();
  } catch (e) {
    window.mostrarToast?.(e.message, "error");
  }
}

// ----------------------------------------------------------------
// Cálculo e render
// ----------------------------------------------------------------
function calcularTotais() {
  const subtotalCentavos = _itens.reduce(
    (s, i) => s + centavos(i.unitario * i.qtd),
    0,
  );
  const descontoItensCentavos = _itens.reduce(
    (s, i) =>
      s +
      Math.min(centavos(i.descontoValor || 0), centavos(i.unitario * i.qtd)),
    0,
  );
  const base = Math.max(0, subtotalCentavos - descontoItensCentavos);
  const desconto = Math.min(
    base,
    _descontoTotalTipo === "PCT"
      ? Math.round((base * _descontoTotalValor) / 100)
      : centavos(_descontoTotalValor),
  );
  const extra =
    _acrescimoTipo === "PCT"
      ? Math.round((base * _acrescimoValor) / 100)
      : centavos(_acrescimoValor);
  return {
    subtotalBruto: subtotalCentavos / 100,
    descontoItens: descontoItensCentavos / 100,
    descontoTotal: desconto / 100,
    acrescimo: extra / 100,
    total: Math.max(0, base - desconto + extra) / 100,
  };
}

function renderTudo() {
  renderItens();
  renderResumo();
  atualizarTroco();
}

function renderItens() {
  const tbody = document.getElementById("tbodyCaixaItens");
  if (!tbody) return;
  if (_itens.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="empty-cell">Nenhum item na venda. Use o terminal para adicionar produtos.</td></tr>`;
    return;
  }
  tbody.innerHTML = _itens
    .map(
      (it, idx) => `
    <tr>
      <td>${idx + 1}</td>
      <td>${escHtml(it.nome)}</td>
      <td>${it.qtd}</td>
      <td>
        <button type="button" class="caixa-preco-editar" data-action="editar-preco" data-idx="${idx}" title="Clique para editar o valor unitário">
          ${formatarMoeda(it.unitario)}
        </button>
      </td>
      <td>${it.descontoValor ? formatarMoeda(it.descontoValor) : "—"}</td>
      <td class="col-right"><strong>${formatarMoeda(it.total)}</strong></td>
      <td class="col-center">
        <button type="button" class="caixa-item-remover" data-action="remover" data-idx="${idx}" title="Remover item">
          <svg viewBox="0 0 20 20" fill="currentColor" width="16" height="16"><path fill-rule="evenodd" d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z" clip-rule="evenodd"/></svg>
        </button>
      </td>
    </tr>
  `,
    )
    .join("");
}

function renderResumo() {
  const { subtotalBruto, descontoItens, descontoTotal, acrescimo, total } =
    calcularTotais();
  document.getElementById("caixaSubtotal").textContent =
    formatarMoeda(subtotalBruto);
  document.getElementById("caixaDescontoItens").textContent =
    formatarMoeda(descontoItens);
  document.getElementById("caixaDescontoTotal").textContent =
    formatarMoeda(descontoTotal);
  document.getElementById("caixaAcrescimo").textContent =
    formatarMoeda(acrescimo);
  document.getElementById("caixaTotal").textContent = formatarMoeda(total);
  atualizarTroco();
}

function atualizarTroco() {
  const { total } = calcularTotais();
  const recebidoRaw = (
    document.getElementById("inputValorRecebido")?.value || ""
  ).replace(",", ".");
  const recebido = parseFloat(recebidoRaw) || 0;
  const troco = Math.max(0, recebido - total);
  const elTroco = document.getElementById("caixaTroco");
  if (elTroco) elTroco.textContent = formatarMoeda(troco);
}

function resetarTerminal() {
  _vendaPersistenciaId = null;
  _itens = [];
  _descontoTotalTipo = "RS";
  _descontoTotalValor = 0;
  _acrescimoTipo = "RS";
  _acrescimoValor = 0;
  _cpfCnpj = "";
  _observacao = "";
  const inputDesc = document.getElementById("inputDescontoTotalValor");
  if (inputDesc) inputDesc.value = 0;
  const inputAcr = document.getElementById("inputAcrescimoValor");
  if (inputAcr) inputAcr.value = 0;
  const inputCpf = document.getElementById("inputCaixaCpfCnpj");
  if (inputCpf) inputCpf.value = "";
  const inputObs = document.getElementById("inputCaixaObservacao");
  if (inputObs) inputObs.value = "";
  for (const f of ["dinheiro", "pix", "debito", "credito", "outros"]) {
    const e = document.getElementById("pdvMisto_" + f);
    if (e) e.value = "";
  }
  const inputRec = document.getElementById("inputValorRecebido");
  if (inputRec) inputRec.value = "";
  setToggleTipo("desconto", "RS");
  setToggleTipo("acrescimo", "RS");
  limparBufferTerminal();
  renderTudo();
}

// ----------------------------------------------------------------
// Senha para lançar comissão — overlay próprio (não usa o modal
// global, pois isso destruiria o modal "Selecionar Vendedor" que
// já está aberto por baixo)
// ----------------------------------------------------------------
// ----------------------------------------------------------------
// Finalizar venda → modal Selecionar Vendedor (+ planilha comissão)
// ----------------------------------------------------------------
async function iniciarFinalizacaoVenda() {
  if (_preparandoFinalizacao) return;
  _preparandoFinalizacao = true;
  try {
    await prepararFinalizacaoVenda();
  } finally {
    _preparandoFinalizacao = false;
  }
}

async function prepararFinalizacaoVenda() {
  if (_itens.length === 0) {
    window.mostrarToast?.(
      "Adicione ao menos um item para finalizar a venda.",
      "warning",
    );
    return;
  }
  if (!(await atualizarStatusCaixa(true))) return;
  if (!_sessaoCaixa) {
    abrirCaixaFluxo(() => iniciarFinalizacaoVenda());
    return;
  }
  if (_sessaoCaixa.legado) {
    window.mostrarToast?.(
      "Encerre a sessão anterior em Fechar Caixa e abra uma nova sessão para vincular as vendas.",
      "warning",
    );
    return;
  }
  _sessaoFinalizacaoId = _sessaoCaixa.id;

  _vendedorSelecionadoId = null;
  _comissaoSelecionadaId = null;

  const [resUsuarios, resComissoes] = await Promise.all([
    listarVendedoresPdv(),
    listarComissoes({ atualizar: true }),
  ]);
  const vendedores = resUsuarios.sucesso
    ? resUsuarios.usuarios.filter((u) => temCargo(u, "vendedor"))
    : [];
  const planilhas = resComissoes.sucesso
    ? resComissoes.comissoes.filter((c) => c.ativaNoCaixa !== false)
    : [];

  if (vendedores.length === 0) {
    window.mostrarToast?.(
      'Nenhum vendedor cadastrado. Cadastre um usuário com cargo "Vendedor" em Administração.',
      "error",
    );
    return;
  }

  const listaVendedoresHTML = vendedores
    .map(
      (v) => `
    <button type="button" class="caixa-vendedor-opcao" data-uid="${escHtml(v.id)}">
      <span class="caixa-vendedor-avatar">${escHtml((v.nome || "?").charAt(0).toUpperCase())}</span>
      <span>
        <div class="caixa-vendedor-nome">${escHtml(v.nome || v.email || "—")}</div>
        <div class="caixa-vendedor-role">Vendedor</div>
      </span>
    </button>
  `,
    )
    .join("");

  const optsPlanilha =
    `<option value="">Não lançar comissão</option>` +
    planilhas
      .map(
        (c) => `<option value="${escHtml(c.id)}">${escHtml(c.titulo)}</option>`,
      )
      .join("");

  const body = `
    <div class="field-label">Vendedor responsável pela venda</div>
    <div class="caixa-vendedor-lista" id="mCaixaListaVendedores">${listaVendedoresHTML}</div>

    <div style="margin-top:16px">
      <label class="field-label" for="mCaixaSelectComissao">Planilha para registrar a venda (opcional)</label>
      <select class="field-input--plain" id="mCaixaSelectComissao" autocomplete="off">
        ${optsPlanilha}
      </select>
      <small style="color:var(--gray-500)">O registro será adicionado à planilha selecionada ao concluir a venda.</small>
    </div>

    <div id="mCaixaCampoCliente" style="margin-top:16px">
      <label class="field-label" for="mCaixaNomeCliente">Nome do cliente (opcional)</label>
      <input class="field-input--plain" type="text" id="mCaixaNomeCliente"
        placeholder="Nome do cliente no comprovante e na planilha" autocomplete="off" />
    </div>
  `;

  window.abrirModal(
    "Selecionar Vendedor",
    body,
    `
    <button class="btn-ghost" id="btnCancelarVendedor">Cancelar</button>
    <button class="btn-primary" id="btnConfirmarVendedor" disabled>Confirmar (Enter)</button>
  `,
  );

  const selectComissao = document.getElementById("mCaixaSelectComissao");
  const campoCliente = document.getElementById("mCaixaCampoCliente");

  selectComissao?.addEventListener("change", (e) => {
    const idEscolhido = e.target.value || null;

    if (!idEscolhido) {
      _comissaoSelecionadaId = null;
      campoCliente.style.display = "";
      return;
    }

    _comissaoSelecionadaId = idEscolhido;
    campoCliente.style.display = "";
  });

  document.getElementById("btnCancelarVendedor").onclick = () =>
    window.fecharModal();

  const btnConfirmar = document.getElementById("btnConfirmarVendedor");
  let confirmando = false;
  document
    .querySelectorAll("#mCaixaListaVendedores .caixa-vendedor-opcao")
    .forEach((btn) => {
      btn.addEventListener("click", () => {
        if (confirmando) return;
        document
          .querySelectorAll("#mCaixaListaVendedores .caixa-vendedor-opcao")
          .forEach((b) => b.classList.remove("caixa-vendedor-opcao--ativo"));
        btn.classList.add("caixa-vendedor-opcao--ativo");
        _vendedorSelecionadoId = btn.dataset.uid;
        btnConfirmar.disabled = false;
      });
    });

  btnConfirmar.onclick = async () => {
    if (confirmando) return;
    const vendedor = vendedores.find((v) => v.id === _vendedorSelecionadoId);
    if (!vendedor) return;
    const nomeCliente =
      document.getElementById("mCaixaNomeCliente")?.value.trim() || "";
    confirmando = true;
    btnConfirmar.disabled = true;
    btnConfirmar.textContent = "Finalizando...";
    try {
      await finalizarVenda(vendedor, nomeCliente);
    } catch (err) {
      console.error(err);
      window.mostrarToast?.(
        err.message || "Erro ao finalizar a venda. Tente novamente.",
        "error",
      );
      if (ehCotaFirebase(err)) {
        _estadoSessaoCaixa = "cota";
        renderStatusCaixa();
      }
      btnConfirmar.disabled = false;
      btnConfirmar.textContent = "Confirmar (Enter)";
      confirmando = false;
    }
  };
}

// ----------------------------------------------------------------
// Persistência: venda + registro de comissão
// ----------------------------------------------------------------
async function finalizarVenda(vendedor, nomeCliente = "") {
  if (!(await atualizarStatusCaixa(true)))
    throw Error(
      "Não foi possível confirmar o caixa. Os itens da venda foram preservados. Tente novamente após conferir a conexão e o acesso.",
    );
  if (!_sessaoCaixa || _sessaoCaixa.id !== _sessaoFinalizacaoId)
    throw Error(
      "O caixa foi fechado ou alterado em outra aba. Confira a sessão e inicie a finalização novamente. Os itens foram preservados.",
    );
  if (!_vendaPersistenciaId)
    _vendaPersistenciaId = doc(collection(db, COL_VENDAS)).id;
  const { subtotalBruto, descontoItens, descontoTotal, acrescimo, total } =
    calcularTotais();
  const formaPagamento =
    document.getElementById("selCaixaFormaPagto")?.value || "Dinheiro";
  const recebidoRaw = (
    document.getElementById("inputValorRecebido")?.value || ""
  ).replace(",", ".");
  const valorRecebido = parseFloat(recebidoRaw) || 0;
  const troco = Math.max(0, valorRecebido - total);
  const numeroVenda = _contadorVenda++;

  const vendaDoc = {
    sessaoId: _sessaoFinalizacaoId,
    clienteNome: nomeCliente,
    numero: numeroVenda,
    itens: _itens.map((i) => ({
      codigo: i.codigo || i.produtoId,
      produtoId: i.produtoId,
      tipo: i.tipo || "produto",
      nome: i.nome,
      qtd: i.qtd,
      unitario: i.unitario,
      precoOriginal: i.precoOriginal ?? i.unitario,
      descontoValor: i.descontoValor || 0,
      total: i.total,
    })),
    subtotal: subtotalBruto,
    descontoItens,
    descontoTotal,
    acrescimo,
    total,
    formaPagamento,
    valorRecebido,
    troco,
    cpfCnpj: _cpfCnpj || "",
    observacao: _observacao || "",
    vendedorId: vendedor.id,
    vendedorNome: vendedor.nome || vendedor.email || "—",
    comissaoId: _comissaoSelecionadaId || null,
    operadorUid: _usuario?.uid || null,
    operadorNome: _dadosUsuario?.nome || _usuario?.email || "—",
    criadoEm: serverTimestamp(),
  };

  if (formaPagamento === "Misto")
    vendaDoc.pagamentos = Object.fromEntries(
      ["dinheiro", "pix", "debito", "credito", "outros", "fiado"].map((f) => [
        f,
        f === "fiado"
          ? 0
          : centavos(document.getElementById("pdvMisto_" + f)?.value || 0),
      ]),
    );
  const recebido = document.getElementById("inputValorRecebido")?.value.trim();
  vendaDoc.recebidoCentavos = recebido ? centavos(recebido) : centavos(total);
  const vendaRef = await salvarVendaComComissao(vendaDoc, _vendaPersistenciaId);

  window.mostrarToast?.("Venda finalizada e registros salvos.", "success");
  resetarTerminal();
  // Os serviços não têm estoque no PDV; a venda não exige reler o catálogo.
  window.fecharModal();
  try {
    await mostrarComprovante(vendaRef.id, true);
  } catch (e) {
    window.mostrarToast?.(
      "Venda salva. O comprovante pode ser acessado no histórico. " + e.message,
      "warning",
    );
  }
  document.getElementById("caixaTerminalInput")?.focus();
}

async function listarVendedoresPdv() {
  if (temCargo(_dadosUsuario, "admin")) return listarUsuarios();
  try {
    const resultados = await Promise.all([
      getDocs(
        query(
          collection(db, "usuarios"),
          where("roles", "array-contains", "vendedor"),
        ),
      ),
      getDocs(
        query(collection(db, "usuarios"), where("role", "==", "vendedor")),
      ),
    ]);
    const usuarios = new Map();
    for (const r of resultados)
      for (const d of r.docs) usuarios.set(d.id, { ...d.data(), id: d.id });
    return { sucesso: true, usuarios: [...usuarios.values()] };
  } catch (e) {
    return { sucesso: false, erro: e.message };
  }
}
