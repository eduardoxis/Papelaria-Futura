import {
  iniciarPdvUi,
  iniciarHistoricoCaixas,
  mostrarComprovante,
  acaoVendaPdv,
} from "./pdv-ui.js";
import {
  iniciarVendasComissoes,
  abrirPainelComissoes,
  fecharPainelComissoes,
} from "./vendas-comissoes.js";
import { coletarBackup, COLECOES_INATIVAS } from "./backup.js";
// ============================================================
// admin.js — Painel Administrativo (somente admin)
// ============================================================

import {
  listarUsuarios,
  salvarUsuario,
  excluirUsuarioFirestore,
  salvarSenhaCotacao,
  senhaCotacaoExiste,
  listarCotacoes,
  listarVendas,
} from "./database.js";
import { escHtml } from "./index.js";
import {
  formatarData,
  formatarDataHora,
  formatarMoeda,
  listarVendasEntre,
} from "./database.js";
import {
  buscarConfigComissaoCriador,
  salvarConfigComissaoCriador,
  listarCotacoesAprovadas,
  marcarComissaoCriadorPaga,
  marcarCotacaoPagaLoja,
  buscarConfigLembreteCotacao,
  salvarConfigLembreteCotacao,
  exportarExcel,
  buscarUltimoBackup,
  salvarUltimoBackup,
} from "./database.js";
import { cargosDoUsuario, temCargo, criarContaUsuario } from "./auth.js";
import { withLoading } from "./loading.js";
import {
  collection,
  collectionGroup,
  getDocs,
  getDocsFromServer,
  query,
  where,
  orderBy,
  limit,
  startAfter,
  documentId,
} from "./operacoes-banco.js";
import { db } from "./firebase-config.js";
import { criarPaginador, montarPaginacao } from "./paginacao.js";
const paginasUsuarios = criarPaginador();
import { gerarPdfFechamentoCaixa, gerarPdfComissaoCriador } from "./pdf.js";

let _dadosUsuario = null;
let _painelAdminAtual = "usuarios";

// Paginação do Histórico de Alterações
const paginasVendas = criarPaginador();
const paginasHistorico = criarPaginador();

export function iniciarAdmin(usuario, dadosUsuario) {
  _dadosUsuario = dadosUsuario;
  iniciarPdvUi(dadosUsuario);
  document
    .getElementById("tbodyVendas")
    ?.addEventListener("click", (evento) => {
      const botao = evento.target.closest("[data-pdv-acao]");
      if (!botao) return;
      const { venda, pdvAcao } = botao.dataset;
      const registro = _todasVendasCache.find((item) => item.id === venda);
      acaoVendaPdv(venda, pdvAcao, registro).catch((erro) =>
        window.mostrarToast?.(erro.message, "error"),
      );
    });

  iniciarVendasComissoes(usuario, dadosUsuario);

  // Só carrega se for admin
  document.addEventListener("navegacao", (e) => {
    if (e.detail.page === "admin") {
      if (!temCargo(_dadosUsuario, "admin")) {
        window.navegar?.("dashboard");
        window.mostrarToast?.("Acesso restrito a administradores.", "error");
        return;
      }
      trocarPainelAdmin(_painelAdminAtual);
    }
  });

  // Botão novo usuário
  document
    .getElementById("btnNovoUsuario")
    ?.addEventListener("click", abrirModalNovoUsuario);

  // Lembrete de Cotações — salvar prazo configurável
  document
    .getElementById("btnSalvarDiasLembreteCotacao")
    ?.addEventListener("click", salvarDiasLembreteCotacao);

  // Backup
  document
    .getElementById("btnGerarBackup")
    ?.addEventListener("click", gerarBackupCompleto);

  // Menu de seções (Usuários / Senha Cotação / Histórico / Vendas)
  document.querySelectorAll(".admin-menu-item").forEach((btn) => {
    btn.addEventListener("click", () =>
      trocarPainelAdmin(btn.dataset.adminPanel),
    );
  });

  // Histórico de alterações
  document
    .getElementById("btnBuscarHistorico")
    ?.addEventListener("click", () => {
      const termo = document
        .getElementById("filtroBuscaHistorico")
        .value.trim();
      carregarHistoricoCotacoes(termo);
    });
  document
    .getElementById("btnLimparBuscaHistorico")
    ?.addEventListener("click", () => {
      document.getElementById("filtroBuscaHistorico").value = "";
      carregarHistoricoCotacoes();
    });
  document
    .getElementById("filtroBuscaHistorico")
    ?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") carregarHistoricoCotacoes(e.target.value.trim());
    });

  // Event delegation da tabela de histórico
  document
    .getElementById("tbodyHistoricoCotacoes")
    ?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action='ver-historico']");
      if (!btn) return;
      const { cliente, historico } = btn.dataset;
      abrirModalHistorico(cliente, JSON.parse(historico));
    });

  // Vendas Realizadas
  document.getElementById("btnBuscarVendas")?.addEventListener("click", () => {
    const termo = document.getElementById("filtroBuscaVendas").value.trim();
    carregarVendas(termo);
  });
  document
    .getElementById("btnLimparBuscaVendas")
    ?.addEventListener("click", () => {
      document.getElementById("filtroBuscaVendas").value = "";
      carregarVendas();
    });
  document
    .getElementById("filtroBuscaVendas")
    ?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") carregarVendas(e.target.value.trim());
    });

  // Relatório por dia (calendário)
  document
    .getElementById("btnGerarRelatorioDia")
    ?.addEventListener("click", gerarRelatorioDoDia);

  // Comissão por Cotação Ganhada
  document
    .getElementById("btnSalvarPercentualComissaoCriador")
    ?.addEventListener("click", salvarPercentualComissaoCriador);
  document
    .getElementById("btnBuscarComissaoCriador")
    ?.addEventListener("click", () => {
      const termo = document
        .getElementById("filtroBuscaComissaoCriador")
        .value.trim();
      renderTabelaComissaoCriador(termo);
    });
  document
    .getElementById("btnLimparBuscaComissaoCriador")
    ?.addEventListener("click", () => {
      document.getElementById("filtroBuscaComissaoCriador").value = "";
      renderTabelaComissaoCriador();
    });
  document
    .getElementById("filtroBuscaComissaoCriador")
    ?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") renderTabelaComissaoCriador(e.target.value.trim());
    });
  document
    .getElementById("tbodyComissaoCriador")
    ?.addEventListener("click", (e) => {
      const btnPagamento = e.target.closest(
        "[data-action='alternar-pagamento']",
      );
      if (btnPagamento) {
        alternarPagamentoComissao(
          btnPagamento.dataset.id,
          btnPagamento.dataset.pago === "true",
        );
        return;
      }
      const btnPagoLoja = e.target.closest(
        "[data-action='alternar-pago-loja']",
      );
      if (btnPagoLoja) {
        alternarPagoLoja(
          btnPagoLoja.dataset.id,
          btnPagoLoja.dataset.pago === "true",
        );
      }
    });
  document.getElementById("ccgStatusTabs")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-status]");
    if (!btn) return;
    _ccgFiltroStatus = btn.dataset.status;
    document.querySelectorAll("#ccgStatusTabs [data-status]").forEach((b) => {
      b.classList.toggle("caixa-relatorio-tab--ativa", b === btn);
    });
    renderTabelaComissaoCriador(
      document.getElementById("filtroBuscaComissaoCriador")?.value.trim(),
    );
  });
  document
    .getElementById("btnExportarComissaoCriadorPDF")
    ?.addEventListener("click", () => {
      exportarComissaoCriador("pdf");
    });
  document
    .getElementById("btnExportarComissaoPendentePDF")
    ?.addEventListener("click", exportarComissoesPendentesPDF);
  document
    .getElementById("btnExportarComissaoCriadorExcel")
    ?.addEventListener("click", () => {
      exportarComissaoCriador("excel");
    });
  document
    .getElementById("btnAtualizarDashboardComissao")
    ?.addEventListener("click", () => {
      carregarDashboardComissao(true);
    });
}

