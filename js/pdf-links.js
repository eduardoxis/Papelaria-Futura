const ascii = (texto) =>
  Uint8Array.from(texto, (caractere) => caractere.charCodeAt(0));

// Pede aos leitores de PDF que abram cada destino externo em uma nova janela/aba.
export function blobPdfComLinksNovaAba(doc) {
  const origem = new Uint8Array(doc.output("arraybuffer"));
  const marcador = ascii("/S /URI /URI (");
  const adicionar = ascii(" /NewWindow true");
  const bytes = [];

  for (let i = 0; i < origem.length;) {
    let encontrado = i + marcador.length <= origem.length;
    for (let j = 0; encontrado && j < marcador.length; j++) {
      if (origem[i + j] !== marcador[j]) encontrado = false;
    }
    if (!encontrado) {
      bytes.push(origem[i++]);
      continue;
    }

    let fim = i + marcador.length;
    for (; fim < origem.length; fim++) {
      if (origem[fim] !== 41) continue;
      let barras = 0;
      for (
        let anterior = fim - 1;
        anterior >= i && origem[anterior] === 92;
        anterior--
      )
        barras++;
      if (barras % 2 === 0) break;
    }
    if (fim >= origem.length) {
      bytes.push(origem[i++]);
      continue;
    }

    while (i <= fim) bytes.push(origem[i++]);
    bytes.push(...adicionar);
  }

  return new Blob([Uint8Array.from(bytes)], { type: "application/pdf" });
}
