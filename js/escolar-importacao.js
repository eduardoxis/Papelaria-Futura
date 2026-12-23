import { centavos, normalizar } from "./escolar-core.js";

export function lerCatalogo(texto, json) {
  texto = texto.replace(/^\uFEFF/, "");
  if (json) {
    const conteudo = JSON.parse(texto);
    if (!Array.isArray(conteudo))
      throw new Error("O JSON deve conter uma lista de produtos.");
    return conteudo;
  }
  const primeira = texto.split(/\r?\n/)[0];
  const delimitador = primeira.includes(";") ? ";" : ",";
  const registros = [];
  let linha = [],
    campo = "",
    aspas = false;
  for (let pos = 0; pos < texto.length; pos++) {
    const letra = texto[pos];
    if (letra === '"') {
      if (aspas && texto[pos + 1] === '"') {
        campo += '"';
        pos++;
      } else if (aspas || !campo.trim()) aspas = !aspas;
      else campo += letra;
    } else if (
      !aspas &&
      (letra === delimitador || letra === "\n" || letra === "\r")
    ) {
      linha.push(campo);
      campo = "";
      if (letra !== delimitador) {
        if (linha.some((v) => v.trim())) registros.push(linha);
        if (letra === "\r" && texto[pos + 1] === "\n") pos++;
        linha = [];
      }
    } else campo += letra;
  }
  if (aspas) throw new Error("O CSV tem aspas sem fechamento.");
  if ([...linha, campo].some((v) => v.trim()))
    registros.push([...linha, campo]);
  const cab = (registros.shift() ?? []).map((v) =>
    normalizar(v).replaceAll(" ", ""),
  );
  const chaves = ["nome", "unidade", "valorUnitario"];
  const colunas = chaves.map((v) => cab.indexOf(v.toLowerCase()));
  if (colunas.includes(-1))
    throw new Error("O cabeçalho deve conter nome, unidade e valorUnitario.");
  return registros.map((reg) =>
    Object.fromEntries(chaves.map((v, i) => [v, reg[colunas[i]]])),
  );
}

export function revisarImportacao(registros, catalogo) {
  if (!registros.length || registros.length > 200)
    throw new Error("Importe de 1 a 200 produtos por arquivo.");
  const chave = (p) => normalizar(p.nome) + "|" + normalizar(p.unidade);
  const existentes = new Set(catalogo.map(chave)),
    vistos = new Set();
  return registros.map((registro) => {
    const r = registro && typeof registro === "object" ? registro : {};
    const produto = {
      nome: String(r.nome ?? "").trim(),
      unidade: String(r.unidade ?? "")
        .trim()
        .toUpperCase(),
      valorUnitario: r.valorUnitario,
    };
    let erro = "";
    try {
      centavos(produto.valorUnitario);
      if (
        typeof r.nome !== "string" ||
        !normalizar(produto.nome) ||
        produto.nome.length > 180 ||
        !/^[\p{L}\d][\p{L}\d ./²³-]{0,23}$/u.test(produto.unidade)
      )
        throw new Error("Nome ou unidade inválidos.");
    } catch (e) {
      erro = e.message;
    }
    const k = chave(produto);
    const nota =
      erro ||
      (vistos.has(k)
        ? "Repetido no arquivo"
        : existentes.has(k)
          ? "Já cadastrado"
          : "Novo");
    if (!erro) vistos.add(k);
    return { produto, erro, nota };
  });
}
