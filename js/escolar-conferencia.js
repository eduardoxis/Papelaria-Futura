import {
  extrairLinhas,
  quantidadeMil,
  MAX_ITENS,
  UNIDADES,
  limparNomeMaterial,
} from "./escolar-core.js";

export function dividirMaterial(item, texto) {
  const partes = extrairLinhas(texto);
  if (partes.length < 2)
    throw Error(
      "Escreva cada produto em uma linha separada e informe sua quantidade.",
    );
  return partes.map((p, i) => ({
    ...p,
    id: crypto.randomUUID(),
    original: item.original || texto,
    unidade: p.unidade || (!i && item.unidade) || "UN",
    unidadeInferida: !p.unidade && (!i ? Boolean(item.unidadeInferida) : true),
    produtoId: null,
    status: "nao_identificado",
    precoManualCentavos: null,
    motivo: "Material dividido: confira quantidade e associação.",
  }));
}
export function unirMateriais(anterior, atual) {
  return {
    ...anterior,
    texto: limparNomeMaterial(anterior.texto + " " + atual.texto),
    original: [
      anterior.original || anterior.texto,
      atual.original || atual.texto,
    ].join("\n"),
    produtoId: null,
    status: "nao_identificado",
    nome: null,
    precoManualCentavos: null,
    valorCentavos: null,
    subtotalCentavos: null,
    motivo:
      "Descrições unidas: quantidade anterior preservada. Revise o produto e o preço.",
  };
}
export function validarLeitura(itens) {
  const avisos = [];
  for (const [i, item] of itens.entries()) {
    if (item.quantidadePadrao || item.quantidade == null)
      avisos.push(
        "Material " + (i + 1) + ": quantidade não lida; usado 1 como padrão.",
      );
    const nomes =
      item.texto.match(
        /\b(?:l[áa]pis|cadernos?|tesoura|borrachas?|apontador|pincel|r[eé]gua)\b/gi,
      ) || [];
    if (
      new Set(nomes.map((n) => n.toLocaleLowerCase("pt-BR"))).size > 1 &&
      !/^(?:estojo|kit|conjunto)\b/i.test(item.texto)
    )
      avisos.push(
        "Material " +
          (i + 1) +
          ": pode conter mais de um produto. Confira ou utilize Dividir.",
      );
  }
  return avisos;
}

