export const UNIDADES = [
  "UN",
  "CX",
  "PCT",
  "RESMA",
  "KIT",
  "DZ",
  "PAR",
  "KG",
  "M",
  "FOLHA",
];
export const MAX_ITENS = 150;

// Remove marcadores da lista sem apagar medidas e características do produto.
export function limparNomeMaterial(valor) {
  return String(valor ?? "")
    .trim()
    .replace(/^(?:(?:\(\s*[xX]?\s*\)|\[\s*[xX]?\s*\]|[☐☑□✓✔•●▪*])\s*)+/u, "")
    .replace(/^(?:\(\s*\d+\s*\)|\[\s*\d+\s*\])\s*[-.:]?\s*/u, "")
    .replace(/^\d+\s*[-–—.):]\s*(?=\p{L})/u, "")
    .replace(/^[—–-]+\s*/u, "")
    .replace(/[()[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizar(texto) {
  return String(texto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/(\d)\s*(gramas?|gr|g)\b/g, "$1 g")
    .replace(/(\d)\s*ml\b/g, "$1 ml")
    .replace(/\b(?:fls?|folhas?)\b/g, "folha")
    .replace(/\b(?:tesourinhas?|tesouras)\b/g, "tesoura")
    .replace(
      /\b(?:apontadores|depositos|blocos|bastoes)\b/g,
      (v) =>
        ({
          apontadores: "apontador",
          depositos: "deposito",
          blocos: "bloco",
          bastoes: "bastao",
        })[v],
    )
    .replace(
      /\b(?:cadernos|borrachas|pretos|brancos|brancas|canetas|liras|colas|lapiseiras|resmas|cores)\b/g,
      (v) => (v === "cores" ? "cor" : v.slice(0, -1)),
    )
    .replace(/\bcademo(s)?\b/g, "caderno")
    .replace(
      /\blapis (?:de escrever|grafite(?: para escrita)?)\b/g,
      "lapis preto",
    )
    .replace(/n[º°]\s*/g, " ")
    .replace(/\b(?:sulfite|de|da|do|com|para|no)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

// Chave de leitura separada dos nomes e das chaves antigas do catálogo.
function textoReconhecimento(valor) {
  return normalizar(limparNomeMaterial(separarUnidade(valor).texto))
    .replace(/\b(?:pinceis|pincels)\b/g, "pincel")
    .replace(/\b(?:plasticas|plasticos)\b/g, "plastico")
    .replace(/\bplastica\b/g, "plastico")
    .replace(/\bpotes\b/g, "pote")
    .replace(/\bplacas\b/g, "placa")
    .replace(
      /\b(?:grandes|pequenos|pequenas|transparentes|finos|finas|grossos|grossas)\b/g,
      (v) =>
        ({
          grandes: "grande",
          pequenos: "pequeno",
          pequenas: "pequeno",
          transparentes: "transparente",
          finos: "fino",
          finas: "fina",
          grossos: "grosso",
          grossas: "grossa",
        })[v],
    )
    .replace(
      /\b(?:preta|branca|amarela|vermelha|roxa|dourada|alaranjada)\b/g,
      (c) =>
        ({
          preta: "preto",
          branca: "branco",
          amarela: "amarelo",
          vermelha: "vermelho",
          roxa: "roxo",
          dourada: "dourado",
          alaranjada: "alaranjado",
        })[c],
    )
    .replace(/\b(?:na|nas|nos|ao|a|o)\b/g, " ")
    .replace(
      /\bcor (?=azul|preto|branco|amarelo|vermelho|verde|rosa|cinza|laranja|alaranjado)/g,
      "",
    )
    .trim()
    .replace(/\s+/g, " ");
}
export function chaveAprendizado(texto) {
  const nome = textoReconhecimento(texto);
  if (!nome) return "";
  return (
    nome.split(" ").filter(Boolean).sort().join(" ") +
    "|" +
    [...caracteristicas(nome)].sort().join("|")
  );
}

export function centavos(valor) {
  const texto = String(valor ?? "")
    .trim()
    .replace(/^R\$\s*/, "");
  const decimal = texto.includes(",")
    ? texto.replace(/\.(?=\d{3}(?:\.|,))/g, "").replace(",", ".")
    : texto;
  if (!/^\d{1,5}(?:\.\d{1,2})?$/.test(decimal))
    throw new Error(
      "Valor unitário inválido. Informe até duas casas decimais.",
    );
  const [inteiro, parte = ""] = decimal.split(".");
  const resultado = Number(inteiro) * 100 + Number(parte.padEnd(2, "0"));
  if (resultado > 1000000)
    throw new Error("O valor unitário máximo é R$ 10.000,00.");
  return resultado;
}

export function quantidadeMil(valor) {
  const texto = String(valor ?? "")
    .trim()
    .replace(",", ".");
  if (!/^\d{1,5}(?:\.\d{1,3})?$/.test(texto)) return null;
  const [inteiro, parte = ""] = texto.split(".");
  const mil = Number(inteiro) * 1000 + Number(parte.padEnd(3, "0"));
  return mil > 0 && mil <= 10000000 ? mil : null;
}

export const moeda = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});
export function subtotal(quantidade, preco) {
  return Math.floor((quantidade * preco + 500) / 1000);
}
export function subtotalItemEscolar(item, preco = item.valorCentavos) {
  if (item.emFalta) return 0;
  return item.quantidade && preco != null
    ? subtotal(item.quantidade, preco)
    : null;
}

// Agrupa apenas a apresentação do PDF, preservando os itens e valores originais.
export function agruparItensPdfEscolar(itens) {
  const linhas = [],
    grupos = new Map();
  for (const item of itens) {
    const descricao =
      limparNomeMaterial(item.nome) || limparNomeMaterial(item.texto);
    if (!descricao && !(!item.emFalta && item.subtotalCentavos > 0)) continue;
    const preco = item.valorCentavos ?? item.precoManualCentavos ?? null;
    const nomeChave = descricao
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase("pt-BR");
    const chave = descricao
      ? JSON.stringify([
          nomeChave,
          String(item.unidade || "UN")
            .trim()
            .toUpperCase(),
          preco,
          Boolean(item.emFalta),
        ])
      : null;
    const anterior = chave && grupos.get(chave);
    if (anterior) {
      anterior.item.quantidade += item.quantidade ?? 1000;
      anterior.item.subtotalCentavos =
        Number.isSafeInteger(anterior.item.subtotalCentavos) &&
        Number.isSafeInteger(item.subtotalCentavos)
          ? anterior.item.subtotalCentavos + item.subtotalCentavos
          : null;
    } else {
      const linha = {
        item: { ...item, quantidade: item.quantidade ?? 1000 },
        descricao: descricao || "Material sem descrição",
        preco,
      };
      linhas.push(linha);
      if (chave) grupos.set(chave, linha);
    }
  }
  return linhas;
}

const unidadesTexto = {
  un: "UN",
  und: "UN",
  unid: "UN",
  unids: "UN",
  unidade: "UN",
  unidades: "UN",
  cx: "CX",
  caixa: "CX",
  caixas: "CX",
  pct: "PCT",
  pacote: "PCT",
  pacotes: "PCT",
  resma: "RESMA",
  resmas: "RESMA",
  kit: "KIT",
  kits: "KIT",
  dz: "DZ",
  duzia: "DZ",
  duzias: "DZ",
  par: "PAR",
  pares: "PAR",
  kg: "KG",
  m: "M",
  metro: "M",
  metros: "M",
  folha: "FOLHA",
  folhas: "FOLHA",
  fls: "FOLHA",
  fl: "FOLHA",
};
const material =
  /\b(lapis|canet\w*|cola|caderno\w*|borracha\w*|papel|cartolina|tesour\w*|regua|fita|pasta\w*|massa|pinc[eé]is|pincel|tinta|estojo|apontador|etiqueta|giz|livro|dicionario|mochila|plastico|agenda|compasso|envelop\w*|grafite|grampeador|palito|crepom|eva|algodao|clips|grampo|alfabeto|brinquedo|durex|tnt|elastex|bastao|feltro|soprador\w*)\b/;

// A unidade da coluna do documento não faz parte do nome do produto.
// Preserva medidas como "90 g" e embalagens descritas como "12 un".
function separarUnidade(texto) {
  const sufixo = String(texto)
    .trim()
    .match(/^(.*?)\s+([\p{L}.]+)$/u);
  const unidade = sufixo && unidadesTexto[normalizar(sufixo[2])];
  if (!unidade || !sufixo[1] || /\d$/.test(sufixo[1]))
    return { texto, unidade: null };
  return { texto: sufixo[1].trim(), unidade };
}

export function extrairLinhas(texto, { avisos = [] } = {}) {
  let instrucoes = false;
  const preparadas = [];
  let duvidosas = 0,
    corrigidas = 0;
  const cabecalho =
    /\b(instituto|igreja|presbiteriana|dobrasil|sugestao de materiais|pre escola|material coletivo|material de uso diario|trazer a lista|conferencia na escola)\b/;
  const secao =
    /^(material coletivo|material (?:de )?uso|materiais individuais|materiais coletivos)\b/;
  const limpar = (bruta) => {
    let linha = bruta
      .trim()
      .replace(/^(?:(?:\(\s*[xX]?\s*\)|\[\s*[xX]?\s*\]|[☐☑□✓✔])\s*)+/u, "")
      .replace(/^[*•●▪–—-]+\s*/, "");
    linha = linha.replace(/^[eo]\s+(?=[0-9OIl|]{1,3}(?:\s|\p{L}))/u, "");
    linha = linha.replace(/^([0-9OoIl|]{1,3})(?=\s|$)/u, (v) => {
      const n = v.replace(/[Oo]/g, "0").replace(/[Il|]/g, "1");
      if (!/[0-9]/.test(n) || Number(n) === 0) return v;
      if (n !== v) corrigidas++;
      return n + " ";
    });
    linha = linha.replace(/^[Oo][Il|](?=\p{L})/u, () => {
      corrigidas++;
      return "01 ";
    });
    return linha.replace(/^(\d+)\s*(?=\p{L})/u, "$1 ");
  };
  const ignorar = (linha) => {
    const chave = normalizar(linha);
    if (secao.test(chave)) instrucoes = false;
    if (/^(observacoes importantes|orientacoes|recomendacoes)\b/.test(chave))
      instrucoes = true;
    return (
      instrucoes ||
      !chave ||
      cabecalho.test(chave) ||
      /^(lista|materiais escolares|escola|colegio|alun[oa]|turma|serie|professor(?:a|es)?|telefone|nome|ano letivo|responsavel|observa(?:cao|coes)|quantidades?|qtd|descricao|pagina|total|subtotal|unidade|endereco|av\b|rua\b|luziania\b|email\b|e mail\b)\b/.test(
        chave,
      ) ||
      /@|https?:|gmail\.com|hotmail\.com|\bCEP\b|\bFone\b|\b\d{3}\.\d{3}\.\d{3}-\d{2}\b|\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b|\b\d{4,5}-\d{4}\b/i.test(
        linha,
      ) ||
      /^\d+\s*[ºª]\s*(ano|s[eé]rie)\b/i.test(linha)
    );
  };
  // Reúne continuações de descrição, sem juntar duas linhas de materiais.
  // Só divide números de novos materiais; "12 unidades" e "48 folhas" são características.
  const novoMaterial =
    "(?:l[áa]pis|borrachas?|apontador(?:es)?|canetas?|cadernos?|cola|tesoura|pasta|livro|agenda|caixa|resma|bloco|envelopes?|fita|cartolina|papel|giz|r[ée]gua|pinc(?:el|[eé]is)|metros?|folhas? de|EVA|TNT)\\b";
  const separar = new RegExp(
    "(?:[,;]\\s*(?:e\\s+)?|\\s+e\\s+|(?<=\\d)e\\s*)(?=[0-9OoIl|]{1,3}\\s*" +
      novoMaterial +
      ")",
    "giu",
  );
  const itens = String(texto ?? "")
    .split(/\r?\n/)
    .flatMap((linha) => {
      const celulas = linha
        .split(/\t+/)
        .map((t) => t.trim())
        .filter(Boolean);
      const trechos = [];
      for (let i = 0; i < celulas.length; i++) {
        if (
          /^[0-9OoIl|]{1,3}(?:[,.]\d{1,3})?$/.test(celulas[i]) &&
          /\p{L}/u.test(celulas[i + 1] || "")
        )
          trechos.push(celulas[i] + " " + celulas[++i]);
        else trechos.push(celulas[i]);
      }
      const colunasIndependentes =
        trechos.length > 1 &&
        trechos.every((t) => /\p{L}/u.test(t) && /^\s*\d+\s+\p{L}/u.test(t));
      return colunasIndependentes ? trechos : [linha];
    })
    .reduce((acumuladas, bruta) => {
      const linha = limpar(bruta);
      if (ignorar(linha)) return acumuladas;
      const anterior = acumuladas.at(-1);
      const iniciaMaterial = new RegExp("^(?:" + novoMaterial + ")", "iu").test(
        linha,
      );
      const continuacao =
        /^(folhas?\b|unidades?\b|cores?\b|gramas?\b|g\b|ml\b|de\b|com\b|sem\b|encapad|se possivel\b)/i.test(
          linha,
        ) ||
        (anterior && /(?:marca|cor|com|de|—|–|-)\s*$/i.test(anterior.linha));
      if (
        anterior &&
        continuacao &&
        !iniciaMaterial &&
        !/^\d/.test(linha) &&
        !/[;.!?]$/.test(anterior.linha)
      ) {
        anterior.linha += " " + linha;
        anterior.bruta += " " + bruta;
      } else acumuladas.push({ linha, bruta });
      return acumuladas;
    }, preparadas)
    .flatMap(({ linha, bruta }) => {
      const partes = linha.split(separar);
      const total =
        partes.length > 1 && partes[0].match(/^(\d+)\s+(\d+\s+.+)$/u);
      if (total) {
        partes[0] = total[2];
        const soma = partes.reduce(
          (s, p) => s + Number(p.match(/^\d+/)?.[0] || 0),
          0,
        );
        if (soma !== Number(total[1]))
          avisos.push(
            "Confira as quantidades dos produtos compostos: " +
              bruta.slice(0, 140),
          );
      }
      return partes.map((t) => ({ linha: limpar(t), bruta }));
    })
    .flatMap(({ linha, bruta }) => {
      const inicio =
        linha.match(/^(\d+(?:[,.]\d{1,3})?)\s*(?:[x×)\-–:]\s*)?\s+(.+)$/i) ??
        linha.match(/^(\d+(?:[,.]\d{1,3})?)\s*[x×)\-–:]\s*(.+)$/i);
      const fim = linha.match(
        /^(.+?)\s*(?:\t+|\s{2,}|\s[-–—]\s)\s*(\d+(?:[,.]\d{1,3})?)(?:\s+(un(?:idades?)?|cx|pct|resmas?|folhas?))?$/i,
      );
      let nome = (inicio?.[2] ?? fim?.[1] ?? linha).trim();
      nome = nome.replace(
        /^(caixas?|resmas?|folhas?|metros?)de(?=\s|\p{L})/iu,
        "$1 de ",
      );
      nome = nome
        .replace(/^(caixas?|resmas?)(?=l[áa]pis|papel|giz)/iu, "$1 de ")
        .replace(/\b(l[áa]pis|borrachas?|canetas?)de(?=\s|\p{L})/giu, "$1 de ");
      const qtde = quantidadeMil(inicio?.[1] ?? fim?.[2]);
      const prefixo = nome.match(/^([\p{L}.]+)\s+(.+)$/u);
      const unidadePrefixo = prefixo
        ? unidadesTexto[normalizar(prefixo[1])]
        : null;
      let unidade =
        unidadePrefixo ||
        (!inicio && fim?.[3] ? unidadesTexto[normalizar(fim[3])] : null);
      if (unidadePrefixo) nome = prefixo[2].replace(/^d[eoa]\s+/i, "");
      const separado = separarUnidade(nome);
      if (separado.unidade) {
        nome = separado.texto;
        unidade ||= separado.unidade;
      }
      const reconhecivel = material.test(normalizar(nome));
      if (
        (!reconhecivel && qtde === null) ||
        !/\p{L}{3}/u.test(nome) ||
        nome.length > 220
      ) {
        if (/^\d/.test(linha) || /^[•●▪*]/.test(bruta.trim())) duvidosas++;
        return [];
      }
      return [
        {
          original: bruta.slice(0, 300),
          texto: limparNomeMaterial(nome.replace(/[;,.]+$/, "")),
          quantidade: qtde ?? 1000,
          ...(qtde == null ? { quantidadePadrao: true } : {}),
          unidade: unidade ?? null,
        },
      ];
    })
    .slice(0, MAX_ITENS + 1);
  if (duvidosas)
    avisos.push(
      "Há " +
        duvidosas +
        " linha(s) de possíveis materiais ilegíveis. Confira o original e inclua o que estiver faltando.",
    );
  if (corrigidas)
    avisos.push(
      "Algumas quantidades tinham letras no lugar dos números (como OI/01). Confira as quantidades no documento original.",
    );
  return itens;
}

function caracteristicas(chave) {
  return new Set(
    chave.match(
      /\b(?:pincel \d+|\d+ x \d+(?: (?:cm|mm|m))?|a[0-9]|\d+ (?:folha|cor|g|ml|mm|cm|m|un)|hb \d+)\b/g,
    ) ?? [],
  );
}

function caracteristicasCompativeis(requisitos, nome) {
  const specs = caracteristicas(nome);
  return [...requisitos].every((v) => {
    if (specs.has(v)) return true;
    const medida = v.match(/^(\d+) (g|ml|mm|cm|m)$/);
    // Aceita "cola branca 90" para "cola branca 90 g", mas não 40 g nem 90 ml.
    return (
      medida &&
      new RegExp(
        "\\b" + medida[1] + "\\b(?! (?:g|ml|mm|cm|m|folha|cor|un)\\b)",
      ).test(nome)
    );
  });
}
function termosComparaveis(texto, outro) {
  const medidas = /^(g|ml|mm|cm|m)$/;
  const b = outro.split(" ");
  return texto
    .split(" ")
    .filter(
      (v, i, a) =>
        !(
          medidas.test(v) &&
          /^\d+$/.test(a[i - 1]) &&
          b.includes(a[i - 1]) &&
          !b.some((t) => medidas.test(t))
        ),
    );
}
function variantesCompativeis(texto, nome) {
  for (const [a, b] of [
    ["capa dura", "capa mole"],
    ["ponta fina", "ponta grossa"],
  ])
    if (
      (texto.includes(a) && nome.includes(b)) ||
      (texto.includes(b) && nome.includes(a))
    )
      return false;
  for (const termo of [
    "ponta",
    "deposito",
    "glitter",
    "espiral",
    "elastico",
    "tampa",
    "pauta",
  ]) {
    if (
      (texto.includes("sem " + termo) &&
        nome.includes(termo) &&
        !nome.includes("sem " + termo)) ||
      (nome.includes("sem " + termo) &&
        texto.includes(termo) &&
        !texto.includes("sem " + termo))
    )
      return false;
  }
  const cores =
    /\b(?:alaranjado|alaranjada|azul|amarelo|amarela|verde|vermelho|vermelha|preto|preta|branco|branca|rosa|roxo|roxa|laranja|marrom|cinza|prata|dourado|dourada)\b/g;
  const origem = texto.match(cores) || [],
    destino = nome.match(cores) || [];
  return (
    !origem.length ||
    !destino.length ||
    origem.every((c) => destino.includes(c))
  );
}

function edicao(a, b) {
  if (Math.abs(a.length - b.length) > 1 || a.length < 4 || b.length < 4)
    return false;
  let i = 0,
    j = 0,
    erros = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++erros > 1) return false;
    if (a[i] === b[j + 1] && a[i + 1] === b[j]) {
      i += 2;
      j += 2;
      continue;
    }
    if (a.length >= b.length) i++;
    if (b.length >= a.length) j++;
  }
  return erros + (a.length - i) + (b.length - j) <= 1;
}