// ================================================================
// LISTAR USUÁRIOS
// ================================================================
async function carregarUsuarios(estado = null) {
  const tbody = document.getElementById("tbodyUsuarios");
  tbody.innerHTML = `<tr><td colspan="5" class="loading-cell">Carregando usuários...</td></tr>`;

  let resultado;
  try {
    if (!estado?.itens)
      estado = await paginasUsuarios.iniciar(
        query(collection(db, "usuarios"), orderBy(documentId())),
      );
    resultado = { sucesso: true, usuarios: estado.itens };
    montarPaginacao(tbody, estado, async (delta) =>
      carregarUsuarios(delta ? await paginasUsuarios.mover(delta) : null),
    );
  } catch (e) {
    resultado = { sucesso: false, erro: e.message };
  }

  if (!resultado.sucesso) {
    tbody.innerHTML = `<tr><td colspan="5" class="loading-cell">Erro ao carregar usuários.</td></tr>`;
    return;
  }

  const { usuarios } = resultado;

  if (usuarios.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" class="empty-cell">Nenhum usuário cadastrado.</td></tr>`;
    return;
  }

  tbody.innerHTML = usuarios
    .map(
      (u) => `
    <tr>
      <td>
        <div style="display:flex;align-items:center;gap:10px">
          <div style="width:34px;height:34px;border-radius:50%;background:var(--blue-100);
            color:var(--blue-700);display:flex;align-items:center;justify-content:center;
            font-weight:700;font-size:13px;flex-shrink:0">
            ${escHtml((u.nome || u.email || "?").charAt(0).toUpperCase())}
          </div>
          <strong>${escHtml(u.nome || "Sem nome")}</strong>
        </div>
      </td>
      <td>${escHtml(u.email || "—")}</td>
      <td>${roleBadge(u)}</td>
      <td>${formatarData(u.ultimoAcesso)}</td>
      <td class="col-right">
        <div style="display:flex;gap:5px;justify-content:flex-end">
          <button class="btn-action btn-action--edit" onclick="window.editarUsuarioById('${u.id}')">
            <svg viewBox="0 0 20 20" fill="currentColor"><path d="M13.586 3.586a2 2 0 112.828 2.828l-.793.793-2.828-2.828.793-.793zM11.379 5.793L3 14.172V17h2.828l8.38-8.379-2.83-2.828z"/></svg>
            Editar
          </button>
          <button class="btn-action btn-action--delete" onclick="window.excluirUsuarioById('${u.id}', '${escHtml(u.nome || u.email || "")}')">
            <svg viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z" clip-rule="evenodd"/></svg>
            Excluir
          </button>
        </div>
      </td>
    </tr>
  `,
    )
    .join("");

  // Expor globalmente
  window.editarUsuarioById = (id) => {
    const u = resultado.usuarios.find((u) => u.id === id);
    if (u) abrirModalEditarUsuario(u);
  };

  window.excluirUsuarioById = (id, nome) => confirmarExclusaoUsuario(id, nome);
}

// ================================================================
// CRIAR USUÁRIO
// ================================================================
function abrirModalNovoUsuario() {
  window.abrirModal?.(
    "Novo Usuário",
    `<div class="form-usuario">
      <div class="field">
        <label class="field-label" for="novoNome">Nome completo *</label>
        <input class="field-input--plain" type="text" id="novoNome" placeholder="Nome do usuário" autocomplete="off" />
      </div>
      <div class="field">
        <label class="field-label" for="novoEmail">E-mail *</label>
        <input class="field-input--plain" type="email" id="novoEmail" placeholder="email@exemplo.com" autocomplete="off" />
      </div>
      <div class="field">
        <label class="field-label" for="novaSenha">Senha provisória *</label>
        <input class="field-input--plain" type="password" id="novaSenha" placeholder="Mínimo 6 caracteres" autocomplete="new-password" />
      </div>
      <div class="field">
        <span class="field-label" id="novoUsuarioCargosLabel">Cargos * <span style="font-weight:400;color:var(--gray-500)">(pode marcar mais de um)</span></span>
        <div class="form-usuario-cargos" role="group" aria-labelledby="novoUsuarioCargosLabel">
          <label class="checkbox-cargo">
            <input type="checkbox" name="novoCargo" value="user" checked /> Usuário
          </label>
          <label class="checkbox-cargo">
            <input type="checkbox" name="novoCargo" value="vendedor" /> Vendedor
          </label>
          <label class="checkbox-cargo">
            <input type="checkbox" name="novoCargo" value="operador_caixa" /> Operador de caixa</label><label class="checkbox-cargo"><input type="checkbox" name="novoCargo" value="operador_os" /> Operador de OS</label><label class="checkbox-cargo"><input type="checkbox" name="novoCargo" value="painel_os" /> Painel de OS (somente exibição)</label><label class="checkbox-cargo"><input type="checkbox" name="novoCargo" value="gestor_escalas" /> Gestor de escalas</label><label class="checkbox-cargo"><input type="checkbox" name="novoCargo" value="admin" /> Administrador
          </label>
        </div>
      </div>
      <div id="erroNovoUsuario" style="color:#991B1B;font-size:13px;background:#FEF2F2;
        padding:10px;border-radius:8px;display:none;border:1px solid #FECACA"></div>
    </div>`,
    `<button class="btn-ghost" onclick="window.fecharModal()">Cancelar</button>
     <button class="btn-primary" id="btnConfirmarNovoUsuario">Criar Usuário</button>`,
  );

  document
    .getElementById("btnConfirmarNovoUsuario")
    ?.addEventListener("click", criarNovoUsuario);
}

async function criarNovoUsuario() {
  if (document.getElementById("btnConfirmarNovoUsuario")?.disabled) return;
  const nome = document.getElementById("novoNome")?.value.trim();
  const email = document.getElementById("novoEmail")?.value.trim();
  const senha = document.getElementById("novaSenha")?.value;
  const roles = Array.from(
    document.querySelectorAll('input[name="novoCargo"]:checked'),
  ).map((el) => el.value);
  const erroEl = document.getElementById("erroNovoUsuario");

  erroEl.style.display = "none";

  if (!nome || !email || !senha) {
    erroEl.textContent = "Preencha todos os campos obrigatórios.";
    erroEl.style.display = "block";
    return;
  }

  if (roles.length === 0) {
    erroEl.textContent = "Selecione ao menos um cargo.";
    erroEl.style.display = "block";
    return;
  }

  const btn = document.getElementById("btnConfirmarNovoUsuario");
  btn.disabled = true;
  btn.textContent = "Criando...";

  try {
    // Reutiliza a conta já criada se somente a gravação do perfil precisar de nova tentativa.
    const uid =
      btn.dataset.uidCriado ||
      (
        await withLoading(
          () => criarContaUsuario(email, senha),
          "Criando usuário",
        )
      ).uid;
    btn.dataset.uidCriado = uid;
    document.getElementById("novoEmail").readOnly = true;
    document.getElementById("novaSenha").readOnly = true;

    // Salvar no Firestore
    const resultado = await salvarUsuario(uid, {
      nome,
      email,
      roles,
      role: roles[0],
      uid,
    });
    if (!resultado.sucesso)
      throw Object.assign(
        new Error(
          "A conta foi criada, mas o perfil não foi salvo. Confira a conexão e clique novamente em Criar Usuário para concluir.",
        ),
        { mensagemUsuario: true },
      );

    window.fecharModal?.();
    window.mostrarToast?.(`Usuário "${nome}" criado com sucesso!`, "success");
    carregarUsuarios();
  } catch (err) {
    erroEl.textContent = err.mensagemUsuario
      ? err.message
      : traduzirErro(err.code);
    erroEl.style.display = "block";
    btn.disabled = false;
    btn.textContent = "Criar Usuário";
  }
}

// ================================================================
// EDITAR USUÁRIO
// ================================================================
function abrirModalEditarUsuario(usuario) {
  const cargosAtuais = cargosDoUsuario(usuario);
  window.abrirModal?.(
    "Editar Usuário",
    `<div class="form-usuario">
      <div class="field">
        <label class="field-label" for="editNome">Nome completo</label>
        <input class="field-input--plain" type="text" id="editNome" value="${escHtml(usuario.nome || "")}" autocomplete="off" />
      </div>
      <div class="field">
        <label class="field-label" for="editEmail">E-mail</label>
        <input class="field-input--plain" type="email" id="editEmail" value="${escHtml(usuario.email || "")}" disabled
          style="opacity:0.6;cursor:not-allowed" autocomplete="off" />
      </div>
      <div class="field">
        <span class="field-label" id="editUsuarioCargosLabel">Cargos <span style="font-weight:400;color:var(--gray-500)">(pode marcar mais de um)</span></span>
        <div class="form-usuario-cargos" role="group" aria-labelledby="editUsuarioCargosLabel">
          <label class="checkbox-cargo">
            <input type="checkbox" name="editCargo" value="user" ${cargosAtuais.includes("user") ? "checked" : ""} /> Usuário
          </label>
          <label class="checkbox-cargo">
            <input type="checkbox" name="editCargo" value="vendedor" ${cargosAtuais.includes("vendedor") ? "checked" : ""} /> Vendedor
          </label>
          <label class="checkbox-cargo">
            <input type="checkbox" name="editCargo" value="operador_caixa" ${cargosAtuais.includes("operador_caixa") ? "checked" : ""} /> Operador de caixa</label><label class="checkbox-cargo"><input type="checkbox" name="editCargo" value="operador_os" ${cargosAtuais.includes("operador_os") ? "checked" : ""} /> Operador de OS</label><label class="checkbox-cargo"><input type="checkbox" name="editCargo" value="painel_os" ${cargosAtuais.includes("painel_os") ? "checked" : ""} /> Painel de OS (somente exibição)</label><label class="checkbox-cargo"><input type="checkbox" name="editCargo" value="gestor_escalas" ${cargosAtuais.includes("gestor_escalas") ? "checked" : ""} /> Gestor de escalas</label><label class="checkbox-cargo"><input type="checkbox" name="editCargo" value="admin" ${cargosAtuais.includes("admin") ? "checked" : ""} /> Administrador
          </label>
        </div>
      </div>
      <div id="erroEditarUsuario" style="color:#991B1B;font-size:13px;background:#FEF2F2;
        padding:10px;border-radius:8px;display:none;border:1px solid #FECACA"></div>
    </div>`,
    `<button class="btn-ghost" onclick="window.fecharModal()">Cancelar</button>
     <button class="btn-primary" id="btnConfirmarEdicao">Salvar Alterações</button>`,
  );

  document
    .getElementById("btnConfirmarEdicao")
    ?.addEventListener("click", async () => {
      const nome = document.getElementById("editNome")?.value.trim();
      const roles = Array.from(
        document.querySelectorAll('input[name="editCargo"]:checked'),
      ).map((el) => el.value);
      const erroEl = document.getElementById("erroEditarUsuario");

      if (!nome) {
        erroEl.textContent = "Informe o nome do usuário.";
        erroEl.style.display = "block";
        return;
      }

      if (roles.length === 0) {
        erroEl.textContent = "Selecione ao menos um cargo.";
        erroEl.style.display = "block";
        return;
      }

      const btn = document.getElementById("btnConfirmarEdicao");
      btn.disabled = true;
      btn.textContent = "Salvando...";

      const resultado = await salvarUsuario(usuario.id, {
        nome,
        roles,
        role: roles[0],
      });

      if (resultado.sucesso) {
        window.fecharModal?.();
        window.mostrarToast?.("Usuário atualizado com sucesso!", "success");
        carregarUsuarios();
      } else {
        erroEl.textContent = "Erro ao salvar: " + resultado.erro;
        erroEl.style.display = "block";
        btn.disabled = false;
        btn.textContent = "Salvar Alterações";
      }
    });
}