export function conferirLeitura(itens, avisos = [], sinal, arquivos = []) {
  return new Promise((resolve, reject) => {
    const dialog = document.createElement("dialog");
    dialog.className = "es-dialog es-conferencia";
    dialog.setAttribute("aria-labelledby", "es-conferencia-titulo");
    dialog.innerHTML =
      '<header class="modal-header"><h2 class="modal-title" id="es-conferencia-titulo">Conferir materiais antes de importar</h2><button type="button" class="modal-close" aria-label="Cancelar conferência">×</button></header><div class="es-conferencia-corpo"><p>Confira as quantidades e as características. Para dividir, escreva um produto por linha na descrição e clique em Dividir. Unir mantém a quantidade do material anterior. Após confirmar, os produtos serão pesquisados no catálogo.</p><p class="es-nota es-conferencia-avisos"></p><p role="alert" class="es-conferencia-erro"></p><div class="es-conferencia-itens"></div><button type="button" class="btn-secondary" data-adicionar>Adicionar material</button></div><footer class="modal-footer"><button type="button" class="btn-ghost" data-cancelar>Cancelar</button><button type="button" class="btn-primary" data-importar>Confirmar importação</button></footer>';
    const urls = [];
    if (arquivos.length) {
      const originais = document.createElement("details");
      originais.className = "es-conferencia-originais";
      const resumo = document.createElement("summary");
      resumo.textContent = "Visualizar documentos originais";
      originais.append(resumo);
      for (const arquivo of arquivos) {
        const url = URL.createObjectURL(arquivo);
        urls.push(url);
        const legenda = document.createElement("p");
        legenda.textContent = arquivo.name;
        originais.append(legenda);
        const pdf =
          arquivo.type === "application/pdf" || /\.pdf$/i.test(arquivo.name);
        const visual = document.createElement(pdf ? "iframe" : "img");
        visual.src = url;
        visual.title = arquivo.name;
        if (!pdf) visual.alt = arquivo.name;
        originais.append(visual);
      }
      dialog.querySelector(".es-conferencia-corpo").prepend(originais);
    }
    let rascunho = itens.map((i) => ({
        ...i,
        unidadeInferida: i.unidadeInferida ?? !i.unidade,
      })),
      concluido = false;
    const area = dialog.querySelector(".es-conferencia-itens"),
      erro = dialog.querySelector(".es-conferencia-erro");
    const falhar = (e) => {
      erro.textContent = e.message;
    };
    function lerCampos() {
      rascunho = [...area.children].map((linha, i) => {
        const texto = linha.querySelector("textarea").value.trim(),
          q = linha.querySelector("[data-quantidade]").value.trim();
        const quantidade = q ? quantidadeMil(q) : 1000;
        if (!texto || !quantidade)
          throw Error(
            "Confira descrição e quantidade do material " + (i + 1) + ".",
          );
        if (texto.length > 220 && !texto.includes("\n"))
          throw Error(
            "A descrição do material " +
              (i + 1) +
              " excede 220 caracteres. Confira se há produtos misturados.",
          );
        return {
          ...rascunho[i],
          texto,
          quantidade,
          unidadeInferida:
            linha.dataset.unidadeEditada !== "true" &&
            (rascunho[i].unidadeInferida ?? !rascunho[i].unidade),
          unidade:
            linha.querySelector("[data-unidade]").value.trim().toUpperCase() ||
            "UN",
        };
      });
    }
    function render() {
      area.replaceChildren();
      dialog.querySelector(".es-conferencia-avisos").textContent = [
        ...avisos,
        ...validarLeitura(rascunho),
      ]
        .slice(0, 40)
        .join("\n");
      rascunho.forEach((item, i) => {
        const linha = document.createElement("section");
        linha.className = "es-conferencia-item";
        linha.innerHTML =
          '<strong></strong><label for="es-conferencia-texto-' + i + '">Descrição<textarea id="es-conferencia-texto-' + i + '" name="es-conferencia-texto-' + i + '" rows="2" maxlength="1000"></textarea></label><div class="es-conferencia-numeros"><label for="es-conferencia-quantidade-' + i + '">Quantidade<input id="es-conferencia-quantidade-' + i + '" name="es-conferencia-quantidade-' + i + '" data-quantidade inputmode="decimal"></label><label for="es-conferencia-unidade-' + i + '">Unidade<select id="es-conferencia-unidade-' + i + '" name="es-conferencia-unidade-' + i + '" data-unidade aria-label="Unidade da lista">' +
          UNIDADES.map(
            (u) => '<option value="' + u + '">' + u + "</option>",
          ).join("") +
          '</select></label></div><div class="es-acoes"><button type="button" class="btn-secondary" data-dividir>Dividir</button><button type="button" class="btn-secondary" data-unir>Unir ao anterior</button><button type="button" class="btn-ghost" data-remover>Remover</button></div>';
        linha.querySelector("strong").textContent = "Material " + (i + 1);
        linha.querySelector("textarea").value = item.texto;
        linha.querySelector("[data-quantidade]").value =
          (item.quantidade ?? 1000) / 1000;
        linha.querySelector("[data-unidade]").value = item.unidade || "UN";
        linha.querySelector("[data-unidade]").oninput = () => {
          linha.dataset.unidadeEditada = "true";
        };
        linha.querySelector("[data-dividir]").onclick = () => {
          try {
            lerCampos();
            const novos = dividirMaterial(rascunho[i], rascunho[i].texto);
            if (rascunho.length + novos.length - 1 > MAX_ITENS)
              throw Error("Limite de 150 materiais.");
            rascunho.splice(i, 1, ...novos);
            render();
          } catch (e) {
            falhar(e);
          }
        };
        linha.querySelector("[data-unir]").disabled = i === 0;
        linha.querySelector("[data-unir]").onclick = () => {
          try {
            lerCampos();
            rascunho.splice(
              i - 1,
              2,
              unirMateriais(rascunho[i - 1], rascunho[i]),
            );
            render();
          } catch (e) {
            falhar(e);
          }
        };
        linha.querySelector("[data-remover]").onclick = () => {
          try {
            lerCampos();
            rascunho.splice(i, 1);
            render();
          } catch (e) {
            falhar(e);
          }
        };
        area.append(linha);
      });
      erro.textContent = "";
    }
    dialog.querySelector("[data-adicionar]").onclick = () => {
      try {
        lerCampos();
        if (rascunho.length >= MAX_ITENS)
          throw Error("Limite de 150 materiais.");
        rascunho.push({
          texto: "Novo material",
          quantidade: 1000,
          unidade: "UN",
        });
        render();
        area.lastElementChild.querySelector("textarea").focus();
      } catch (e) {
        falhar(e);
      }
    };
    const cancelar = () => dialog.close();
    dialog.querySelector(".modal-close").onclick = cancelar;
    dialog.querySelector("[data-cancelar]").onclick = cancelar;
    dialog.querySelector("[data-importar]").onclick = () => {
      try {
        lerCampos();
        if (!rascunho.length) throw Error("Adicione pelo menos um material.");
        if (rascunho.some((i) => i.texto.includes("\n")))
          throw Error(
            "Há descrições com várias linhas. Use Dividir para separar os produtos antes de importar.",
          );
        concluido = true;
        resolve(rascunho);
        dialog.close();
      } catch (e) {
        falhar(e);
      }
    };
    dialog.addEventListener(
      "close",
      () => {
        sinal?.removeEventListener("abort", cancelar);
        urls.forEach((url) => URL.revokeObjectURL(url));
        dialog.remove();
        if (!concluido)
          reject(new DOMException("Conferência cancelada.", "AbortError"));
      },
      { once: true },
    );
    sinal?.addEventListener("abort", cancelar, { once: true });
    document.body.append(dialog);
    render();
    dialog.showModal();
    if (sinal?.aborted) cancelar();
  });
}