export function ranquear(item, produtos) {
  let chave = textoReconhecimento(item.texto);
  if (chave.includes("lapis cor"))
    chave = chave.replace(/\b(\d+) (?:un|unidade|unidades)\b/g, "$1 cor");
  const requeridos = caracteristicas(chave);
  if (!chave) return [];
  return produtos
    .flatMap((produto) => {
      const nome = textoReconhecimento(produto.nome);
      const a = termosComparaveis(chave, nome),
        b = termosComparaveis(nome, chave);
      if (
        !caracteristicasCompativeis(requeridos, nome) ||
        !variantesCompativeis(chave, nome)
      )
        return [];
      const comuns = a.filter((t) => b.includes(t)).length;
      const proximo = a.filter(
        (t) => !/^\d/.test(t) && !b.includes(t) && b.some((v) => edicao(t, v)),
      ).length;
      const pontos =
        comuns / Math.max(a.length, b.length) +
        (proximo * 0.65) / Math.max(a.length, b.length);
      const cobertura = (comuns + proximo) / a.length;
      return pontos >= 0.32
        ? [
            {
              id: produto.id,
              nome: produto.nome,
              unidade: produto.unidade,
              pontos,
              cobertura,
              erros: proximo,
            },
          ]
        : [];
    })
    .sort(
      (a, b) => b.pontos - a.pontos || a.nome.localeCompare(b.nome, "pt-BR"),
    )
    .slice(0, 5);
}

