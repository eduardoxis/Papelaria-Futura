// Painel vetorial discreto, com o total calculado do orçamento.
export function desenharResumoEscolar(
  pdf,
  { x, y, largura, total, validade, data, parcial = false },
) {
  const azul = [0, 53, 146],
    claro = [231, 242, 252],
    altura = 24;
  function texto(valor, px, py, tamanho, espaco, cor = azul, centro = false) {
    const t = String(valor)
      .replace(/\u00a0/g, " ")
      .toLocaleUpperCase("pt-BR");
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(tamanho);
    while (pdf.getTextWidth(t) > espaco && tamanho > 6) {
      tamanho -= 0.25;
      pdf.setFontSize(tamanho);
    }
    pdf.setTextColor(...cor);
    pdf.text(t, centro ? px + (espaco - pdf.getTextWidth(t)) / 2 : px, py);
  }
  const fundo = (px, py, w, h, cor) => {
    pdf.setFillColor(...cor);
    pdf.roundedRect(px, py, w, h, 2, 2, "F");
  };
  function icone(px, tipo) {
    const py = y + 7;
    pdf.setDrawColor(...azul);
    pdf.setFillColor(...azul);
    pdf.setLineWidth(0.45);
    if (tipo === "preco") {
      pdf.lines(
        [
          [4, -4],
          [3.5, 0],
          [0, 3.5],
          [-4, 4],
          [-3.5, -3.5],
        ],
        px,
        py + 5,
        [1, 1],
        "S",
        true,
      );
      pdf.circle(px + 6, py + 2.5, 0.55, "F");
      texto("$", px + 1.4, py + 7, 9, 5);
    } else if (tipo === "calendario") {
      pdf.roundedRect(px, py + 1.5, 8, 8, 0.8, 0.8, "S");
      pdf.line(px, py + 4, px + 8, py + 4);
      pdf.line(px + 2, py, px + 2, py + 3);
      pdf.line(px + 6, py, px + 6, py + 3);
      for (let i = 0; i < 2; i++)
        for (let j = 0; j < 2; j++)
          pdf.rect(px + 1.7 + i * 2.8, py + 5 + j * 2, 1.2, 1.2, "F");
    } else {
      pdf.circle(px + 4, py + 3, 3, "F");
      pdf.triangle(px + 1.5, py + 4.2, px + 6.5, py + 4.2, px + 4, py + 9, "F");
      pdf.setFillColor(255, 255, 255);
      pdf.circle(px + 4, py + 3, 1.2, "F");
      pdf.ellipse(px + 4, py + 10, 3.5, 0.8, "S");
    }
  }
  pdf.setFillColor(255, 255, 255);
  pdf.setDrawColor(244, 196, 28);
  pdf.setLineWidth(0.45);
  pdf.roundedRect(x, y, largura, altura, 4, 4, "FD");
  const a = x + largura * 0.325,
    b = x + largura * 0.615;
  pdf.setDrawColor(213, 225, 240);
  pdf.setLineWidth(0.3);
  pdf.line(a, y + 4, a, y + 20);
  pdf.line(b, y + 4, b, y + 20);
  icone(x + 4, "preco");
  icone(a + 4, "calendario");
  icone(b + 4, "local");
  const tx = x + 16,
    ty = a + 16,
    tz = b + 16;
  texto(
    parcial ? "TOTAL PARCIAL" : "VALOR TOTAL",
    tx,
    y + 7.5,
    9.5,
    a - tx - 3,
  );
  fundo(tx, y + 10, a - tx - 3, 9, azul);
  texto(total, tx + 2, y + 16.8, 18, a - tx - 7, [255, 255, 255], true);
  texto("VÁLIDO POR", ty, y + 7.5, 9, b - ty - 3);
  fundo(ty, y + 10, b - ty - 3, 9, claro);
  texto(validade, ty + 2, y + 16.5, 13, b - ty - 7, azul, true);
  texto("LUZIÂNIA/GO", tz, y + 7.5, 9.5, x + largura - tz - 3);
  fundo(tz, y + 10, x + largura - tz - 3, 9, claro);
  texto(data, tz + 2, y + 15.7, 7.8, x + largura - tz - 7, azul, true);
  return altura;
}
