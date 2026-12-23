import { telefoneParaWhatsapp } from "./telefone-cliente.js";

export const TELEFONE_PAPELARIA = "61 99918-4452";
export const WHATSAPP_PAPELARIA =
  "https://wa.me/" + telefoneParaWhatsapp(TELEFONE_PAPELARIA);
export const MAPS_PAPELARIA =
  "https://www.google.com/maps/place/papelaria+futura+centro/data=!4m2!3m1!1s0x9359984fe73052c3:0xb87b3d405488bf6d?sa=X&ved=1t:242&ictx=111";
export const AVALIAR_PAPELARIA =
  "https://www.google.com/maps/place/Futura+papelaria/@-16.2566149,-47.9574348,17z/data=!4m8!3m7!1s0x9359984fe73052c3:0xb87b3d405488bf6d!8m2!3d-16.2566149!4d-47.9574348!9m1!1b1!16s%2Fg%2F1wcxf524?entry=ttu&g_ep=EgoyMDI2MTIxNi4wIKXMDSoASAFQAw%3D%3D";
export const INSTAGRAM_PAPELARIA = {
  perfil: "@futurapapelaria",
  url: "https://www.instagram.com/futurapapelaria/",
};
export const CREDITO_DESENVOLVIMENTO = {
  texto: "Desenvolvido por @eduardo_xis",
  url: "https://www.instagram.com/eduardo_xis",
};

// O contato fica como texto no PDF, cobrindo o telefone antigo das artes.
// As posições acompanham a escala das imagens já usadas pelo projeto.
export function telefoneNaArte(pdf, arte, largura, y = 0) {
  const regioes = {
    cotacao: { base: 1126, x: 630, y: 192, w: 315, h: 49, tamanho: 15 },
    escolarCabecalho: {
      base: 1059,
      x: 417,
      y: 121,
      w: 240,
      h: 40,
      tamanho: 13,
      xLink: 385,
    },
    escolarRodape: {
      base: 1059,
      x: 830,
      y: 49,
      w: 214,
      h: 42,
      tamanho: 12,
      xLink: 788,
    },
  };
  const r = regioes[arte],
    escala = largura / r.base;
  const x = r.x * escala,
    top = y + r.y * escala,
    w = r.w * escala,
    h = r.h * escala;
  pdf.saveGraphicsState();
  pdf.setFillColor(0, 80, 171);
  pdf.roundedRect(x, top, w, h, 1, 1, "F");
  pdf.setFont("helvetica", "bold");
  let tamanho = r.tamanho;
  pdf.setFontSize(tamanho);
  while (pdf.getTextWidth(TELEFONE_PAPELARIA) > w - 3 && tamanho > 8)
    pdf.setFontSize((tamanho -= 0.25));
  pdf.setTextColor(255, 255, 255);
  pdf.text(TELEFONE_PAPELARIA, x + w / 2, top + h / 2, {
    align: "center",
    baseline: "middle",
  });
  pdf.restoreGraphicsState();
  const xLink = (r.xLink ?? r.x) * escala;
  pdf.link(xLink, top, x + w - xLink, h, { url: WHATSAPP_PAPELARIA });
}
