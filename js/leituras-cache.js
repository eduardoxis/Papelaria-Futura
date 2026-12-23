// Cache somente em memória. Nenhum dado financeiro é persistido no navegador.
export function colecoesRelacionadas(a, b) {
  if (!a || !b) return true;
  if (a.startsWith("@grupo:"))
    return b.startsWith("@grupo:")
      ? a === b
      : b.split("/").at(-1) === a.slice(7);
  if (b.startsWith("@grupo:")) return colecoesRelacionadas(b, a);
  return a === b || a.startsWith(b + "/") || b.startsWith(a + "/");
}
export function criarCacheLeituras({
  igual = (a, b) => a === b,
  agora = () => Date.now(),
  maximo = 200,
} = {}) {
  let entradas = [];
  const metricas = { consultas: 0, reaproveitadas: 0 };
  function invalidar(colecoes = null) {
    entradas = colecoes
      ? entradas.filter(
          (e) =>
            !colecoes.some((caminho) =>
              colecoesRelacionadas(e.colecao, caminho),
            ),
        )
      : [];
  }
  async function ler(
    chave,
    executar,
    { dono = "", colecao = "", ttl = 120000 } = {},
  ) {
    const instante = agora();
    entradas = entradas.filter((e) => e.pendente || e.ate > instante);
    const existente = entradas.find(
      (e) => e.dono === dono && igual(e.chave, chave),
    );
    if (existente) {
      metricas.reaproveitadas++;
      // Mantém as páginas mais usadas quando atingir o limite de memória.
      entradas = entradas.filter((e) => e !== existente);
      entradas.push(existente);
      return existente.promessa;
    }
    const entrada = { chave, dono, colecao, pendente: true, ate: 0 };
    metricas.consultas++;
    entrada.promessa = Promise.resolve()
      .then(executar)
      .then(
        (resultado) => {
          entrada.pendente = false;
          // Respostas offline/pending não viram resultados confirmados em cache.
          if (
            resultado?.sucesso === false ||
            resultado?.metadata?.fromCache ||
            resultado?.metadata?.hasPendingWrites
          ) {
            entradas = entradas.filter((e) => e !== entrada);
          } else entrada.ate = agora() + ttl;
          return resultado;
        },
        (erro) => {
          entradas = entradas.filter((e) => e !== entrada);
          throw erro;
        },
      );
    entradas.push(entrada);
    while (entradas.length > maximo) entradas.shift();
    return entrada.promessa;
  }
  return { ler, invalidar, metricas };
}
