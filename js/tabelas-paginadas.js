import { prepararDetalhesRegistro } from "./registros-detalhes.js";
// Paginação dos registros já necessários aos cálculos, edição e impressão.
// As consultas paginadas do banco continuam sendo responsabilidade de cada módulo.
const TAMANHO = 30;
let iniciado = false;
const revelar = new WeakMap();
export function revelarRegistroPaginado(el) {
  revelar.get(el?.closest?.("tr") || el)?.();
}
export function iniciarPaginacaoTabelas() {
  if (iniciado) return;
  iniciado = true;
  window.mostrarRegistroPaginado = revelarRegistroPaginado;
  const estados = new Map();
  const observadas = new Set();
  const redimensionar = new ResizeObserver((entradas) =>
    entradas.forEach(({ target }) => {
      const tabela = target.querySelector("table[data-pf-registros]");
      if (!tabela) return;
      const colunas =
        tabela.querySelector("thead tr:last-child")?.children.length || 0;
      tabela.removeAttribute("data-pf-cartoes");
    }),
  );
  const remotos = [
    ["#tbodyComissao", "#btnCarregarMaisComissao"],
    ["#pdvListaFechamentos tbody", "#pdvMaisFechamentos"],
    ["#vcPagamentos tbody", "#vcMaisPag"],
    ["#vcHistorico tbody", "#vcMaisAudit"],
    ["#osLista tbody", "#osMais"],
    [
      "#modalBody tbody",
      "#pdvMaisVendas,#pdvMaisLegados,#vcMaisPend,#osMaisEventos",
    ],
    ["#pdvAjustes", "#pdvMaisAjustes,#pdvMaisMovs"],
    ["#osEventos", "#osMaisEventos"],
    [".es-historico tbody", '[data-es="meus-mais"]'],
  ];
  const estilo = document.createElement("style");
  estilo.textContent =
    "@media screen{[data-pf-pagina-oculta][data-pf-pagina-oculta][data-pf-pagina-oculta][data-pf-pagina-oculta]{display:none!important}[data-pf-fonte-paginacao]{display:none!important}}@media print{[data-paginacao-local-controles]{display:none!important}}";
  document.head.append(estilo);
  let agendado = false;
  function atualizar() {
    agendado = false;
    for (const alvo of observadas)
      if (!alvo.isConnected) {
        redimensionar.unobserve(alvo);
        observadas.delete(alvo);
      }
    const candidatos = [
      ...document.querySelectorAll(
        "table tbody,[data-paginar-registros],#pdvAjustes",
      ),
    ];
    candidatos.forEach((corpo) => {
      if (corpo.closest(".pdv-previa,.papel,[data-paginacao-ignorar]")) return;
      const tabela = corpo.closest("table");
      const editavel = tabela?.querySelector(
        'input:not([type="checkbox"]),textarea,select',
      );
      if (editavel) {
        tabela.removeAttribute("data-pf-registros");
        tabela.removeAttribute("data-pf-cartoes");
        tabela
          .querySelectorAll("[data-pf-abrir]")
          .forEach((botao) => botao.remove());
        const titulos = [
          ...tabela.querySelectorAll("thead tr:last-child th"),
        ].map((th) => th.textContent.trim());
        for (const linha of corpo.children)
          [...linha.children].forEach((td, i) => {
            if (titulos[i] && td.colSpan === 1)
              td.dataset.pfColuna = titulos[i];
          });
      }
      if (tabela && !editavel) {
        tabela.dataset.pfRegistros = "";
        if (tabela.parentElement && !observadas.has(tabela.parentElement)) {
          observadas.add(tabela.parentElement);
          redimensionar.observe(tabela.parentElement);
        }
        const titulos = [
          ...tabela.querySelectorAll("thead tr:last-child th"),
        ].map((t) => t.textContent.trim());
        for (const tr of corpo.children)
          [...tr.children].forEach((td, i) => {
            if (titulos[i] && td.colSpan === 1)
              td.dataset.pfColuna = titulos[i];
          });
      }
      if (tabela?.hasAttribute("data-pf-registros"))
        prepararDetalhesRegistro(tabela, corpo);
      if (corpo.hasAttribute("data-paginacao-remota")) return;
      const remoto = remotos.find(
        ([s, b]) => corpo.matches(s) && document.querySelector(b),
      );
      const fonte = remoto && document.querySelector(remoto[1]);
      const mais =
        !!fonte &&
        !fonte.hidden &&
        !fonte.parentElement?.hidden &&
        (!fonte.disabled || /aguarde|carregando/i.test(fonte.textContent));
      const linhas = [...corpo.children].filter((el) =>
        tabela
          ? el.tagName === "TR" &&
            !(el.children.length === 1 && el.children[0].colSpan > 1)
          : el.tagName ===
            (corpo.id === "pdvAjustes"
              ? "P"
              : corpo.id === "osEventos"
                ? "SECTION"
                : "LI"),
      );
      if (!linhas.length) return;
      const chave = remoto ? remoto[0] : corpo.id || corpo;
      let estado = estados.get(chave);
      const igual =
        estado &&
        estado.linhas.length === linhas.length &&
        linhas.every((l, i) => l === estado.linhas[i]);
      if (igual && estado?.pendente && fonte?.disabled) return;
      if (
        igual &&
        estado.mais === mais &&
        !(estado.pendente && !fonte?.disabled)
      )
        return;
      const assinatura = linhas[0].textContent;
      const paginaLocal = corpo.dataset.paginacaoLocalPagina;
      estado?.barra?.remove();
      if (!estado) {
        // A tela pode informar de qual página partir ao recriar a tabela.
        const inicial = Number(paginaLocal);
        estado = {
          pagina:
            Number.isSafeInteger(inicial) && inicial > 0 ? inicial - 1 : 0,
        };
      } else if (estado.pendente) {
        estado.pagina =
          linhas.length > estado.linhas.length
            ? estado.pagina + 1
            : estado.pagina;
        estado.pendente = false;
      } else if (estado.assinatura !== assinatura) estado.pagina = 0;
      const ativa = document.activeElement?.closest("tr");
      if (ativa && linhas.includes(ativa))
        estado.pagina = Math.floor(linhas.indexOf(ativa) / TAMANHO);
      Object.assign(estado, { linhas, mais, assinatura, fonte });
      estados.set(chave, estado);
      if (fonte) fonte.dataset.pfFontePaginacao = "";
      linhas.forEach((l) => l.removeAttribute("data-pf-pagina-oculta"));
      if (linhas.length <= TAMANHO && !mais) {
        if (paginaLocal !== undefined) {
          estado.pagina = 0;
          corpo.dataset.paginacaoLocalPagina = "1";
        }
        estado.barra = null;
        return;
      }
      const barra = document.createElement("nav");
      barra.dataset.paginacaoLocalControles = "";
      barra.setAttribute("aria-label", "Paginação dos registros");
      barra.style.cssText =
        "display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin:16px 0";
      estado.barra = barra;
      const ancora = tabela?.parentElement || corpo;
      ancora.after(barra);
      function render() {
        const total = Math.max(1, Math.ceil(linhas.length / TAMANHO));
        estado.pagina = Math.min(estado.pagina, total - 1);
        if (paginaLocal !== undefined) {
          corpo.dataset.paginacaoLocalPagina = String(estado.pagina + 1);
        }
        linhas.forEach((l, i) =>
          l.toggleAttribute(
            "data-pf-pagina-oculta",
            Math.floor(i / TAMANHO) !== estado.pagina,
          ),
        );
        barra.innerHTML =
          '<button type="button" class="btn-secondary" data-anterior ' +
          (!estado.pagina || estado.pendente ? "disabled" : "") +
          '>Anterior</button><span role="status">Página ' +
          (estado.pagina + 1) +
          " de " +
          total +
          (estado.mais ? " ou mais" : "") +
          " · " +
          linhas.length +
          ' registros carregados</span><button type="button" class="btn-secondary" data-proxima ' +
          (estado.pendente || (estado.pagina + 1 >= total && !estado.mais)
            ? "disabled"
            : "") +
          ">Próxima</button>";
        barra.querySelector("[data-anterior]").onclick = () => {
          estado.pagina--;
          render();
        };
        barra.querySelector("[data-proxima]").onclick = () => {
          if ((estado.pagina + 1) * TAMANHO < linhas.length) {
            estado.pagina++;
            render();
          } else if (estado.mais && estado.fonte && !estado.fonte.disabled) {
            estado.pendente = true;
            render();
            estado.fonte.click();
          }
        };
      }
      linhas.forEach((linha, i) =>
        revelar.set(linha, () => {
          estado.pagina = Math.floor(i / TAMANHO);
          render();
        }),
      );
      render();
    });
    for (const [chave, estado] of estados)
      if (!estado.linhas[0]?.isConnected) {
        estado.barra?.remove();
        estados.delete(chave);
      }
  }
  const observador = new MutationObserver(() => {
    if (!agendado) {
      agendado = true;
      queueMicrotask(atualizar);
    }
  });
  observador.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["hidden", "disabled"],
  });
  atualizar();
}
