// Resumo visual apenas: os dados originais permanecem na linha e no banco.
export function prepararDetalhesRegistro(tabela, corpo) {
  tabela.removeAttribute("data-pf-cartoes");
  for (const linha of corpo.children) {
    if (linha.children.length < 2) continue;
    for (const celula of linha.children) {
      if (
        celula.querySelector(
          "button,a,input,select,textarea,.pf-registro-resumo",
        )
      )
        continue;
      const resumo = document.createElement("div");
      resumo.className = "pf-registro-resumo";
      resumo.append(...celula.childNodes);
      celula.append(resumo);
    }
    if (
      tabela.hasAttribute("data-pf-abrir-existente") ||
      linha.querySelector("[data-pf-abrir]")
    )
      continue;
    const abrir = document.createElement("button");
    abrir.type = "button";
    abrir.className = "btn-action btn-action--view";
    abrir.dataset.pfAbrir = "";
    abrir.textContent = "Abrir";
    abrir.setAttribute("aria-label", "Abrir informações completas do registro");
    abrir.onclick = (e) => {
      e.stopPropagation();
      mostrar(linha, tabela);
    };
    const celula = linha.lastElementChild;
    let acoes = celula.querySelector(
      ".td-actions-wrap,.vc-acoes,.pf-registro-acoes",
    );
    if (!acoes) {
      acoes = document.createElement("div");
      acoes.className = "pf-registro-acoes";
      acoes.append(...celula.childNodes);
      celula.append(acoes);
    }
    acoes.classList.add("pf-registro-acoes");
    acoes.append(abrir);
  }
}

function textoCompleto(celula, rotulo) {
  const badges = [...celula.querySelectorAll(".role-badge")];
  if (badges.length)
    return badges.map((el) => el.textContent.trim()).join(" · ");
  if (
    /^(nome|cliente|vendedor|operador)$/i.test(rotulo) &&
    celula.querySelector("strong")
  )
    return celula.querySelector("strong").textContent.trim();
  const copia = celula.cloneNode(true);
  copia
    .querySelectorAll(
      "[hidden],svg,[data-pf-abrir],script,style,.cotacao-acoes-extras button",
    )
    .forEach((el) => el.remove());
  copia.querySelectorAll("br").forEach((el) => el.replaceWith("\n"));
  return copia.textContent
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}
function icone(rotulo) {
  const caminhos = /e-?mail/i.test(rotulo)
    ? '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 6 9 7 9-7"/>'
    : /data|acesso|horário/i.test(rotulo)
      ? '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'
      : /perfil|cargo|status/i.test(rotulo)
        ? '<path d="m3 7 9-5 9 5-9 5-9-5Zm0 5 9 5 9-5M3 17l9 5 9-5"/>'
        : /nome|cliente|vendedor|operador/i.test(rotulo)
          ? '<circle cx="12" cy="7" r="4"/><path d="M4 22v-3a8 8 0 0 1 16 0v3"/>'
          : '<path d="M14 2H5v20h14V7l-5-5Z M14 2v6h5 M8 12h8 M8 16h8"/>';
  const el = document.createElement("span");
  el.className = "pf-detalhes-icone";
  el.setAttribute("aria-hidden", "true");
  el.innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
    caminhos +
    "</svg>";
  return el;
}
function mostrar(linha, tabela) {
  const origem = document.activeElement;
  const dialogo = document.createElement("dialog");
  dialogo.className = "pf-detalhes-registro";
  const cabecalho = document.createElement("header");
  cabecalho.className = "pf-detalhes-cabecalho";
  const titulo = document.createElement("h2");
  titulo.id = "pf-detalhes-" + crypto.randomUUID();
  titulo.textContent = "Informações completas";
  dialogo.setAttribute("aria-labelledby", titulo.id);
  const x = document.createElement("button");
  x.type = "button";
  x.className = "pf-detalhes-fechar";
  x.textContent = "×";
  x.setAttribute("aria-label", "Fechar informações completas");
  x.onclick = () => dialogo.close();
  cabecalho.append(titulo, x);
  dialogo.append(cabecalho);
  const conteudo = document.createElement("div");
  conteudo.className = "pf-detalhes-conteudo";
  const lista = document.createElement("dl");
  const titulos = [...tabela.querySelectorAll("thead tr:last-child th")].map(
    (t) => t.textContent.trim(),
  );
  [...linha.children].forEach((celula, i) => {
    const rotulo = titulos[i] || "";
    if (
      /ações|selecionar/i.test(rotulo) ||
      celula.querySelector("input,select,textarea") ||
      (!rotulo && celula.querySelector("button"))
    )
      return;
    const campo = document.createElement("div");
    campo.className = "pf-detalhes-campo";
    const nome = document.createElement("dt"),
      valor = document.createElement("dd");
    const nomeTexto = rotulo || "Campo " + (i + 1);
    nome.append(icone(nomeTexto), document.createTextNode(nomeTexto));
    valor.textContent = textoCompleto(celula, rotulo) || "—";
    campo.append(nome, valor);
    lista.append(campo);
  });
  conteudo.append(lista);
  dialogo.append(conteudo);
  const rodape = document.createElement("footer");
  rodape.className = "pf-detalhes-rodape";
  const fechar = document.createElement("button");
  fechar.type = "button";
  fechar.className = "btn-primary";
  fechar.textContent = "Fechar";
  fechar.onclick = () => dialogo.close();
  for (const original of linha.querySelectorAll(
    ".cotacao-acoes-extras button",
  )) {
    const acao = document.createElement("button");
    acao.type = "button";
    acao.className = "btn-secondary";
    acao.textContent =
      original.getAttribute("aria-label") || original.textContent.trim();
    acao.onclick = () => {
      dialogo.addEventListener("close", () => original.click(), { once: true });
      dialogo.close();
    };
    rodape.append(acao);
  }
  rodape.append(fechar);
  dialogo.append(rodape);
  dialogo.addEventListener(
    "close",
    () => {
      dialogo.remove();
      if (origem?.isConnected) origem.focus({ preventScroll: true });
    },
    { once: true },
  );
  document.body.append(dialogo);
  dialogo.showModal();
  x.focus({ preventScroll: true });
}