// ================================================================
// EXCLUIR USUÁRIO
// ================================================================
function confirmarExclusaoUsuario(id, nome) {
  window.abrirModal?.(
    "Excluir Usuário",
    `<div class="delete-warning">
      <strong>⚠ Atenção!</strong>
      Você está prestes a remover o usuário <strong>${escHtml(nome)}</strong> do Firestore.<br><br>
      <em>Nota: Para revogar acesso completamente, remova também o usuário no Firebase Authentication Console.</em>
    </div>`,
    `<button class="btn-ghost" onclick="window.fecharModal()">Cancelar</button>
     <button class="btn-danger" id="confirmarExcluirUser">Excluir Usuário</button>`,
  );

  document
    .getElementById("confirmarExcluirUser")
    ?.addEventListener("click", async () => {
      const resultado = await excluirUsuarioFirestore(id);
      window.fecharModal?.();

      if (resultado.sucesso) {
        window.mostrarToast?.("Usuário removido do sistema.", "success");
        carregarUsuarios();
      } else {
        window.mostrarToast?.("Erro ao excluir: " + resultado.erro, "error");
      }
    });
}

// ================================================================
// MENU DE SEÇÕES DA ADMINISTRAÇÃO
// ================================================================
const PAINEIS_ADMIN = {
  usuarios: "adminPanelUsuarios",
  dashboardVendas: "adminPanelDashboardVendas",
  senha: "adminPanelSenha",
  historico: "adminPanelHistorico",
  vendas: "adminPanelVendas",
  comissaoCriador: "adminPanelComissaoCriador",
  dashboardComissao: "adminPanelDashboardComissao",
  vendasComissoes: "adminPanelVendasComissoes",
  historicoCaixas: "adminPanelHistoricoCaixas",
  backup: "adminPanelBackup",
};

const TITULOS_ADMIN = {
  usuarios: "Usuários do Sistema",
  senha: "Senha Cotação",
  historico: "Histórico de Alterações",
  vendas: "Vendas Realizadas",
  dashboardVendas: "Dashboard de Vendas",
  comissaoCriador: "Comissão por Cotação Ganhada",
  dashboardComissao: "Dashboard de Comissões",
  vendasComissoes: "Vendas e Comissões",
  historicoCaixas: "Histórico de Caixas",
  backup: "Backup",
};

function trocarPainelAdmin(painelId) {
  _painelAdminAtual = painelId;
  if (painelId === "usuarios") carregarUsuarios();
  if (painelId === "senha") {
    carregarCardSenhaCotacao();
    carregarConfigLembreteCotacao();
  }
  if (painelId === "historico") carregarHistoricoCotacoes();
  if (painelId === "vendas") carregarVendas();
  if (painelId === "backup") carregarStatusBackup();
  if (painelId === "historicoCaixas")
    iniciarHistoricoCaixas().catch((e) =>
      window.mostrarToast?.(e.message, "error"),
    );
  if (painelId === "vendasComissoes") abrirPainelComissoes();
  else fecharPainelComissoes();
  document.querySelectorAll(".admin-menu-item").forEach((btn) => {
    btn.classList.toggle(
      "admin-menu-item--ativo",
      btn.dataset.adminPanel === painelId,
    );
  });
  Object.entries(PAINEIS_ADMIN).forEach(([chave, elId]) => {
    document
      .getElementById(elId)
      ?.classList.toggle("admin-panel--ativo", chave === painelId);
  });
  const tituloEl = document.getElementById("adminPanelAtualTitulo");
  if (tituloEl) tituloEl.textContent = TITULOS_ADMIN[painelId] || "";
  // Botão "Novo Usuário" só aparece na seção de Usuários
  const btnNovo = document.getElementById("btnNovoUsuario");
  if (btnNovo) btnNovo.style.display = painelId === "usuarios" ? "" : "none";

  if (painelId === "dashboardVendas" && !_dashboardVendasCarregado) {
    _dashboardVendasCarregado = true;
    carregarDashboardVendas();
  }

  if (painelId === "comissaoCriador" && !_comissaoCriadorCarregado) {
    _comissaoCriadorCarregado = true;
    carregarComissaoCriador();
  }

  if (painelId === "dashboardComissao") {
    carregarDashboardComissao();
  }
}

// ================================================================
// UTILITÁRIOS
// ================================================================
function roleBadge(usuario) {
  const cargos = cargosDoUsuario(usuario);
  const rotulos = {
    admin: "Administrador",
    gestor_escalas: "Gestor de escalas",
    vendedor: "Vendedor",
    operador_caixa: "Operador de caixa",
    operador_os: "Operador de OS",
    painel_os: "Painel de OS",
    user: "Usuário",
  };
  const classes = {
    admin: "role-badge--admin",
    vendedor: "role-badge--vendedor",
    user: "role-badge--user",
  };
  return cargos
    .map(
      (c) =>
        `<span class="role-badge ${classes[c] || "role-badge--user"}">${rotulos[c] || c}</span>`,
    )
    .join(" ");
}

function traduzirErro(codigo) {
  const erros = {
    "auth/email-already-in-use": "E-mail já cadastrado.",
    "auth/invalid-email": "E-mail inválido.",
    "auth/weak-password": "Senha fraca. Use ao menos 6 caracteres.",
    "auth/operation-not-allowed": "Operação não permitida.",
  };
  return erros[codigo] || "Erro inesperado. Tente novamente.";
}

// ================================================================
// SENHA COTAÇÃO
// ================================================================
async function carregarConfigLembreteCotacao() {
  const input = document.getElementById("inputDiasLembreteCotacao");
  if (!input) return;
  const resultado = await buscarConfigLembreteCotacao();
  input.value = resultado.dias || 4;
}

async function salvarDiasLembreteCotacao() {
  const input = document.getElementById("inputDiasLembreteCotacao");
  const valor = parseInt(input?.value, 10);

  if (isNaN(valor) || valor < 1) {
    window.mostrarToast?.(
      "Informe um número de dias válido (mínimo 1).",
      "warning",
    );
    return;
  }

  const btn = document.getElementById("btnSalvarDiasLembreteCotacao");
  btn.disabled = true;
  btn.textContent = "Salvando...";

  const resultado = await salvarConfigLembreteCotacao(valor);

  btn.disabled = false;
  btn.textContent = "Salvar";

  if (resultado.sucesso) {
    window.mostrarToast?.("Prazo do lembrete salvo com sucesso!", "success");
  } else {
    window.mostrarToast?.("Erro ao salvar. Tente novamente.", "error");
  }
}

// ================================================================
// BACKUP
// ================================================================
async function carregarStatusBackup() {
  const elData = document.getElementById("backupUltimaData");
  const elAviso = document.getElementById("backupAviso");
  if (!elData) return;

  const resultado = await buscarUltimoBackup();
  if (!resultado.sucesso || !resultado.data) {
    elData.textContent = "Nenhum backup gerado ainda";
    if (elAviso) elAviso.style.display = "block";
    return;
  }

  const data = resultado.data.toDate
    ? resultado.data.toDate()
    : new Date(resultado.data);
  const dias = Math.floor((Date.now() - data.getTime()) / 86400000);
  elData.textContent = `${formatarDataHora(resultado.data)} (${dias === 0 ? "hoje" : `há ${dias} dia${dias > 1 ? "s" : ""}`})`;

  if (elAviso) elAviso.style.display = dias >= 7 ? "block" : "none";
  if (dias >= 7) {
    window.mostrarToast?.(
      `Já faz ${dias} dias desde o último backup. Considere baixar um novo em Administração → Backup.`,
      "warning",
      7000,
    );
  }
}

