// Apresentação do PDF: não modifica cadastro, identificação ou valores.
const acentos = {
  lapis: "lápis",
  regua: "régua",
  reguas: "réguas",
  deposito: "depósito",
  depositos: "depósitos",
  plastico: "plástico",
  plasticos: "plásticos",
  plastica: "plástica",
  plasticas: "plásticas",
  catalogo: "catálogo",
  catalogos: "catálogos",
  pinceis: "pincéis",
  movel: "móvel",
  moveis: "móveis",
  pedagogico: "pedagógico",
  pedagogicos: "pedagógicos",
  pedagogica: "pedagógica",
  pedagogicas: "pedagógicas",
  elastico: "elástico",
  elasticos: "elásticos",
  elastica: "elástica",
  elasticas: "elásticas",
  lamina: "lâmina",
  laminas: "lâminas",
  materia: "matéria",
  materias: "matérias",
  acrilico: "acrílico",
  acrilica: "acrílica",
  metalico: "metálico",
  metalica: "metálica",
  atoxico: "atóxico",
  atoxica: "atóxica",
  numero: "número",
  numeros: "números",
  descricao: "descrição",
  emissao: "emissão",
  unitario: "unitário",
  unitaria: "unitária",
  observacao: "observação",
  observacoes: "observações",
  orcamento: "orçamento",
  pagina: "página",
  paginas: "páginas",
  luziania: "Luziânia",
  goias: "Goiás",
  nao: "não",
};

export function formatarTextoPdf(valor) {
  return String(valor ?? "")
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u00ad\u200b-\u200d\ufeff]/g, "")
    .split("\n")
    .map((linha) =>
      linha
        .replace(/[\t\p{Zs}]+/gu, " ")
        .replace(/ +([,.;:!?])/g, "$1")
        .replace(/([,;:!?])(?=\p{L})/gu, "$1 ")
        .replace(/\( +/g, "(")
        .replace(/ +\)/g, ")")
        .replace(/(\d)(g|ml|mm|cm)\b/gi, "$1 $2")
        .replace(/\p{L}+/gu, (palavra) => {
          const chave = palavra.toLocaleLowerCase("pt-BR");
          return Object.hasOwn(acentos, chave) ? acentos[chave] : palavra;
        })
        .trim(),
    )
    .join("\n")
    .replace(/\n{2,}/g, "\n")
    .trim()
    .toLocaleUpperCase("pt-BR");
}
