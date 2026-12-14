// Regra solicitada pela loja: listas do CVO usam somente o bloco coletivo.
const normal = (valor) =>
  String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
export function colegioSomenteColetivo(texto) {
  return /\bcvo\b|\bvovo\s+olivia\b/.test(normal(texto));
}
const coletivo = (texto) => /\bcoletiv[oa]s?\b/.test(normal(texto));
const fimSecao = (texto) =>
  /\b(?:individual|individuais|especificos|aviamentos|higiene|observacoes)\b|materiais\s+nao\s+estruturados/.test(
    normal(texto),
  );

export function textoSomenteColetivo(texto) {
  const linhas = String(texto).split(/\r?\n/),
    selecionadas = [];
  let dentro = false;
  for (const linha of linhas) {
    // Cabeçalhos de duas colunas na mesma linha exigem seleção por posição.
    if (coletivo(linha) && fimSecao(linha)) return null;
    if (coletivo(linha)) {
      dentro = true;
      continue;
    }
    if (dentro && fimSecao(linha)) break;
    if (dentro) selecionadas.push(linha);
  }
  return dentro ? selecionadas.join("\n") : null;
}

function palavras(dados) {
  if (dados.palavras) return dados.palavras;
  return String(dados.tsv || "")
    .split(/\r?\n/)
    .slice(1)
    .flatMap((linha) => {
      const c = linha.split("\t"),
        [x, y, w, h] = c.slice(6, 10).map(Number);
      const texto = c.slice(11).join(" ").trim();
      return c[0] === "5" &&
        texto &&
        [x, y, w, h].every(Number.isFinite) &&
        w > 0 &&
        h > 0
        ? [{ texto, x, y, w, h }]
        : [];
    });
}

// Encontra o bloco pela posição do título e das colunas de quantidades.
// Nunca utiliza um recorte fixo de uma imagem específica.
export function regiaoColetiva(dados, largura, altura) {
  const tokens = palavras(dados),
    titulo = tokens.find((p) => coletivo(p.texto));
  if (!titulo || fimSecao(titulo.texto)) return null;
  const h = titulo.h,
    top = titulo.y + h;
  const numeros = tokens.filter((p) => /^\d{1,3}$/.test(p.texto) && p.y > top);
  const colunas = [];
  for (const p of numeros) {
    let c = colunas.find((c) => Math.abs(c.x - p.x) < h);
    if (!c) {
      c = { x: p.x, linhas: new Set() };
      colunas.push(c);
    }
    c.linhas.add(Math.round(p.y / h));
  }
  const seguinte = colunas
    .filter((c) => c.linhas.size >= 4 && c.x > titulo.x + titulo.w)
    .sort((a, b) => a.x - b.x)[0];
  const vizinha = tokens.some(
    (p) =>
      p.x > titulo.x + titulo.w &&
      Math.abs(p.y - titulo.y) < h * 2 &&
      fimSecao(p.texto),
  );
  if (!seguinte && vizinha) return null;
  const right = seguinte ? seguinte.x - h * 0.5 : largura;
  const anteriores = tokens.filter(
    (p) =>
      Math.abs(p.y - titulo.y) < h &&
      p.x < titulo.x &&
      /materia[il]/.test(normal(p.texto)),
  );
  const inicioTitulo = anteriores.length
    ? Math.min(...anteriores.map((p) => p.x))
    : titulo.x;
  const anterior = colunas
    .filter((c) => c.linhas.size >= 4 && c.x < inicioTitulo)
    .sort((a, b) => b.x - a.x)[0];
  const left = Math.max(0, anterior ? anterior.x - h : inicioTitulo - h * 5);
  const limites = tokens.filter(
    (p) =>
      p.y > top + h &&
      p.x >= left &&
      p.x < right &&
      (fimSecao(p.texto) || normal(p.texto) === "estruturados."),
  );
  const bottom = limites.length
    ? Math.min(...limites.map((p) => p.y)) - h * 0.3
    : altura;
  if (right <= left || bottom <= top) return null;
  return {
    left: Math.floor(left),
    top: Math.floor(top),
    width: Math.floor(right - left),
    height: Math.floor(bottom - top),
  };
}