async function buscarColecaoCompletaBackup(caminho, grupo = false) {
  const registros = [];
  let cursor = null;
  while (true) {
    const restricoes = [orderBy(documentId()), limit(500)];
    if (!grupo && caminho === "config") {
      restricoes.push(where(documentId(), "!=", "prom_metas"));
    }
    if (cursor) restricoes.push(startAfter(cursor));
    const origem = grupo
      ? collectionGroup(db, caminho)
      : collection(db, caminho);
    // Não aceita cache offline como se fosse uma cópia completa do servidor.
    const pagina = await getDocsFromServer(query(origem, ...restricoes));
    registros.push(
      ...pagina.docs.map((d) => ({
        id: d.id,
        path: d.ref.path,
        dados: d.data(),
      })),
    );
    if (pagina.docs.length < 500) return registros;
    cursor = pagina.docs[pagina.docs.length - 1];
  }
}

async function gerarBackupCompleto() {
  const btn = document.getElementById("btnGerarBackup");
  if (!btn || btn.disabled) return;
  if (!temCargo(_dadosUsuario, "admin")) return;
  const textoOriginal = btn.innerHTML;
  btn.disabled = true;
  let baixado = false;
  try {
    const backup = await coletarBackup({
      excluirColecoes: COLECOES_INATIVAS,
      lerColecao: (caminho) => buscarColecaoCompletaBackup(caminho),
      lerGrupo: (nome) => buscarColecaoCompletaBackup(nome, true),
      projectId: db.app.options.projectId,
      storage: localStorage,
      progresso: (nome) => {
        btn.textContent = `Lendo ${nome}...`;
      },
    });
    backup.documentosExcluidos = ["config/prom_metas"];
    const texto = JSON.stringify(backup, null, 2);
    const verificado = JSON.parse(texto);
    if (verificado.documentos.length !== backup.totalDocumentos)
      throw new Error("Falha ao verificar o arquivo.");
    const blob = new Blob([texto], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `Backup_Areas_Ativas_Papelaria_Futura_${backup.concluidoEm.replace(/[:.]/g, "-")}.json`;
    document.body.appendChild(link);
    try {
      link.click();
      baixado = true;
    } finally {
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
    const status = await salvarUltimoBackup();
    window.mostrarToast?.(
      `Backup preparado: ${backup.totalDocumentos} documentos completos. Confira o arquivo nos downloads.${status?.sucesso === false ? " Não foi possível atualizar a data do último backup." : ""}`,
      "success",
      10000,
    );
    carregarStatusBackup();
  } catch (err) {
    console.error("Erro ao gerar backup:", err);
    window.mostrarToast?.(
      baixado
        ? "Arquivo enviado para download, mas não foi possível atualizar o status. Confira seus downloads."
        : `Backup não concluído: ${err.message || "falha na leitura"}. Nenhum arquivo parcial foi gerado.`,
      "error",
      12000,
    );
  } finally {
    btn.disabled = false;
    btn.innerHTML = textoOriginal;
  }
}
async function carregarCardSenhaCotacao() {
  const container = document.getElementById("cardSenhaCotacao");
  if (!container) return;

  const configurada = await senhaCotacaoExiste();

  container.innerHTML = `
    <div class="senha-cotacao-status">
      <div class="senha-cotacao-status-info">
        <span class="senha-cotacao-icone">${configurada ? "🔒" : "⚠️"}</span>
        <div>
          <strong>${configurada ? "Senha configurada" : "Nenhuma senha definida"}</strong>
          <p>${
            configurada
              ? "Editar e Excluir cotações exigem autenticação."
              : "Qualquer usuário pode editar ou excluir cotações sem restrição."
          }</p>
        </div>
      </div>
      <button class="btn-primary btn-sm" id="btnAlterarSenhaCotacao">
        <svg viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z" clip-rule="evenodd"/></svg>
        ${configurada ? "Alterar Senha" : "Definir Senha"}
      </button>
    </div>
  `;

  document
    .getElementById("btnAlterarSenhaCotacao")
    ?.addEventListener("click", abrirModalSenhaCotacao);
}

function abrirModalSenhaCotacao() {
  window.abrirModal?.(
    "🔒 Senha Cotação",
    `<div class="form-usuario">
      <p style="font-size:var(--text-sm);color:var(--gray-600);margin:0 0 4px">
        Defina a senha que será exigida para <strong>Editar</strong> ou <strong>Excluir</strong> qualquer cotação.
      </p>
      <div class="field">
        <label class="field-label" for="adminNovaSenhaCot">Nova Senha *</label>
        <div class="senha-input-wrap">
          <input class="field-input--plain" type="password" id="adminNovaSenhaCot" placeholder="Mínimo 6 caracteres" autocomplete="new-password" />
          <button class="btn-toggle-senha" id="btnToggleAdminSenha1" type="button" aria-label="Mostrar">
            <svg viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M3.707 2.293a1 1 0 00-1.414 1.414l14 14a1 1 0 001.414-1.414l-1.473-1.473A10.014 10.014 0 0019.542 10C18.268 5.943 14.478 3 10 3a9.958 9.958 0 00-4.512 1.074l-1.78-1.781zm4.261 4.26l1.514 1.515a2.003 2.003 0 012.45 2.45l1.514 1.514a4 4 0 00-5.478-5.478z" clip-rule="evenodd"/><path d="M12.454 16.697L9.75 13.992a4 4 0 01-3.742-3.741L2.335 6.578A9.98 9.98 0 00.458 10c1.274 4.057 5.064 7 9.542 7 .847 0 1.669-.105 2.454-.303z"/></svg>
          </button>
        </div>
      </div>
      <div class="field">
        <label class="field-label" for="adminConfSenhaCot">Confirmar Senha *</label>
        <div class="senha-input-wrap">
          <input class="field-input--plain" type="password" id="adminConfSenhaCot" placeholder="Repita a senha" autocomplete="new-password" />
          <button class="btn-toggle-senha" id="btnToggleAdminSenha2" type="button" aria-label="Mostrar">
            <svg viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M3.707 2.293a1 1 0 00-1.414 1.414l14 14a1 1 0 001.414-1.414l-1.473-1.473A10.014 10.014 0 0019.542 10C18.268 5.943 14.478 3 10 3a9.958 9.958 0 00-4.512 1.074l-1.78-1.781zm4.261 4.26l1.514 1.515a2.003 2.003 0 012.45 2.45l1.514 1.514a4 4 0 00-5.478-5.478z" clip-rule="evenodd"/><path d="M12.454 16.697L9.75 13.992a4 4 0 01-3.742-3.741L2.335 6.578A9.98 9.98 0 00.458 10c1.274 4.057 5.064 7 9.542 7 .847 0 1.669-.105 2.454-.303z"/></svg>
          </button>
        </div>
      </div>
      <div id="erroSenhaCotAdmin" style="color:#991B1B;font-size:13px;background:#FEF2F2;
        padding:10px;border-radius:8px;display:none;border:1px solid #FECACA"></div>
    </div>`,
    `<button class="btn-ghost" onclick="window.fecharModal()">Cancelar</button>
     <button class="btn-primary" id="btnSalvarSenhaCot">Salvar Senha</button>`,
  );

  // Toggles visibilidade
  ["1", "2"].forEach((n) => {
    document
      .getElementById(`btnToggleAdminSenha${n}`)
      ?.addEventListener("click", () => {
        const inp = document.getElementById(
          n === "1" ? "adminNovaSenhaCot" : "adminConfSenhaCot",
        );
        inp.type = inp.type === "password" ? "text" : "password";
      });
  });

  document
    .getElementById("btnSalvarSenhaCot")
    ?.addEventListener("click", async () => {
      const nova = (
        document.getElementById("adminNovaSenhaCot")?.value || ""
      ).trim();
      const conf = (
        document.getElementById("adminConfSenhaCot")?.value || ""
      ).trim();
      const erroEl = document.getElementById("erroSenhaCotAdmin");
      erroEl.style.display = "none";

      if (!nova || !conf) {
        erroEl.textContent = "Preencha os dois campos.";
        erroEl.style.display = "block";
        return;
      }
      if (nova.length < 6) {
        erroEl.textContent = "A senha deve ter pelo menos 6 caracteres.";
        erroEl.style.display = "block";
        return;
      }
      if (nova !== conf) {
        erroEl.textContent = "As senhas não conferem.";
        erroEl.style.display = "block";
        return;
      }

      const btn = document.getElementById("btnSalvarSenhaCot");
      btn.disabled = true;
      btn.textContent = "Salvando...";

      const resultado = await salvarSenhaCotacao(nova);

      if (resultado.sucesso) {
        window.fecharModal?.();
        window.mostrarToast?.("Senha Cotação salva com sucesso!", "success");
        carregarCardSenhaCotacao();
      } else {
        erroEl.textContent = "Erro ao salvar: " + resultado.erro;
        erroEl.style.display = "block";
        btn.disabled = false;
        btn.textContent = "Salvar Senha";
      }
    });
}

// ================================================================
// HISTÓRICO DE ALTERAÇÕES DAS COTAÇÕES
// ================================================================
// ================================================================
// DASHBOARD DE VENDAS
// ================================================================
async function carregarDashboardVendas() {
  const agora = new Date();
  const inicioHoje = new Date(
    agora.getFullYear(),
    agora.getMonth(),
    agora.getDate(),
    0,
    0,
    0,
    0,
  );
  const fimHoje = new Date(
    agora.getFullYear(),
    agora.getMonth(),
    agora.getDate(),
    23,
    59,
    59,
    999,
  );
  const inicioMes = new Date(
    agora.getFullYear(),
    agora.getMonth(),
    1,
    0,
    0,
    0,
    0,
  );
  const inicio14d = new Date(
    agora.getFullYear(),
    agora.getMonth(),
    agora.getDate() - 13,
    0,
    0,
    0,
    0,
  );

  const [resHoje, resMes] = await Promise.all([
    listarVendasEntre(inicioHoje, fimHoje),
    listarVendasEntre(inicioMes, fimHoje),
  ]);

  const vendasHoje = resHoje.sucesso ? resHoje.vendas : [];
  const vendasMes = resMes.sucesso ? resMes.vendas : [];
  // Os últimos 14 dias estão contidos no período do mês só se o mês tiver
  // pelo menos 14 dias corridos; para garantir cobertura correta, busca à parte
  // quando o intervalo de 14 dias ultrapassa o início do mês.
  const vendas14d =
    inicio14d < inicioMes
      ? (await listarVendasEntre(inicio14d, fimHoje)).vendas || []
      : vendasMes;

  const totalHoje = vendasHoje.reduce((s, v) => s + (Number(v.total) || 0), 0);
  const totalMes = vendasMes.reduce((s, v) => s + (Number(v.total) || 0), 0);
  const ticketMedio = vendasMes.length ? totalMes / vendasMes.length : 0;

  document.getElementById("dvHoje").textContent = formatarMoeda(totalHoje);
  document.getElementById("dvMes").textContent = formatarMoeda(totalMes);
  document.getElementById("dvTicket").textContent = formatarMoeda(ticketMedio);

  // Ranking de vendedores (mês atual)
  const porVendedor = new Map();
  vendasMes.forEach((v) => {
    const uid = v.vendedorId || "sem-vendedor";
    const nome = v.vendedorNome || "Sem vendedor";
    if (!porVendedor.has(uid)) porVendedor.set(uid, { nome, total: 0, qtd: 0 });
    const b = porVendedor.get(uid);
    b.total += Number(v.total) || 0;
    b.qtd += 1;
  });
  const ranking = Array.from(porVendedor.values()).sort(
    (a, b) => b.total - a.total,
  );

  document.getElementById("dvDestaque").textContent = ranking.length
    ? ranking[0].nome
    : "—";

  const tbodyRanking = document.getElementById("tbodyRankingVendedores");
  if (ranking.length === 0) {
    tbodyRanking.innerHTML = `<tr><td colspan="4" class="empty-cell">Nenhuma venda no mês.</td></tr>`;
  } else {
    tbodyRanking.innerHTML = ranking
      .map(
        (v) => `
      <tr>
        <td><strong>${escHtml(v.nome)}</strong></td>
        <td>${v.qtd}</td>
        <td class="col-right"><strong>${formatarMoeda(v.total)}</strong></td>
        <td class="col-right">${totalMes ? ((v.total / totalMes) * 100).toFixed(1) : "0.0"}%</td>
      </tr>`,
      )
      .join("");
  }

  // Gráfico — vendas por dia (últimos 14 dias)
  const diasLabels = [];
  const diasValores = [];
  for (let i = 13; i >= 0; i--) {
    const dia = new Date(
      agora.getFullYear(),
      agora.getMonth(),
      agora.getDate() - i,
    );
    const diaStr = dia.toLocaleDateString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
    });
    diasLabels.push(diaStr);
    const totalDia = vendas14d
      .filter((v) => {
        const dtVenda = v.criadoEm?.toDate
          ? v.criadoEm.toDate()
          : new Date(v.criadoEm);
        return (
          dtVenda.getFullYear() === dia.getFullYear() &&
          dtVenda.getMonth() === dia.getMonth() &&
          dtVenda.getDate() === dia.getDate()
        );
      })
      .reduce((s, v) => s + (Number(v.total) || 0), 0);
    diasValores.push(totalDia);
  }

  const canvas = document.getElementById("chartVendasDias");
  if (canvas && window.Chart) {
    _chartVendasDias?.destroy();
    _chartVendasDias = new window.Chart(canvas, {
      type: "bar",
      data: {
        labels: diasLabels,
        datasets: [
          {
            label: "Vendas (R$)",
            data: diasValores,
            backgroundColor: "#2563EB",
            borderRadius: 6,
            maxBarThickness: 28,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          y: {
            beginAtZero: true,
            ticks: { callback: (v) => formatarMoeda(v) },
          },
        },
      },
    });
  }
}

// ================================================================
// COMISSÃO POR COTAÇÃO GANHADA (do criador do sistema)
// Independente da comissão dos vendedores no Caixa — aqui o cálculo
// é sobre o valor de cotações aprovadas, não sobre vendas do PDV.
// ================================================================
async function carregarComissaoCriador() {
  const [resConfig, resCotacoes] = await Promise.all([
    buscarConfigComissaoCriador(),
    listarCotacoesAprovadas(),
  ]);

  _percentualComissaoCriador = resConfig.sucesso ? resConfig.percentual : 0;
  document.getElementById("inputPercentualComissaoCriador").value =
    _percentualComissaoCriador || "";

  if (!resCotacoes.sucesso) {
    window.mostrarToast?.(
      `Erro ao carregar cotações aprovadas: ${resCotacoes.erro || "erro desconhecido"}`,
      "error",
      8000,
    );
  }

  _todasCotacoesAprovadasCache = resCotacoes.sucesso
    ? resCotacoes.cotacoes
    : [];

  _ccgFiltroStatus = "todas";
  document.querySelectorAll("#ccgStatusTabs [data-status]").forEach((b) => {
    b.classList.toggle(
      "caixa-relatorio-tab--ativa",
      b.dataset.status === "todas",
    );
  });
  const inputBusca = document.getElementById("filtroBuscaComissaoCriador");
  if (inputBusca) inputBusca.value = "";

  renderStatsComissaoCriador();
  renderTabelaComissaoCriador();
}

async function salvarPercentualComissaoCriador() {
  const valor = parseFloat(
    document.getElementById("inputPercentualComissaoCriador")?.value,
  );
  if (isNaN(valor) || valor < 0) {
    window.mostrarToast?.("Informe um percentual válido.", "warning");
    return;
  }

  const btn = document.getElementById("btnSalvarPercentualComissaoCriador");
  btn.disabled = true;
  btn.textContent = "Salvando...";

  const resultado = await salvarConfigComissaoCriador(valor);

  btn.disabled = false;
  btn.textContent = "Salvar";

  if (resultado.sucesso) {
    _percentualComissaoCriador = valor;
    window.mostrarToast?.(
      "Percentual de comissão salvo com sucesso!",
      "success",
    );
    renderStatsComissaoCriador();
    renderTabelaComissaoCriador();
  } else {
    window.mostrarToast?.(
      "Erro ao salvar o percentual. Tente novamente.",
      "error",
    );
  }
}

function renderStatsComissaoCriador() {
  const cotacoes = _todasCotacoesAprovadasCache;
  const pct = _percentualComissaoCriador / 100;

  const valorTotalAprovado = cotacoes.reduce(
    (s, c) => s + (Number(c.valorTotal) || 0),
    0,
  );
  const comissaoTotal = valorTotalAprovado * pct;

  let comissaoPaga = 0;
  let comissaoPendente = 0;
  cotacoes.forEach((c) => {
    const comissaoCotacao = (Number(c.valorTotal) || 0) * pct;
    if (c.comissaoCriadorPaga) comissaoPaga += comissaoCotacao;
    else comissaoPendente += comissaoCotacao;
  });

  document.getElementById("ccgQtd").textContent = cotacoes.length;
  document.getElementById("ccgValorAprovado").textContent =
    formatarMoeda(valorTotalAprovado);
  document.getElementById("ccgComissaoTotal").textContent =
    formatarMoeda(comissaoTotal);
  document.getElementById("ccgPendentePaga").innerHTML =
    `<span class="ccg-pp-linha"><span class="ccg-pp-dot" style="background:#B45309"></span><span class="ccg-pp-label">Pendente</span><span class="ccg-pp-valor">${formatarMoeda(comissaoPendente)}</span></span>` +
    `<span class="ccg-pp-linha"><span class="ccg-pp-dot" style="background:#047857"></span><span class="ccg-pp-label">Paga</span><span class="ccg-pp-valor">${formatarMoeda(comissaoPaga)}</span></span>`;
}

// Dashboard exclusivo: usa apenas cotações aprovadas, que são as que geram
// comissão. A área de "Comissão por Cotação Ganhada" continua responsável
// pelas configurações e pela baixa dos pagamentos.
async function carregarDashboardComissao(atualizar = false) {
  if (atualizar || _todasCotacoesAprovadasCache.length === 0) {
    const [resConfig, resCotacoes] = await Promise.all([
      buscarConfigComissaoCriador(),
      listarCotacoesAprovadas(),
    ]);
    if (!resCotacoes.sucesso) {
      window.mostrarToast?.(
        "Não foi possível carregar o dashboard de comissões.",
        "error",
      );
      return;
    }
    _percentualComissaoCriador = resConfig.sucesso
      ? resConfig.percentual
      : _percentualComissaoCriador;
    _todasCotacoesAprovadasCache = resCotacoes.cotacoes;
  }

  const cotacoes = _todasCotacoesAprovadasCache;
  const percentual = _percentualComissaoCriador / 100;
  const total = cotacoes.reduce(
    (soma, cotacao) => soma + (Number(cotacao.valorTotal) || 0) * percentual,
    0,
  );
  const paga = cotacoes.reduce(
    (soma, cotacao) =>
      soma +
      (cotacao.comissaoCriadorPaga
        ? (Number(cotacao.valorTotal) || 0) * percentual
        : 0),
    0,
  );
  const pendente = total - paga;
  const percentualPago = total > 0 ? (paga / total) * 100 : 0;
  const ticketMedio = cotacoes.length ? total / cotacoes.length : 0;

  document.getElementById("dccQtd").textContent = cotacoes.length;
  document.getElementById("dccTotal").textContent = formatarMoeda(total);
  document.getElementById("dccPaga").textContent = formatarMoeda(paga);
  document.getElementById("dccPendente").textContent = formatarMoeda(pendente);
  document.getElementById("dccPercentualPago").textContent =
    `${percentualPago.toFixed(1).replace(".", ",")}%`;
  document.getElementById("dccResumoPago").textContent = formatarMoeda(paga);
  document.getElementById("dccResumoPendente").textContent =
    formatarMoeda(pendente);
  document.getElementById("dccTicketMedio").textContent =
    `Comissão média por cotação: ${formatarMoeda(ticketMedio)}`;
  const barra = document.getElementById("dccBarraPaga");
  if (barra) barra.style.width = `${percentualPago}%`;

  renderGraficoDashboardComissao(cotacoes, percentual);
  renderTabelaDashboardComissao(cotacoes, percentual);
}

function renderTabelaDashboardComissao(cotacoes, percentual) {
  const tbody = document.getElementById("tbodyDashboardComissao");
  if (!tbody) return;
  if (!cotacoes.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="empty-cell">Nenhuma cotação ganha encontrada.</td></tr>`;
    return;
  }

  const obterData = (cotacao) =>
    cotacao.dataCriacao?.toDate?.() || new Date(cotacao.dataCriacao);
  const ordenadas = [...cotacoes].sort((a, b) => obterData(b) - obterData(a));
  tbody.innerHTML = ordenadas
    .map((cotacao) => {
      const paga = !!cotacao.comissaoCriadorPaga;
      const comissao = (Number(cotacao.valorTotal) || 0) * percentual;
      return `<tr>
      <td><strong>${escHtml(cotacao.cliente || "—")}</strong></td>
      <td>${formatarData(cotacao.dataCriacao)}</td>
      <td class="col-right">${formatarMoeda(cotacao.valorTotal || 0)}</td>
      <td class="col-right"><strong>${formatarMoeda(comissao)}</strong></td>
      <td class="col-center"><span class="role-badge ${paga ? "role-badge--vendedor" : "role-badge--user"}">${paga ? "Paga" : "Pendente"}</span></td>
    </tr>`;
    })
    .join("");
}

function renderGraficoDashboardComissao(cotacoes, percentual) {
  const canvas = document.getElementById("chartDashboardComissao");
  if (!canvas || !window.Chart) return;

  const meses = [];
  const agora = new Date();
  for (let deslocamento = 5; deslocamento >= 0; deslocamento--) {
    meses.push(
      new Date(agora.getFullYear(), agora.getMonth() - deslocamento, 1),
    );
  }
  const valores = meses.map((mes) =>
    cotacoes.reduce((soma, cotacao) => {
      const data =
        cotacao.dataCriacao?.toDate?.() || new Date(cotacao.dataCriacao);
      return data instanceof Date &&
        !Number.isNaN(data.getTime()) &&
        data.getFullYear() === mes.getFullYear() &&
        data.getMonth() === mes.getMonth()
        ? soma + (Number(cotacao.valorTotal) || 0) * percentual
        : soma;
    }, 0),
  );

  _chartDashboardComissao?.destroy();
  _chartDashboardComissao = new window.Chart(canvas, {
    type: "bar",
    data: {
      labels: meses.map((mes) =>
        mes.toLocaleDateString("pt-BR", { month: "short", year: "2-digit" }),
      ),
      datasets: [
        {
          label: "Comissão (R$)",
          data: valores,
          backgroundColor: "#DB2777",
          borderRadius: 7,
          maxBarThickness: 38,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        y: {
          beginAtZero: true,
          ticks: { callback: (valor) => formatarMoeda(valor) },
        },
        x: { grid: { display: false } },
      },
    },
  });
}

function renderTabelaComissaoCriador(termoBusca = "") {
  const tbody = document.getElementById("tbodyComissaoCriador");
  if (!tbody) return;

  const cotacoes = obterCotacoesComissaoCriadorFiltradas(termoBusca);

  if (cotacoes.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty-cell">Nenhuma cotação encontrada para este filtro.</td></tr>`;
    return;
  }

  tbody.innerHTML = cotacoes.map(linhaComissaoCriadorHtml).join("");
}

// Aplica busca por cliente + filtro de aba (todas / pagas / não pagas),
// considerando o pagamento da COMISSÃO (comissaoCriadorPaga), que é o que
// as abas "Pagas"/"Não Pagas" representam.
function obterCotacoesComissaoCriadorFiltradas(termoBusca = "") {
  const termo = (termoBusca || "").trim().toLowerCase();
  let cotacoes = termo
    ? _todasCotacoesAprovadasCache.filter((c) =>
        (c.cliente || "").toLowerCase().includes(termo),
      )
    : _todasCotacoesAprovadasCache;

  if (_ccgFiltroStatus === "pagas") {
    cotacoes = cotacoes.filter((c) => !!c.comissaoCriadorPaga);
  } else if (_ccgFiltroStatus === "naopagas") {
    cotacoes = cotacoes.filter((c) => !c.comissaoCriadorPaga);
  }

  return cotacoes;
}

function linhaComissaoCriadorHtml(c) {
  const pct = _percentualComissaoCriador / 100;
  const comissao = (Number(c.valorTotal) || 0) * pct;
  const paga = !!c.comissaoCriadorPaga;
  const pagoLoja = !!c.pagoLoja;

  return `
    <tr>
      <td><strong class="truncate-cell" title="${escHtml(c.cliente || "—")}">${escHtml(c.cliente || "—")}</strong></td>
      <td>${formatarData(c.dataCriacao)}</td>
      <td class="col-right">${formatarMoeda(c.valorTotal || 0)}</td>
      <td class="col-center">
        <div class="status-inline">
          <span class="role-badge ${pagoLoja ? "role-badge--vendedor" : "role-badge--user"}">
            ${pagoLoja ? "Paga" : "Pendente"}
          </span>
          <button class="btn-action ${pagoLoja ? "btn-action--edit" : "btn-action--view"}"
            data-action="alternar-pago-loja" data-id="${escHtml(c.id)}" data-pago="${!pagoLoja}">
            ${pagoLoja ? "Marcar pendente" : "Marcar paga"}
          </button>
        </div>
      </td>
      <td class="col-right"><strong>${formatarMoeda(comissao)}</strong></td>
      <td class="col-center">
        <div class="status-inline">
          <span class="role-badge ${paga ? "role-badge--vendedor" : "role-badge--user"}">
            ${paga ? "Paga" : "Pendente"}
          </span>
          <button class="btn-action ${paga ? "btn-action--edit" : "btn-action--view"}"
            data-action="alternar-pagamento" data-id="${escHtml(c.id)}" data-pago="${!paga}">
            ${paga ? "Marcar pendente" : "Marcar paga"}
          </button>
        </div>
      </td>
    </tr>`;
}

async function alternarPagoLoja(cotacaoId, novoPago) {
  const resultado = await marcarCotacaoPagaLoja(cotacaoId, novoPago);
  if (!resultado.sucesso) {
    window.mostrarToast?.(
      "Erro ao atualizar o pagamento da cotação. Tente novamente.",
      "error",
    );
    return;
  }
  const cotacao = _todasCotacoesAprovadasCache.find((c) => c.id === cotacaoId);
  if (cotacao) cotacao.pagoLoja = novoPago;
  window.mostrarToast?.(
    novoPago ? "Cotação marcada como paga!" : "Cotação marcada como pendente.",
    "success",
  );
  renderTabelaComissaoCriador(
    document.getElementById("filtroBuscaComissaoCriador")?.value.trim(),
  );
}

async function alternarPagamentoComissao(cotacaoId, novoPago) {
  const resultado = await marcarComissaoCriadorPaga(cotacaoId, novoPago);
  if (!resultado.sucesso) {
    window.mostrarToast?.(
      "Erro ao atualizar o pagamento. Tente novamente.",
      "error",
    );
    return;
  }
  const cotacao = _todasCotacoesAprovadasCache.find((c) => c.id === cotacaoId);
  if (cotacao) cotacao.comissaoCriadorPaga = novoPago;
  window.mostrarToast?.(
    novoPago ? "Marcada como paga!" : "Marcada como pendente.",
    "success",
  );
  renderStatsComissaoCriador();
  renderTabelaComissaoCriador(
    document.getElementById("filtroBuscaComissaoCriador")?.value.trim(),
  );
}

// Rótulo legível da aba ativa, usado no título do PDF/nome do arquivo
function rotuloStatusComissaoCriador() {
  if (_ccgFiltroStatus === "pagas") return "Pagas";
  if (_ccgFiltroStatus === "naopagas") return "Não Pagas";
  return "Todas Ganhas";
}

// Exporta (PDF ou Excel) exatamente o que está sendo exibido na aba/busca
// atual do painel de Comissão por Cotação Ganhada.
function exportarComissaoCriador(formato) {
  const termo =
    document.getElementById("filtroBuscaComissaoCriador")?.value.trim() || "";
  const cotacoes = obterCotacoesComissaoCriadorFiltradas(termo);

  if (cotacoes.length === 0) {
    window.mostrarToast?.(
      "Não há cotações para exportar nesse filtro.",
      "warning",
    );
    return;
  }

  const pct = _percentualComissaoCriador / 100;
  const rotulo = rotuloStatusComissaoCriador();

  if (formato === "pdf") {
    gerarPdfComissaoCriador(cotacoes, _percentualComissaoCriador, rotulo);
  } else {
    const linhas = [
      ["Comissão por Cotação Ganhada", `Aba: ${rotulo}`],
      [],
      [
        "Cliente",
        "Data",
        "Valor da Cotação",
        "Cotação Paga (Loja)",
        "Comissão",
        "Pagamento Comissão",
      ],
      ...cotacoes.map((c) => [
        c.cliente || "—",
        formatarData(c.dataCriacao),
        Number(c.valorTotal) || 0,
        c.pagoLoja ? "Paga" : "Pendente",
        (Number(c.valorTotal) || 0) * pct,
        c.comissaoCriadorPaga ? "Paga" : "Pendente",
      ]),
    ];
    const nomeArquivo = `Comissao_Cotacoes_${rotulo.replace(/\s+/g, "_")}_${new Date().toISOString().split("T")[0]}.xlsx`;
    const ok = exportarExcel(nomeArquivo, linhas);
    if (ok) window.mostrarToast?.("Excel gerado com sucesso!", "success");
    else
      window.mostrarToast?.("Erro ao gerar Excel. Tente novamente.", "error");
  }
}

// Gera uma relação para pagamento sem depender da aba ou da busca que esteja
// ativa: inclui somente cotações ganhas com a comissão ainda pendente.
function exportarComissoesPendentesPDF() {
  const cotacoesPendentes = _todasCotacoesAprovadasCache.filter(
    (cotacao) => !cotacao.comissaoCriadorPaga,
  );

  if (cotacoesPendentes.length === 0) {
    window.mostrarToast?.(
      "Não há comissões pendentes para gerar o PDF.",
      "warning",
    );
    return;
  }

  gerarPdfComissaoCriador(
    cotacoesPendentes,
    _percentualComissaoCriador,
    "Comissões Pendentes",
  );
}

// ================================================================
// RELATÓRIO POR DIA (calendário) — Geral + por vendedor
// ================================================================
let _relatorioDiaAtual = null;
let _relatorioDiaAbaAtiva = "geral";

async function gerarRelatorioDoDia() {
  const inputData = document.getElementById("inputDataRelatorioVendas");
  const valor = inputData?.value; // formato yyyy-mm-dd
  if (!valor) {
    window.mostrarToast?.("Selecione uma data primeiro.", "warning");
    return;
  }

  const btn = document.getElementById("btnGerarRelatorioDia");
  btn.disabled = true;
  btn.textContent = "Carregando...";

  const [ano, mes, dia] = valor.split("-").map(Number);
  const inicio = new Date(ano, mes - 1, dia, 0, 0, 0, 0);
  const fim = new Date(ano, mes - 1, dia, 23, 59, 59, 999);

  const resultado = await listarVendasEntre(inicio, fim);

  btn.disabled = false;
  btn.textContent = "Ver Relatório";

  if (!resultado.sucesso) {
    window.mostrarToast?.("Erro ao carregar o relatório do dia.", "error");
    return;
  }

  _relatorioDiaAtual = montarRelatorioPorVendedor(
    resultado.vendas,
    inicio,
    fim,
  );
  _relatorioDiaAbaAtiva = "geral";
  renderRelatorioDiaTabs();
  renderRelatorioDiaConteudo();

  document.getElementById("vendasRelatorioDiaWrap").style.display = "";
}

function montarRelatorioPorVendedor(vendas, inicio, fim) {
  const porFormaPagamento = {};
  let totalGeral = 0;
  const porVendedorMap = new Map();

  vendas.forEach((v) => {
    totalGeral += Number(v.total) || 0;
    const forma = v.formaPagamento || "—";
    porFormaPagamento[forma] =
      (porFormaPagamento[forma] || 0) + (Number(v.total) || 0);

    const uid = v.vendedorId || "sem-vendedor";
    const nome = v.vendedorNome || "Sem vendedor";
    if (!porVendedorMap.has(uid))
      porVendedorMap.set(uid, { uid, nome, vendas: [], total: 0 });
    const bucket = porVendedorMap.get(uid);
    bucket.vendas.push(v);
    bucket.total += Number(v.total) || 0;
  });

  return {
    abertoEm: inicio,
    fechadoEm: fim,
    operadorFechamento: _dadosUsuario?.nome || "—",
    totalGeral,
    qtdVendasGeral: vendas.length,
    porFormaPagamento,
    porVendedor: Array.from(porVendedorMap.values()).sort(
      (a, b) => b.total - a.total,
    ),
    vendas,
  };
}

function renderRelatorioDiaTabs() {
  const abas = [
    { id: "geral", label: "Geral" },
    ..._relatorioDiaAtual.porVendedor.map((v) => ({
      id: v.uid,
      label: v.nome,
    })),
  ];
  const wrap = document.getElementById("vendasRelatorioTabs");
  wrap.innerHTML = abas
    .map(
      (a) => `
    <button type="button" class="caixa-relatorio-tab ${a.id === _relatorioDiaAbaAtiva ? "caixa-relatorio-tab--ativa" : ""}" data-tab="${a.id}">
      ${escHtml(a.label)}
    </button>
  `,
    )
    .join("");

  wrap.querySelectorAll(".caixa-relatorio-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      _relatorioDiaAbaAtiva = btn.dataset.tab;
      renderRelatorioDiaTabs();
      renderRelatorioDiaConteudo();
    });
  });
}

