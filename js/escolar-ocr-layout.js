// Reconstrói linhas pelas posições reais, mesmo quando o OCR lê a coluna
// de quantidades em um bloco separado da descrição.
export function textoPosicionadoOcr(dados) {
  if (!dados.tsv) return dados.text || "";
  const palavras = dados.tsv
    .split(/\r?\n/)
    .slice(1)
    .flatMap((linha) => {
      const c = linha.split("\t");
      const texto = c.slice(11).join(" ").trim();
      const [x, y, w, h] = c.slice(6, 10).map(Number);
      return c[0] === "5" &&
        texto &&
        [x, y, w, h].every(Number.isFinite) &&
        h > 0
        ? [{ texto, x, y, w, h, cy: y + h / 2 }]
        : [];
    });
  if (!palavras.length) return dados.text || "";
  const linhas = [];
  for (const palavra of palavras.sort((a, b) => a.cy - b.cy || a.x - b.x)) {
    let linha = linhas.find(
      (l) => Math.abs(l.cy - palavra.cy) <= Math.min(l.h, palavra.h) * 0.45,
    );
    if (!linha) {
      linha = { cy: palavra.cy, h: palavra.h, palavras: [] };
      linhas.push(linha);
    }
    linha.palavras.push(palavra);
  }
  const colunas = [];
  for (const linha of linhas) {
    linha.palavras.sort((a, b) => a.x - b.x);
    linha.palavras.forEach((p, i) => {
      const anterior = linha.palavras[i - 1];
      if (
        !/^\d{1,3}$/.test(p.texto) ||
        (anterior && p.x - anterior.x - anterior.w < p.h * 1.5)
      )
        return;
      let coluna = colunas.find((c) => Math.abs(c.x - p.x) < p.h * 1.5);
      if (!coluna) {
        coluna = { x: p.x, linhas: new Set() };
        colunas.push(coluna);
      }
      coluna.linhas.add(linha);
    });
  }
  const repetidas = colunas.filter((c) => c.linhas.size >= 3);
  return linhas
    .sort((a, b) => a.cy - b.cy)
    .flatMap((linha) => {
      const grupos = [[]];
      for (const palavra of linha.palavras) {
        const g = grupos.at(-1),
          ant = g.at(-1);
        const quantidade =
          repetidas.some((c) => Math.abs(c.x - palavra.x) < palavra.h * 1.5) &&
          /^\d{1,3}$/.test(palavra.texto);
        // Grandes espaços separam tabelas, mas não a quantidade de seu produto.
        const salto =
          ant &&
          palavra.x - ant.x - ant.w > palavra.h * 3 &&
          !/^\d{1,3}$/.test(g.map((p) => p.texto).join(" "));
        if (g.length && (quantidade || salto)) grupos.push([]);
        grupos.at(-1).push(palavra);
      }
      return grupos.map((g) => g.map((p) => p.texto).join(" "));
    })
    .join("\n");
}

// Localiza colunas de descrições repetidas, ancoradas em um cabeçalho QTD.
// Cada tabela é relida isoladamente, incluindo sua coluna numérica.
export function regioesTabelasOcr(dados, largura, altura) {
  if (!dados.tsv) return [];
  const registros = dados.tsv
    .split(/\r?\n/)
    .slice(1)
    .map((l) => l.split("\t"));
  const cabecalhos = registros
    .filter((c) => c[0] === "5" && /^Q[TI]D[.:]?$/i.test(c[11] || ""))
    .map((c) => ({ x: Number(c[6]), y: Number(c[7]), h: Number(c[9]) }));
  if (!cabecalhos.length) return [];
  const grupos = [];
  for (const c of registros.filter((c) => c[0] === "4")) {
    const [x, y, w, h] = c.slice(6, 10).map(Number);
    if (h < 10 || h > altura * 0.04 || w < h * 2) continue;
    let grupo = grupos.find((g) => Math.abs(g.x - x) < h * 0.8);
    if (!grupo) {
      grupo = { x, linhas: [] };
      grupos.push(grupo);
    }
    grupo.linhas.push({ x, y, w, h });
  }
  const candidatos = grupos
    .filter((g) => g.linhas.length >= 5)
    .sort((a, b) => b.linhas.length - a.linhas.length);
  const referencia = candidatos.find((g) =>
    cabecalhos.some((c) => g.x > c.x && g.x - c.x < c.h * 7),
  );
  if (!referencia) return [];
  const cab = cabecalhos.find(
    (c) => referencia.x > c.x && referencia.x - c.x < c.h * 7,
  );
  const margem = referencia.x - cab.x + cab.h * 1.4;
  const colunas = [
    referencia,
    ...candidatos.filter((g) => g.x > referencia.x + margem * 2),
  ]
    .filter(
      (g, i, a) =>
        !a.slice(0, i).some((o) => Math.abs(o.x - g.x) < margem * 1.5),
    )
    .sort((a, b) => a.x - b.x);
  if (colunas.length < 2 || colunas.length > 4) return [];
  return colunas
    .map((g, i) => {
      const linhas = g.linhas.sort((a, b) => a.y - b.y),
        h = linhas.map((l) => l.h).sort((a, b) => a - b)[
          Math.floor(linhas.length / 2)
        ];
      const continuas = [];
      for (const linha of linhas) {
        if (continuas.length && linha.y - continuas.at(-1).y > h * 3.5) break;
        continuas.push(linha);
      }
      const left = Math.max(0, Math.floor(g.x - margem)),
        top = Math.max(0, Math.floor(continuas[0].y - h * 1.5));
      const right =
        i + 1 < colunas.length
          ? colunas[i + 1].x - margem - 8
          : Math.min(largura, Math.max(...continuas.map((l) => l.x + l.w)) + h);
      const bottom = Math.min(
        altura,
        continuas.at(-1).y + continuas.at(-1).h + h,
      );
      return {
        left,
        top,
        width: Math.floor(right - left),
        height: Math.floor(bottom - top),
      };
    })
    .filter((r) => r.width > 0 && r.height > 0);
}
