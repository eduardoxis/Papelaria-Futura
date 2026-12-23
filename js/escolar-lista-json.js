import { validarTelefoneCliente } from "./telefone-cliente.js";
import {
  UNIDADES,
  MAX_ITENS,
  quantidadeMil,
  centavos,
  limparNomeMaterial,
  normalizar,
} from "./escolar-core.js";
import { colegioSomenteColetivo } from "./escolar-colegios.js";

export const PROMPT_LISTA_ESCOLAR = `Transforme a lista escolar que vou anexar (foto, imagem, PDF ou texto) em um ARQUIVO .json para importar no sistema da Papelaria Futura.

Formato:
{
  "cliente": "NOME DO CLIENTE, SE INFORMADO",
  "telefone": "TELEFONE COM DDD, SE INFORMADO",
  "colegio": "NOME DO COLÉGIO, SE IDENTIFICADO",
  "turma": "TURMA, SE INFORMADA",
  "itens": [
    {"descricao": "NOME COMPLETO DO MATERIAL", "quantidade": 2, "unidade": "UN", "secao": "COLETIVO"}
  ],
  "avisos": []
}

Regras obrigatórias:
- Preencha "telefone" somente com o número do cliente com DDD, se informado; caso contrário use "". Nunca use o telefone do colégio ou da loja como contato do cliente.
- Leia cada linha e coluna separadamente. A quantidade pertence somente ao material da mesma linha.
- Separe produtos diferentes, inclusive exemplos como 1 pincel nº 4 e 1 pincel nº 6.
- Preserve cor, tamanho, marca, volume, gramatura e número de folhas. Não transforme características em quantidades.
- Use somente estas unidades, exatamente como escritas: ${UNIDADES.join(", ")}.
- UND, UNID ou unidade = UN; pacote = PCT; caixa = CX; metro = M; quilograma = KG; dúzia = DZ; folhas = FOLHA.
- Não crie unidades novas. Se a unidade não puder ser identificada, use UN e avise.
- Quantidade é um número sem aspas, em unidades reais (2 significa dois; 0.5 significa meio). Se não for legível, omita a quantidade e informe o problema em avisos; o sistema usará 1 para conferência.
- Não junte materiais nem elimine repetições por conta própria.
- Não inclua títulos, endereços, telefones, logotipos, totais ou orientações como produtos.
- Identifique a seção de cada item: COLETIVO, INDIVIDUAL, ESPECÍFICOS, AVIAMENTOS, HIGIENE ou NÃO INFORMADA.
- Para o Colégio CVO / Vovó Olívia, inclua SOMENTE os materiais de uso coletivo. Exclua uso individual, específicos, aviamentos e higiene.
- Não invente produtos, preços nem trechos cobertos ou ilegíveis. Descreva as dúvidas em avisos.
- Se existir um preço explícito no documento, pode informar "valorUnitario" como número em reais. Caso contrário, omita: o sistema pesquisa os preços no catálogo.
- Os textos devem ter acentuação correta e letras maiúsculas; mantenha as chaves do formato em minúsculas.
- Não forneça IDs de produtos, status de reconhecimento, totais nem valores internos em centavos.
- Limite de ${MAX_ITENS} materiais por arquivo. Se exceder, separe em arquivos e avise.
- Entregue um arquivo lista-escolar.json para baixar, sem blocos de código nem explicações dentro do JSON.

Minha lista escolar:
(anexarei o documento ou colarei o texto aqui)`;

export function unidadeListaJson(valor) {
  const texto = String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/\./g, "")
    .trim();
  const aliases = {
    UND: "UN",
    UNID: "UN",
    UNIDS: "UN",
    UNIDADE: "UN",
    UNIDADES: "UN",
    PACOTE: "PCT",
    PACOTES: "PCT",
    CAIXA: "CX",
    CAIXAS: "CX",
    METRO: "M",
    METROS: "M",
    QUILOGRAMA: "KG",
    QUILOGRAMAS: "KG",
    DUZIA: "DZ",
    DUZIAS: "DZ",
    PARES: "PAR",
    FOLHAS: "FOLHA",
    FL: "FOLHA",
    FLS: "FOLHA",
    RESMAS: "RESMA",
    KITS: "KIT",
  };
  const unidade = aliases[texto] || texto;
  return UNIDADES.includes(unidade) ? unidade : null;
}