function renderRelatorioDiaConteudo() {
  const r = _relatorioDiaAtual;
  const cabecalho = `
    <p style="color:var(--gray-500);font-size:13px;margin-bottom:14px">
      Relatório de ${formatarData(r.abertoEm)}
    </p>`;

  let html;
  if (_relatorioDiaAbaAtiva === "geral") {
    const formasHTML = Object.entries(r.porFormaPagamento)
      .map(
        ([forma, total]) => `
      <tr><td>${escHtml(forma)}</td><td style="text-align:right"><strong>${formatarMoeda(total)}</strong></td></tr>
    `,
      )
      .join("");
    const porVendedorHTML = r.porVendedor
      .map(
        (v) => `
      <tr><td>${escHtml(v.nome)}</td><td>${v.vendas.length}</td><td style="text-align:right"><strong>${formatarMoeda(v.total)}</strong></td></tr>
    `,
      )
      .join("");

    html = `
      ${cabecalho}
      <h4 style="margin:0 0 8px">Resumo Geral</h4>
      <table><tbody>
        <tr><td>Total de vendas</td><td style="text-align:right"><strong>${r.qtdVendasGeral}</strong></td></tr>
        <tr><td>Valor total</td><td style="text-align:right"><strong>${formatarMoeda(r.totalGeral)}</strong></td></tr>
      </tbody></table>

      <h4 style="margin:18px 0 8px">Por Forma de Pagamento</h4>
      <table><tbody>${formasHTML || `<tr><td colspan="2">Nenhuma venda no dia.</td></tr>`}</tbody></table>

      <h4 style="margin:18px 0 8px">Por Vendedor</h4>
      <table>
        <thead><tr><th>Vendedor</th><th>Vendas</th><th style="text-align:right">Total</th></tr></thead>
        <tbody>${porVendedorHTML || `<tr><td colspan="3">Nenhuma venda no dia.</td></tr>`}</tbody>
      </table>
    `;
  } else {
    const vendedor = r.porVendedor.find((v) => v.uid === _relatorioDiaAbaAtiva);
    const linhasHTML = vendedor
      ? vendedor.vendas
          .map(
            (v) => `
      <tr>
        <td>${formatarDataHora(v.criadoEm)}</td>
        <td>#${escHtml(String(v.numero ?? "—"))}</td>
        <td>${escHtml(v.formaPagamento || "—")}</td>
        <td style="text-align:right"><strong>${formatarMoeda(v.total || 0)}</strong></td>
      </tr>`,
          )
          .join("")
      : "";

    html = `
      ${cabecalho}
      <h4 style="margin:0 0 8px">${escHtml(vendedor?.nome || "—")}</h4>
      <table><tbody>
        <tr><td>Total de vendas</td><td style="text-align:right"><strong>${vendedor?.vendas.length || 0}</strong></td></tr>
        <tr><td>Valor total</td><td style="text-align:right"><strong>${formatarMoeda(vendedor?.total || 0)}</strong></td></tr>
      </tbody></table>

      <h4 style="margin:18px 0 8px">Vendas</h4>
      <table>
        <thead><tr><th>Data</th><th>Nº</th><th>Forma Pagto.</th><th style="text-align:right">Total</th></tr></thead>
        <tbody>${linhasHTML || `<tr><td colspan="4">Nenhuma venda.</td></tr>`}</tbody>
      </table>
    `;
  }

  document.getElementById("vendasRelatorioConteudo").innerHTML = html;

  document.getElementById("btnPdfRelatorioDia").onclick = () => {
    const vendedorAtivo =
      _relatorioDiaAbaAtiva === "geral"
        ? null
        : r.porVendedor.find((v) => v.uid === _relatorioDiaAbaAtiva);
    gerarPdfFechamentoCaixa(r, vendedorAtivo);
  };

  document.getElementById("btnImprimirRelatorioDia").onclick = () => {
    const janela = window.open("", "_blank");
    janela.document.write(`
      <html><head><title>Relatório de Vendas</title>
      <style>body{font-family:Arial,sans-serif;padding:24px;color:#111} table{width:100%;border-collapse:collapse;margin-top:12px}
      th,td{border:1px solid #ddd;padding:10px 14px;text-align:left;font-size:13px} th{background:#f3f4f6}
      table tr > *:first-child{width:auto} table tr > *:not(:first-child){width:1%;white-space:nowrap}</style>
      </head><body>${document.getElementById("vendasRelatorioConteudo").innerHTML}</body></html>
    `);
    janela.document.close();
    janela.focus();
    setTimeout(() => janela.print(), 300);
  };
}