export function converter(item, produto) {
  const quantidade = item.quantidade;
  if (!quantidade) return null;
  const origem = item.unidade || "UN";
  if (origem === produto.unidade) return quantidade;
  if (
    !item.unidade &&
    produto.unidade === "RESMA" &&
    /\b\d+ folha\b/.test(normalizar(item.texto)) &&
    normalizar(produto.nome) === normalizar(item.texto)
  )
    return quantidade;
  if (origem === "DZ" && produto.unidade === "UN")
    return quantidade * 12 <= 10000000 ? quantidade * 12 : null;
  if (origem === "PAR" && produto.unidade === "UN")
    return quantidade * 2 <= 10000000 ? quantidade * 2 : null;
  if (origem === "FOLHA" && ["RESMA", "PCT", "CX"].includes(produto.unidade)) {
    const capacidade = Number(
      normalizar(produto.nome).match(/\b(\d+) folha\b/)?.[1],
    );
    if (capacidade > 0 && quantidade % (capacidade * 1000) === 0)
      return quantidade / capacidade;
  }
  return null;
}

export function identificar(item, produtos, aprendido) {
  const separado = separarUnidade(item.texto);
  item = {
    ...item,
    quantidade: item.quantidade ?? 1000,
    texto: limparNomeMaterial(separado.texto),
    unidade: item.unidade || separado.unidade,
    unidadeInferida: separado.unidade ? false : item.unidadeInferida,
  };
  const sugestoes = ranquear(item, produtos);
  const produtoAprendido = produtos.find((p) => p.id === aprendido);
  const lider = sugestoes[0];
  const texto = textoReconhecimento(item.texto);
  const nomeLider = lider && textoReconhecimento(lider.nome);
  const palavras = termosComparaveis(texto, nomeLider || ""),
    palavrasLider = termosComparaveis(nomeLider || "", texto);
  const restantes = [...palavrasLider];
  // Mesmos termos, inclusive fora de ordem, com no máximo uma letra diferente.
  // Números e características continuam exigindo compatibilidade exata.
  let aproximacoes = 0;
  const equivalente =
    palavras.length === restantes.length &&
    palavras.every((p) => {
      let indice = restantes.indexOf(p);
      if (indice < 0 && !/\d/.test(p)) {
        indice = restantes.findIndex((v) => !/\d/.test(v) && edicao(p, v));
        if (indice >= 0) aproximacoes++;
      }
      if (indice < 0) return false;
      restantes.splice(indice, 1);
      return true;
    }) &&
    aproximacoes <= 1;
  const embalagemExplicita =
    nomeLider &&
    (item.unidade === "FOLHA" ||
      (item.unidade === "RESMA" && lider.unidade === "RESMA")) &&
    nomeLider.replace(/\b\d+ folha\b/g, "").trim() === texto;
  const unicoCompativel =
    lider &&
    palavras.length >= 2 &&
    lider.cobertura === 1 &&
    lider.erros <= 1 &&
    lider.pontos >= 0.45 &&
    caracteristicasCompativeis(caracteristicas(nomeLider), texto) &&
    sugestoes.filter((s) => s.cobertura === 1 && s.erros <= 1).length === 1;
  const pontuacaoAlta =
    lider &&
    (lider.pontos === 1 ||
      equivalente ||
      embalagemExplicita ||
      unicoCompativel ||
      (lider.pontos >= 0.5 &&
        texto === "lapis preto" &&
        nomeLider.startsWith("lapis preto hb "))) &&
    (unicoCompativel ||
      !sugestoes[1] ||
      lider.pontos - sugestoes[1].pontos >= 0.15);
  const requisitos = caracteristicas(texto);
  const aprendizadoCompativel =
    produtoAprendido &&
    caracteristicasCompativeis(
      requisitos,
      textoReconhecimento(produtoAprendido.nome),
    ) &&
    variantesCompativeis(texto, textoReconhecimento(produtoAprendido.nome));
  const produto =
    (aprendizadoCompativel && produtoAprendido) ||
    (pontuacaoAlta ? produtos.find((p) => p.id === lider.id) : null);
  const inferida = item.unidadeInferida === true || !item.unidade;
  const qtde =
    produto &&
    (inferida && ["UN", "CX", "PCT", "RESMA", "KIT"].includes(produto.unidade)
      ? item.quantidade
      : converter(item, produto));
  if (produto && qtde)
    return {
      ...item,
      quantidade: qtde,
      unidade: produto.unidade,
      unidadeInferida: false,
      produtoId: produto.id,
      status: "identificado",
      sugestoes,
      motivo: "",
    };
  return {
    ...item,
    unidade: item.unidade || "UN",
    produtoId: null,
    status: lider || produto ? "confirmar" : "nao_identificado",
    sugestoes,
    motivo: !item.quantidade
      ? "Quantidade precisa ser confirmada."
      : produto
        ? "Confirme a quantidade na unidade de venda."
        : lider
          ? "Confirme qual produto corresponde ao texto."
          : "Nenhum produto compatível no cadastro.",
  };
}

export function resumir(itens, desconto) {
  const confirmados = itens.filter((i) => i.status === "identificado").length;
  const confirmar = itens.filter((i) => i.status === "confirmar").length;
  const subtotalCentavos = itens.reduce(
    (total, item) => total + (item.emFalta ? 0 : (item.subtotalCentavos ?? 0)),
    0,
  );
  const descontoCentavos = Math.min(
    subtotalCentavos,
    desconto?.tipo === "percentual"
      ? Math.round((subtotalCentavos * desconto.valor) / 10000)
      : (desconto?.valor ?? 0),
  );
  return {
    subtotalCentavos,
    descontoCentavos,
    totalItens: itens.length,
    confirmados,
    confirmar,
    naoIdentificados: itens.length - confirmados - confirmar,
    totalCentavos: subtotalCentavos - descontoCentavos,
  };
}
