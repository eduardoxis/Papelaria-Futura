export const UNIDADES = ['UN','CX','PCT','RESMA','KIT','DZ','PAR','KG','M','FOLHA'];
export const MAX_ITENS = 150;

export function normalizar(texto) {
  return String(texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/(\d)\s*(gramas?|gr|g)\b/g, '$1 g').replace(/(\d)\s*ml\b/g, '$1 ml')
    .replace(/\b(?:fls?|folhas?)\b/g,'folha').replace(/\b(?:tesourinhas?|tesouras)\b/g,'tesoura')
    .replace(/\b(?:cadernos|borrachas|pretos|brancos|brancas|canetas|liras|colas|lapiseiras|resmas|cores)\b/g,
      v => v === 'cores' ? 'cor' : v.slice(0,-1))
    .replace(/\blapis (?:de escrever|grafite(?: para escrita)?)\b/g,'lapis preto')
    .replace(/n[º°]\s*/g, ' ').replace(/\b(?:sulfite|de|da|do|com|para|no)\b/g,' ')
    .replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');
}

export function centavos(valor) {
  const texto = String(valor ?? '').trim().replace(/^R\$\s*/, '');
  const decimal = texto.includes(',') ? texto.replace(/\.(?=\d{3}(?:\.|,))/g,'').replace(',','.') : texto;
  if (!/^\d{1,5}(?:\.\d{1,2})?$/.test(decimal)) throw new Error('Valor unitário inválido. Informe até duas casas decimais.');
  const [inteiro, parte = ''] = decimal.split('.');
  const resultado = Number(inteiro) * 100 + Number(parte.padEnd(2,'0'));
  if (resultado > 1000000) throw new Error('O valor unitário máximo é R$ 10.000,00.');
  return resultado;
}

export function quantidadeMil(valor) {
  const texto = String(valor ?? '').trim().replace(',','.');
  if (!/^\d{1,5}(?:\.\d{1,3})?$/.test(texto)) return null;
  const [inteiro, parte = ''] = texto.split('.');
  const mil = Number(inteiro) * 1000 + Number(parte.padEnd(3,'0'));
  return mil > 0 && mil <= 10000000 ? mil : null;
}

export const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export function subtotal(quantidade, preco) { return Math.floor((quantidade * preco + 500) / 1000); }

const unidadesTexto = {
  un:'UN', und:'UN', unidade:'UN', unidades:'UN', cx:'CX', caixa:'CX', caixas:'CX',
  pct:'PCT', pacote:'PCT', pacotes:'PCT', resma:'RESMA', resmas:'RESMA', kit:'KIT', kits:'KIT',
  dz:'DZ', duzia:'DZ', duzias:'DZ', par:'PAR', pares:'PAR', kg:'KG', m:'M', metro:'M', metros:'M',
  folha:'FOLHA', folhas:'FOLHA', fls:'FOLHA', fl:'FOLHA',
};
const material = /\b(lapis|canet\w*|cola|caderno\w*|borracha\w*|papel|cartolina|tesour\w*|regua|fita|pasta\w*|massa|pincel|tinta|estojo|apontador|etiqueta|giz|livro|dicionario|mochila|plastico|agenda|compasso|envelope|grafite|grampeador|palito|crepom|eva|algodao|clips|grampo)\b/;

export function extrairLinhas(texto) {
  return String(texto ?? '').split(/\r?\n/).flatMap((linha) => {
    const trechos = linha.split(/\t+/).filter(t => t.trim());
    const colunasIndependentes = trechos.length > 1 && trechos.every(t => /\p{L}/u.test(t) && /^\s*\d+\s+\p{L}/u.test(t));
    return colunasIndependentes ? trechos : [linha];
  }).flatMap((bruta) => {
    const linha = bruta.trim().replace(/^[*•●▪–—-]+\s*/, '');
    const chave = normalizar(linha);
    if (!chave || /@|https?:|\b\d{3}\.\d{3}\.\d{3}-\d{2}\b|\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b|\b\d{4,5}-\d{4}\b/.test(linha) ||
      /^(lista|materiais escolares|escola|colegio|alun[oa]|turma|serie|professor(?:a|es)?|telefone|nome|ano letivo|responsavel|observa(?:cao|coes)|quantidade|qtd|descricao|pagina)\b/.test(chave) ||
      /^\d+\s*[ºª]\s*(ano|s[eé]rie)\b/i.test(linha)) return [];
    const inicio = linha.match(/^(\d+(?:[,.]\d{1,3})?)\s*(?:[x×)\-–:]\s*)?\s+(.+)$/i)
      ?? linha.match(/^(\d+(?:[,.]\d{1,3})?)\s*[x×)\-–:]\s*(.+)$/i);
    const fim = linha.match(/^(.+?)\s*(?:\t+|\s{2,}|\s[-–—]\s)\s*(\d+(?:[,.]\d{1,3})?)(?:\s+(un(?:idades?)?|cx|pct|resmas?|folhas?))?$/i);
    let nome = (inicio?.[2] ?? fim?.[1] ?? linha).trim();
    const qtde = quantidadeMil(inicio?.[1] ?? fim?.[2]);
    const prefixo = nome.match(/^([\p{L}.]+)\s+(.+)$/u);
    const unidadePrefixo = qtde && prefixo ? unidadesTexto[normalizar(prefixo[1])] : null;
    const unidade = unidadePrefixo || (!inicio && fim?.[3] ? unidadesTexto[normalizar(fim[3])] : null);
    if (unidadePrefixo) nome = prefixo[2].replace(/^d[eoa]\s+/i,'');
    if (!material.test(normalizar(nome)) && qtde === null &&
      (!/^[\p{L}]/u.test(nome) || /[.!?;]$/.test(nome) || chave.split(' ').length > 9)) return [];
    if (!/[\p{L}]/u.test(nome) || nome.length > 220) return [];
    return [{ original: linha.slice(0, 300), texto: nome, quantidade: qtde, unidade: unidade ?? null }];
  }).slice(0, MAX_ITENS + 1);
}

