import { mensagemOrcamento } from "./mensagem-orcamento.js";
import { telefoneParaWhatsapp } from "./telefone-cliente.js";

export function abrirEnvioEscolar(
  cliente,
  compartilhar,
  totalCentavos,
  { telefone = "", prepararPdf, baixarPdf } = {},
) {
  document.querySelector(".es-envio-cliente[open]")?.close();
  const dialog = document.createElement("dialog");
  dialog.className = "es-dialog es-envio-cliente";
  dialog.setAttribute("aria-labelledby", "es-envio-titulo");
  dialog.innerHTML =
    '<header class="modal-header"><h2 class="modal-title" id="es-envio-titulo">Enviar orçamento escolar ao cliente</h2><button type="button" class="modal-close" data-es="fechar" aria-label="Fechar">×</button></header><div class="modal-body es-form"><label class="field"><span class="field-label">WhatsApp do cliente</span><input id="es-envio-telefone" name="es-envio-telefone" type="tel" autocomplete="tel" class="field-input field-input--plain es-telefone-cliente" maxlength="30" placeholder="(61) 99999-9999"></label><p class="es-nota">Para guardar o número, preencha o telefone no cadastro da lista e clique em Salvar. Confira o destinatário antes de enviar.</p><label class="field"><span class="field-label">Mensagem para o cliente</span><textarea id="es-envio-mensagem" name="es-envio-mensagem" class="field-input field-input--plain es-mensagem-cliente" rows="8" maxlength="2000"></textarea></label><p class="es-nota" role="status">Copie a mensagem ou envie pelo WhatsApp.</p></div><footer class="modal-footer"><button type="button" class="btn-ghost" data-es="fechar">Fechar</button><button type="button" class="btn-secondary" data-es="copiar-mensagem-cliente">Copiar mensagem</button><button type="button" class="btn-secondary" data-es="whatsapp-mensagem-cliente">WhatsApp (só mensagem)</button><button type="button" class="btn-secondary" data-es="baixar-pdf-cliente" data-es-pdf>Baixar PDF</button><button type="button" class="btn-primary" data-es="whatsapp-pdf-cliente" data-es-pdf>WhatsApp + PDF</button><button type="button" class="btn-secondary" data-es="compartilhar-mensagem-cliente" data-es-pdf>Compartilhar PDF</button></footer>';
  const campo = dialog.querySelector("textarea"),
    numero = dialog.querySelector("input[type=tel]"),
    status = dialog.querySelector("[role=status]");
  numero.value = telefone;
  campo.value = mensagemOrcamento(cliente, new Date(), {
    listaEscolar: true,
    totalCentavos,
  });
  let arquivo,
    ocupado = false;
  const botoesPdf = [...dialog.querySelectorAll("[data-es-pdf]")];
  if (prepararPdf) {
    botoesPdf.forEach((b) => (b.disabled = true));
    status.textContent =
      "Preparando o PDF. Você já pode enviar a mensagem pelo WhatsApp.";
    Promise.resolve()
      .then(prepararPdf)
      .then((pdf) => {
        arquivo = pdf;
        if (!dialog.isConnected) return;
        botoesPdf.forEach((b) => (b.disabled = false));
        if (status.textContent.startsWith("Preparando o PDF."))
          status.textContent =
            "PDF pronto. Confira o destinatário antes de enviar.";
      })
      .catch((erro) => {
        if (dialog.isConnected)
          status.textContent =
            "Não foi possível preparar o PDF. Feche e abra Enviar para tentar novamente. " +
            (erro.message || "");
      });
  } else {
    botoesPdf
      .filter((b) => b.dataset.es !== "compartilhar-mensagem-cliente")
      .forEach((b) => (b.disabled = true));
  }
  function destino() {
    try {
      return (
        "https://wa.me/" +
        telefoneParaWhatsapp(numero.value) +
        "?text=" +
        encodeURIComponent(campo.value)
      );
    } catch (erro) {
      numero.focus();
      throw erro;
    }
  }
  function abrirWhatsapp(url) {
    window.open(url, "_blank", "noopener,noreferrer");
  }
  dialog.addEventListener("click", async (e) => {
    const botao = e.target.closest("button[data-es]");
    if (!botao || botao.disabled) return;
    const acao = botao.dataset.es;
    if (acao === "fechar") {
      dialog.close();
      return;
    }
    if (ocupado) return;
    ocupado = true;
    botao.disabled = true;
    try {
      if (acao === "copiar-mensagem-cliente") {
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
        status.textContent = copiou
          ? "Mensagem copiada. Cole na conversa com o cliente."
          : "Selecione o texto e copie a mensagem manualmente.";
      } else if (acao === "whatsapp-mensagem-cliente") {
        abrirWhatsapp(destino());
        status.textContent =
          "Conversa aberta no WhatsApp. Confira a mensagem e confirme o envio.";
      } else if (acao === "baixar-pdf-cliente") {
        baixarPdf(arquivo);
        status.textContent =
          "PDF baixado. Você pode anexá-lo à conversa com o cliente.";
      } else if (
        acao === "whatsapp-pdf-cliente" ||
        acao === "compartilhar-mensagem-cliente"
      ) {
        const url = acao === "whatsapp-pdf-cliente" ? destino() : null;
        if (arquivo && navigator.canShare?.({ files: [arquivo] })) {
          status.textContent =
            "Escolha o WhatsApp e o contato do cliente na janela de compartilhamento.";
          await navigator.share({
            files: [arquivo],
            text: campo.value,
            title: "Orçamento escolar — Papelaria Futura",
          });
          status.textContent =
            "Compartilhamento concluído. Confira o envio na conversa com o cliente.";
        } else if (arquivo) {
          baixarPdf(arquivo);
          if (url) abrirWhatsapp(url);
          status.textContent = url
            ? "PDF baixado. Anexe o arquivo na conversa do WhatsApp; a mensagem já está preenchida."
            : "PDF baixado. Anexe o arquivo e use Copiar mensagem para enviar o texto ao cliente.";
        } else {
          await compartilhar(campo.value);
          status.textContent =
            "Se o PDF foi baixado, anexe o arquivo e use Copiar mensagem para enviar o texto ao cliente.";
        }
      }
    } catch (erro) {
      status.textContent =
        erro.name === "AbortError"
          ? "Compartilhamento cancelado."
          : erro.message ||
            "Não foi possível preparar o envio. Tente novamente.";
    } finally {
      botao.disabled = false;
      ocupado = false;
    }
  });
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}