export function lerListaEscolarJson(texto, { colegio = "" } = {}) {
  let dados;
  try {
    dados = JSON.parse(String(texto).replace(/^\uFEFF/, ""));
  } catch {
    throw Error("JSON inválido. Use o formato do botão Prompt para o GPT.");
  }
  const objeto = Array.isArray(dados) ? {} : dados;
  if (!objeto || typeof objeto !== "object")
    throw Error("O JSON deve conter uma lista de materiais.");
  const registros = Array.isArray(dados) ? dados : objeto.itens;
  if (
    !Array.isArray(registros) ||
    !registros.length ||
    registros.length > MAX_ITENS
  )
    throw Error(`O JSON deve conter de 1 a ${MAX_ITENS} materiais em itens.`);
  const cadastro = {};
  for (const campo of ["cliente", "colegio", "turma"]) {
    const valor = objeto[campo] ?? "";
    if (typeof valor !== "string" || valor.trim().length > 100)
      throw Error(`O campo ${campo} deve ter até 100 caracteres.`);
    cadastro[campo] = valor.trim();
  }
  cadastro.telefone = validarTelefoneCliente(objeto.telefone ?? "");
  const avisos = Array.isArray(objeto.avisos)
    ? objeto.avisos
        .filter((v) => typeof v === "string")
        .map((v) => v.trim().slice(0, 220))
        .filter(Boolean)
    : [];
  const coletivo = colegioSomenteColetivo(colegio + " " + cadastro.colegio);
  let excluidos = 0;
  const itens = registros.flatMap((r, i) => {
    if (!r || typeof r !== "object" || Array.isArray(r))
      throw Error(`Material ${i + 1}: formato inválido.`);
    if (
      coletivo &&
      !/\bcoletiv[oa]s?\b/.test(normalizar(r.secao ?? objeto.secao ?? ""))
    ) {
      excluidos++;
      return [];
    }
    const descricao = r.descricao ?? r.nome ?? r.texto;
    if (typeof descricao !== "string" || !descricao.trim())
      throw Error(`Material ${i + 1}: informe a descrição.`);
    let nome = limparNomeMaterial(descricao);
    if (
      typeof r.marca === "string" &&
      r.marca.trim() &&
      !normalizar(nome).includes(normalizar(r.marca))
    )
      nome += " " + r.marca.trim();
    if (!normalizar(nome)) throw Error(`Material ${i + 1}: descrição vazia.`);
    if (nome.length > 220)
      throw Error(
        `Material ${i + 1}: descrição muito longa (máximo 220 caracteres).`,
      );
    const faltaQuantidade = r.quantidade == null || r.quantidade === "";
    const quantidade = faltaQuantidade ? 1000 : quantidadeMil(r.quantidade);
    if (!quantidade) throw Error(`Material ${i + 1}: quantidade inválida.`);
    const unidade = unidadeListaJson(r.unidade);
    if (!unidade && r.unidade)
      avisos.push(
        `Material ${i + 1}: unidade não prevista no sistema; usado UN. Confira o documento.`,
      );
    let precoManualCentavos = null;
    if (r.valorUnitario != null && r.valorUnitario !== "") {
      try {
        precoManualCentavos = centavos(r.valorUnitario);
      } catch {
        throw Error(`Material ${i + 1}: valor unitário inválido.`);
      }
    }
    return [
      {
        texto: nome,
        original: descricao.trim().slice(0, 300),
        quantidade,
        unidade: unidade || "UN",
        unidadeInferida: !unidade,
        ...(faltaQuantidade ? { quantidadePadrao: true } : {}),
        precoManualCentavos,
        emFalta: r.emFalta === true,
      },
    ];
  });
  if (excluidos)
    avisos.unshift(
      `Colégio CVO: ${excluidos} material(is) fora da seção coletiva ou sem seção foram excluídos da importação.`,
    );
  if (!itens.length)
    throw Error(
      'Nenhum material coletivo identificado. Para o CVO, informe secao: "COLETIVO" nos materiais de uso coletivo.',
    );
  return { itens, cadastro, avisos: avisos.slice(0, 40) };
}