// ================================================================
// VENDAS REALIZADAS (log por vendedor)
// ================================================================
let _todasVendasCache = [];
let _dashboardVendasCarregado = false;
let _chartVendasDias = null;
let _chartDashboardComissao = null;
let _comissaoCriadorCarregado = false;
let _todasCotacoesAprovadasCache = [];
let _percentualComissaoCriador = 0;
let _ccgFiltroStatus = "todas"; // "todas" | "pagas" | "naopagas"

async function carregarVendas(termoBusca = "", estado = null) {
  const tbody = document.getElementById("tbodyVendas");
  if (!tbody) return;
  try {
    const termo = termoBusca.trim().toLocaleLowerCase("pt-BR");
    if (!estado)
      estado = await paginasVendas.iniciar(
        query(collection(db, "pf_vendas"), orderBy("criadoEm", "desc")),
        (v) =>
          !termo ||
          String(v.vendedorNome || "")
            .toLocaleLowerCase("pt-BR")
            .includes(termo),
      );
    _todasVendasCache = estado.itens;
    tbody.innerHTML =
      estado.itens.map(linhaVendaHtml).join("") ||
      '<tr><td colspan="8">Nenhuma venda neste trecho da busca.</td></tr>';
    montarPaginacao(tbody, estado, async (delta) =>
      carregarVendas(
        termoBusca,
        delta ? await paginasVendas.mover(delta) : null,
      ),
    );
  } catch (e) {
    tbody.innerHTML =
      '<tr><td colspan="8">Erro ao carregar vendas. Tente novamente.</td></tr>';
    window.mostrarToast?.(e.message, "error");
  }
}

