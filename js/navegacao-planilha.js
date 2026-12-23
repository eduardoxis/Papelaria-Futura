const SELETOR_CAMPO =
  'input[data-campo]:not([type="hidden"]):not([disabled]),select[data-campo]:not([disabled]),textarea[data-campo]:not([disabled])';
const SETAS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);

function cursorNoCampo(campo, tecla) {
  if (tecla !== "ArrowLeft" && tecla !== "ArrowRight") return false;
  if (!(
    campo instanceof HTMLInputElement || campo instanceof HTMLTextAreaElement
  ))
    return false;
  if (
    campo instanceof HTMLInputElement &&
    !["text", "search", "tel", "url", "password"].includes(campo.type)
  )
    return false;
  try {
    const inicio = campo.selectionStart,
      fim = campo.selectionEnd;
    if (inicio == null || fim == null) return false;
    if (inicio !== fim) return true;
    return tecla === "ArrowLeft" ? inicio > 0 : fim < campo.value.length;
  } catch {
    return false;
  }
}

export function instalarNavegacaoPlanilha(
  tbody,
  {
    seletorLinha = "tr[data-linha]",
    aoDescerUltima = null,
    antesFocar = null,
  } = {},
) {
  if (!tbody || tbody.dataset.navegacaoSetasInstalada === "true") return;
  tbody.dataset.navegacaoSetasInstalada = "true";
  tbody.addEventListener("keydown", (e) => {
    if (!SETAS.has(e.key)) return;
    const campo = e.target.closest(SELETOR_CAMPO);
    if (!campo || cursorNoCampo(campo, e.key)) return;
    const linhaAtual = campo.closest(seletorLinha);
    if (!linhaAtual) return;
    const linhas = Array.from(tbody.querySelectorAll(seletorLinha));
    const camposAtuais = Array.from(linhaAtual.querySelectorAll(SELETOR_CAMPO));
    const coluna = camposAtuais.indexOf(campo);
    if (coluna < 0) return;
    let linhaDestino = linhaAtual,
      indiceLinha = linhas.indexOf(linhaAtual),
      indiceColuna = coluna;
    if (e.key === "ArrowUp") indiceLinha--;
    if (e.key === "ArrowDown") indiceLinha++;
    if (e.key === "ArrowLeft") indiceColuna--;
    if (e.key === "ArrowRight") indiceColuna++;
    if (
      e.key === "ArrowDown" &&
      indiceLinha >= linhas.length &&
      aoDescerUltima
    ) {
      linhaDestino = aoDescerUltima(linhaAtual) || null;
    } else linhaDestino = linhas[indiceLinha] || null;
    e.preventDefault();
    if (!linhaDestino) return;
    const camposDestino = Array.from(
      linhaDestino.querySelectorAll(SELETOR_CAMPO),
    );
    const destino = camposDestino[indiceColuna];
    if (!destino || destino.disabled) return;
    antesFocar?.(linhaDestino, destino);
    destino.focus();
  });
}
