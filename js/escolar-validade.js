const DIA = 86400000;
const formato = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Sao_Paulo",
});
function dia(texto) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(texto)))
    throw Error("Informe uma data de validade válida.");
  const [ano, mes, d] = texto.split("-").map(Number),
    n = Date.UTC(ano, mes - 1, d);
  if (new Date(n).toISOString().slice(0, 10) !== texto)
    throw Error("Informe uma data de validade válida.");
  return n;
}
export function validarValidadeEscolar(valor) {
  dia(valor);
  return valor;
}
function emissao(o, hoje) {
  const valor = o?.criadoEm?.toDate ? o.criadoEm.toDate() : o?.criadoEm;
  return formato.format(valor ? new Date(valor) : hoje);
}
export function validadeEscolar(o = {}, hoje = new Date()) {
  if (o?.validade) return validarValidadeEscolar(o.validade);
  return new Date(dia(emissao(o, hoje)) + 30 * DIA).toISOString().slice(0, 10);
}
export function dadosValidadeEscolar(o = {}, hoje = new Date()) {
  const data = validadeEscolar(o, hoje),
    dias = Math.max(0, Math.round((dia(data) - dia(emissao(o, hoje))) / DIA));
  return {
    data,
    dias,
    texto: dias + (dias === 1 ? " dia" : " dias"),
    formatada: data.split("-").reverse().join("/"),
  };
}