function linhaVendaHtml(v) {
  const qtdItens = (v.itens || []).length;
  return `
    <tr>
      <td>${formatarDataHora(v.criadoEm)}</td>
      <td><strong>${escHtml(v.vendedorNome || "—")}</strong></td>
      <td>#${escHtml(String(v.numero ?? "—"))}</td>
      <td>${qtdItens} ${qtdItens === 1 ? "item" : "itens"}</td>
      <td>${escHtml(v.formaPagamento || "—")}</td>
      <td class="col-right"><strong>${formatarMoeda(v.total || 0)}</strong></td>
      <td class="col-center">
        ${
          v.comissaoId
            ? `<span class="role-badge role-badge--vendedor">Sim</span>`
            : `<span class="role-badge role-badge--user">Não</span>`
        }
      </td>
      <td><button class="btn-ghost" data-pdv-acao="visualizar" data-venda="${escHtml(v.id)}">Ver venda / produtos / comprovante</button><button class="btn-ghost" data-pdv-acao="pdf" data-venda="${escHtml(v.id)}">Baixar PDF</button><button class="btn-ghost" data-pdv-acao="imprimir" data-venda="${escHtml(v.id)}">Reimprimir</button></td>
    </tr>`;
}

async function carregarHistoricoCotacoes(termoBusca = "", estado = null) {
  const tbody = document.getElementById("tbodyHistoricoCotacoes");
  if (!tbody) return;
  try {
    const termo = termoBusca.trim().toLocaleLowerCase("pt-BR");
    if (!estado)
      estado = await paginasHistorico.iniciar(
        query(collection(db, "cotacoes"), orderBy("dataCriacao", "desc")),
        (c) =>
          !termo ||
          String(c.cliente || "")
            .toLocaleLowerCase("pt-BR")
            .includes(termo),
      );
    tbody.innerHTML =
      estado.itens.map(linhaHistoricoHtml).join("") ||
      '<tr><td colspan="4">Nenhuma cotação neste trecho da busca.</td></tr>';
    montarPaginacao(tbody, estado, async (delta) =>
      carregarHistoricoCotacoes(
        termoBusca,
        delta ? await paginasHistorico.mover(delta) : null,
      ),
    );
  } catch (e) {
    tbody.innerHTML =
      '<tr><td colspan="4">Erro ao carregar histórico.</td></tr>';
    window.mostrarToast?.(e.message, "error");
  }
}