function caracteristicas(chave) {
  return new Set(chave.match(/\b(?:a[0-9]|\d+ (?:folha|cor|g|ml|mm|cm|m|un)|hb \d+)\b/g) ?? []);
}

function edicao(a,b) {
  if (Math.abs(a.length-b.length)>1 || a.length<4 || b.length<4) return false;
  let i=0,j=0,erros=0;
  while (i<a.length && j<b.length) {
    if (a[i]===b[j]) { i++; j++; continue; }
    if (++erros>1) return false;
    if (a.length>=b.length) i++;
    if (b.length>=a.length) j++;
  }
  return erros+(a.length-i)+(b.length-j)<=1;
}

export function ranquear(item, produtos) {
  let chave = normalizar(item.texto);
  if (chave.includes('lapis cor')) chave = chave.replace(/\b(\d+) (?:un|unidade|unidades)\b/g,'$1 cor');
  const requeridos = caracteristicas(chave);
  const a = chave.split(' ');
  if (!chave) return [];
  return produtos.flatMap((produto) => {
    const nome = normalizar(produto.nome), b = nome.split(' ');
    const specs = caracteristicas(nome);
    if ([...requeridos].some(v => !specs.has(v))) return [];
    const comuns = a.filter(t => b.includes(t)).length;
    const proximo = a.filter(t => !/^\d/.test(t) && !b.includes(t) && b.some(v => edicao(t,v))).length;
    const pontos = comuns / Math.max(a.length,b.length) + proximo * .65 / Math.max(a.length,b.length);
    return pontos >= .32 ? [{ id:produto.id, nome:produto.nome, unidade:produto.unidade, pontos }] : [];
  }).sort((a,b) => b.pontos-a.pontos || a.nome.localeCompare(b.nome,'pt-BR')).slice(0,5);
}

export function converter(item, produto) {
  const quantidade = item.quantidade;
  if (!quantidade) return null;
  const origem = item.unidade || 'UN';
  if (origem === produto.unidade) return quantidade;
  if (!item.unidade && produto.unidade === 'RESMA' && /\b\d+ folha\b/.test(normalizar(item.texto)) &&
      normalizar(produto.nome) === normalizar(item.texto)) return quantidade;
  if (origem === 'DZ' && produto.unidade === 'UN') return quantidade * 12 <= 10000000 ? quantidade * 12 : null;
  if (origem === 'PAR' && produto.unidade === 'UN') return quantidade * 2 <= 10000000 ? quantidade * 2 : null;
  if (origem === 'FOLHA' && ['RESMA','PCT','CX'].includes(produto.unidade)) {
    const capacidade = Number(normalizar(produto.nome).match(/\b(\d+) folha\b/)?.[1]);
    if (capacidade > 0 && quantidade % (capacidade * 1000) === 0) return quantidade / capacidade;
  }
  return null;
}

export function identificar(item, produtos, aprendido) {
  const sugestoes = ranquear(item, produtos);
  const produtoAprendido = produtos.find(p => p.id === aprendido);
  const lider = sugestoes[0];
  const texto = normalizar(item.texto);
  const nomeLider = lider && normalizar(lider.nome);
  const embalagemExplicita = nomeLider && (item.unidade === 'FOLHA' || (item.unidade === 'RESMA' && lider.unidade === 'RESMA')) &&
    nomeLider.replace(/\b\d+ folha\b/g,'').trim() === texto;
  const pontuacaoAlta = lider && (lider.pontos === 1 || embalagemExplicita || (lider.pontos >= .5 &&
    texto === 'lapis preto' && nomeLider.startsWith('lapis preto hb '))) &&
    (!sugestoes[1] || lider.pontos - sugestoes[1].pontos >= .15);
  const requisitos = caracteristicas(texto);
  const specsAprendido = produtoAprendido && caracteristicas(normalizar(produtoAprendido.nome));
  const aprendizadoCompativel = produtoAprendido && [...requisitos].every(v => specsAprendido.has(v));
  const produto = (aprendizadoCompativel && produtoAprendido) || (pontuacaoAlta ? produtos.find(p => p.id === lider.id) : null);
  const qtde = produto && converter(item,produto);
  if (produto && qtde) return { ...item, quantidade:qtde, unidade:produto.unidade, produtoId:produto.id, status:'identificado', sugestoes, motivo:'' };
  return { ...item, produtoId:null, status:(lider || produto) ? 'confirmar' : 'nao_identificado', sugestoes,
    motivo: !item.quantidade ? 'Quantidade precisa ser confirmada.' : produto ? 'Confirme a quantidade na unidade de venda.' :
      lider ? 'Confirme qual produto corresponde ao texto.' : 'Nenhum produto compatível no cadastro.' };
}

export function resumir(itens, desconto) {
  const confirmados = itens.filter(i => i.status === 'identificado').length;
  const confirmar = itens.filter(i => i.status === 'confirmar').length;
  const subtotalCentavos = itens.reduce((total,item) => total + (item.emFalta ? 0 : item.subtotalCentavos ?? 0),0);
  const descontoCentavos = Math.min(subtotalCentavos, desconto?.tipo === 'percentual'
    ? Math.round(subtotalCentavos * desconto.valor / 10000) : desconto?.valor ?? 0);
  return { subtotalCentavos, descontoCentavos, totalItens:itens.length, confirmados, confirmar, naoIdentificados:itens.length-confirmados-confirmar,
    totalCentavos:subtotalCentavos-descontoCentavos };
}
