export function mensagemOrcamento(
  cliente,
  data = new Date(),
  {
    loja = "Papelaria Futura",
    listaEscolar = false,
    totalCentavos = null,
  } = {},
) {
  const hora = data.getHours();
  const saudacao =
    hora < 12 ? "bom dia" : hora < 18 ? "boa tarde" : "boa noite";
  const nome = String(cliente ?? "").trim();
  const documento = listaEscolar
    ? "o orçamento da sua lista escolar"
    : "o orçamento";
  const valor =
    Number.isSafeInteger(totalCentavos) && totalCentavos >= 0
      ? "\nO valor total do orçamento é de " +
        new Intl.NumberFormat("pt-BR", {
          style: "currency",
          currency: "BRL",
        }).format(totalCentavos / 100) +
        "."
      : "";
  return [
    `Oi, ${saudacao}${nome ? ", " + nome : ""}! Tudo bem?`,
    `Me chamo Carlos Eduardo, da ${loja}.`,
    `Segue ${documento} em PDF para você conferir.${valor}`,
    "Se tiver outro orçamento, pode me mandar. Podemos cobrir a oferta!",
    "Qualquer dúvida ou ajuste, estou à disposição. Pode me procurar!",
  ].join("\n\n");
}