function linhaHistoricoHtml(c) {
  const historico = Array.isArray(c.historico) ? c.historico : [];
  const ultima = historico[historico.length - 1] || null;
  return `
    <tr>
      <td><strong>${escHtml(c.cliente || "—")}</strong></td>
      <td>${formatarData(c.dataCriacao)}</td>
      <td>${ultima ? `${escHtml(ultima.usuario || "—")} — ${formatarDataHora(ultima.data)}` : "—"}</td>
      <td class="col-right">
        <button class="btn-action btn-action--view" data-action="ver-historico"
          data-cliente="${escHtml(c.cliente || "—")}"
          data-historico='${escHtml(JSON.stringify(historico))}'>
          <svg viewBox="0 0 20 20" fill="currentColor"><path d="M10 12a2 2 0 100-4 2 2 0 000 4z"/><path fill-rule="evenodd" d="M.458 10C1.732 5.943 5.522 3 10 3s8.268 2.943 9.542 7c-1.274 4.057-5.064 7-9.542 7S1.732 14.057.458 10zM14 10a4 4 0 11-8 0 4 4 0 018 0z" clip-rule="evenodd"/></svg>
          Ver histórico
        </button>
      </td>
    </tr>
  `;
}

function abrirModalHistorico(cliente, historico) {
  const itens = [...historico].reverse(); // mais recente primeiro

  const listaHtml =
    itens.length === 0
      ? `<p class="page-subtitle" style="margin:0">Nenhum registro de alteração para esta cotação.</p>`
      : `<ul class="historico-lista" data-paginar-registros>
        ${itens
          .map(
            (h) => `
          <li class="historico-item">
            <span class="historico-item-acao">${escHtml(h.acao === "criação" ? "Criou" : "Editou")}</span>
            <strong>${escHtml(h.usuario || "—")}</strong>
            <span class="historico-item-data">${formatarDataHora(h.data)}</span>
          </li>
        `,
          )
          .join("")}
      </ul>`;

  window.abrirModal?.(
    `Histórico — ${escHtml(cliente)}`,
    listaHtml,
    `<button class="btn-ghost" onclick="window.fecharModal()">Fechar</button>`,
  );
}
