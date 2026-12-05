import { extrairLinhas, MAX_ITENS } from './escolar-core.js';

const cdn = 'https://cdn.jsdelivr.net/npm/';
const pdfBase = cdn + 'pdfjs-dist@4.10.38/';
const tesseractBase = cdn + 'tesseract.js@6.0.1/';
export const LIMITE_ARQUIVOS = 12;
export const LIMITE_BYTES = 20000000;
export const LIMITE_ORIGINAIS = 2000000;
const LIMITE_PAGINAS = 25;
let scriptOCR;

function carregarOCR() {
  scriptOCR ??= new Promise((resolve,reject) => {
    const tag = document.createElement('script');
    tag.src = tesseractBase + 'dist/tesseract.min.js';
    tag.onload = () => resolve(window.Tesseract);
    tag.onerror = () => { scriptOCR = null; tag.remove(); reject(new Error('Falha ao carregar o leitor de imagens. Verifique a conexão.')); };
    document.head.append(tag);
  });
  return scriptOCR;
}

export async function tipoArquivo(arquivo) {
  const b = new Uint8Array(await arquivo.slice(0,12).arrayBuffer());
  const ascii = (de,ate) => String.fromCharCode(...b.slice(de,ate));
  if (ascii(0,5) === '%PDF-') return 'application/pdf';
  if ([137,80,78,71,13,10,26,10].every((v,i) => b[i] === v)) return 'image/png';
  if (b[0] === 255 && b[1] === 216 && b[2] === 255) return 'image/jpeg';
  if (ascii(0,4) === 'RIFF' && ascii(8,12) === 'WEBP') return 'image/webp';
  throw new Error('Formato inválido. Use PDF, JPG, PNG ou WEBP.');
}

function linhasPDF(items) {
  const linhas = [];
  for (const item of items) {
    if (!item.str?.trim()) continue;
    const [,,,,x,y] = item.transform;
    let linha = linhas.find(l => Math.abs(y-l.y) <= Math.max(2,item.height * .28));
    if (!linha) { linha = { y, trechos:[] }; linhas.push(linha); }
    if (!linha.trechos.some(t => t.texto===item.str && Math.abs(t.x-x)<.5)) {
      linha.trechos.push({x, fim:x+item.width, texto:item.str, altura:item.height});
    }
  }
  return linhas.sort((a,b) => b.y-a.y).map(({trechos}) => {
    let fim = 0;
    return trechos.sort((a,b) => a.x-b.x).map((trecho,i) => {
      const gap = trecho.x-fim;
      fim = trecho.fim;
      return (i ? (gap > Math.max(14,trecho.altura*1.4) ? '\t' : ' ') : '') + trecho.texto.trim();
    }).join('');
  }).join('\n');
}

function prepararCanvas(largura,altura) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1,Math.ceil(largura));
  canvas.height = Math.max(1,Math.ceil(altura));
  return canvas;
}
async function foto(arquivo) {
  const bitmap = await createImageBitmap(arquivo);
  try {
    const escala = Math.min(1,2300/Math.max(bitmap.width,bitmap.height));
    const canvas = prepararCanvas(bitmap.width*escala,bitmap.height*escala);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.filter = 'grayscale(1) contrast(1.2)';
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    return canvas;
  } finally { bitmap.close(); }
}

export async function lerArquivos(arquivos,{sinal,progresso}) {
  if (!arquivos.length || arquivos.length > LIMITE_ARQUIVOS ||
      arquivos.reduce((n,a) => n+a.size,0) > LIMITE_BYTES) throw new Error('Selecione até 12 arquivos, somando no máximo 20 MB.');
  let worker;
  let tarefa;
  let cancelarOCR;
  const cancelar = () => {
    cancelarOCR?.(sinal.reason);
    worker?.terminate().catch(() => {});
    tarefa?.destroy().catch(() => {});
  };
  sinal.addEventListener('abort',cancelar,{once:true});
  async function ocr(canvas) {
    sinal.throwIfAborted();
    const Tesseract = await carregarOCR();
    sinal.throwIfAborted();
    if (!worker) {
      const carregarWorker = Tesseract.createWorker('por',1,{
        workerPath:tesseractBase + 'dist/worker.min.js',
        corePath:cdn + 'tesseract.js-core@6.0.0',
        langPath:cdn + '@tesseract.js-data/por@1.0.0/4.0.0_best_int',
      });
      worker = await new Promise((resolve,reject) => {
        cancelarOCR = reject;
        carregarWorker.then(iniciado => {
          if (sinal.aborted) iniciado.terminate().catch(() => {});
          else resolve(iniciado);
        },reject);
      });
    }
    try {
      sinal.throwIfAborted();
      return await new Promise((resolve,reject) => {
        cancelarOCR = reject;
        worker.recognize(canvas,{rotateAuto:true}).then(resolve,reject);
      });
    } finally { cancelarOCR = null; }
  }
  const avisos = [], itens = [];
  let paginas = 0;
  function lerTexto(texto,rotulo,confianca = 100) {
    progresso('Identificando materiais e quantidades',rotulo);
    const linhas = extrairLinhas(texto);
    if (!linhas.length) avisos.push(rotulo + ' — nenhum material legível. Envie uma imagem mais nítida ou adicione os itens manualmente.');
    if (confianca < 68 && linhas.length) avisos.push(rotulo + ' — texto de baixa confiança. Confira os materiais e as quantidades.');
    itens.push(...linhas);
  }
  try {
    for (const arquivo of arquivos) {
      sinal.throwIfAborted();
      if (paginas >= LIMITE_PAGINAS) {
        avisos.push('O limite de 25 páginas foi atingido. Parte dos arquivos ficou sem leitura.');
        break;
      }
      const rotulo = arquivo.name;
      progresso('Validando documentos',rotulo);
      try {
        const tipo = await tipoArquivo(arquivo);
        if (tipo !== 'application/pdf') {
          paginas++;
          progresso('Preparando imagem',rotulo);
          const canvas = await foto(arquivo);
          try {
            progresso('Extraindo texto da imagem',rotulo);
            const {data} = await ocr(canvas);
            lerTexto(data.text,rotulo,data.confidence);
          } finally { canvas.width = 0; }
          continue;
        }
        const pdfjs = await import(pdfBase + 'build/pdf.mjs');
        sinal.throwIfAborted();
        pdfjs.GlobalWorkerOptions.workerSrc = pdfBase + 'build/pdf.worker.mjs';
        tarefa = pdfjs.getDocument({data:await arquivo.arrayBuffer(),isEvalSupported:false,useWasm:false,
          cMapUrl:pdfBase+'cmaps/',cMapPacked:true,standardFontDataUrl:pdfBase+'standard_fonts/'});
        const pdf = await tarefa.promise;
        for (let i=1;i<=pdf.numPages;i++) {
          sinal.throwIfAborted();
          const nome = rotulo + ' — página ' + i;
          if (paginas >= LIMITE_PAGINAS) {
            avisos.push(nome + ' em diante — limite de 25 páginas atingido.');
            break;
          }
          paginas++;
          let pagina;
          try {
            pagina = await pdf.getPage(i);
            progresso('Extraindo texto do PDF',nome);
            const texto = linhasPDF((await pagina.getTextContent()).items);
            if (!/\p{L}{2}/u.test(texto) || !extrairLinhas(texto).length) {
              progresso('Preparando página digitalizada',nome);
              const normal = pagina.getViewport({scale:1});
              const viewport = pagina.getViewport({scale:Math.min(3,2300/Math.max(normal.width,normal.height))});
              const canvas = prepararCanvas(viewport.width,viewport.height);
              try {
                const render = pagina.render({canvasContext:canvas.getContext('2d'),viewport});
                const pararRender = () => render.cancel();
                sinal.addEventListener('abort',pararRender,{once:true});
                try { await render.promise; } finally { sinal.removeEventListener('abort',pararRender); }
                progresso('Extraindo texto da página digitalizada',nome);
                const {data} = await ocr(canvas);
                lerTexto(data.text,nome,data.confidence);
              } finally { canvas.width = 0; }
            } else lerTexto(texto,nome);
          } catch (e) {
            sinal.throwIfAborted();
            avisos.push(nome + ' — não foi possível ler esta página. Tente outra cópia.');
          } finally { pagina?.cleanup(); }
        }
      } catch (e) {
        sinal.throwIfAborted();
        avisos.push(rotulo + ' — ' + (e.name === 'PasswordException' ? 'PDF protegido. Retire a senha e tente novamente.' :
          e.name === 'InvalidPDFException' || e.name === 'EncodingError' ? 'Arquivo corrompido ou ilegível.' :
          String(e.message || 'Falha na leitura.').slice(0,150)));
      } finally {
        await tarefa?.destroy().catch(() => {});
        tarefa = null;
      }
    }
    if (itens.length > MAX_ITENS) avisos.push('A leitura encontrou mais de 150 materiais. Divida a lista em dois orçamentos.');
    return {itens:itens.slice(0,MAX_ITENS),avisos:avisos.slice(0,40)};
  } finally {
    sinal.removeEventListener('abort',cancelar);
    await worker?.terminate().catch(() => {});
  }
}

export async function serializarArquivos(arquivos) {
  if (arquivos.reduce((n,a) => n+a.size,0) > LIMITE_ORIGINAIS) throw new Error('Para guardar os originais, envie até 2 MB no total ou desmarque essa opção.');
  return Promise.all(arquivos.map(async arquivo => {
    const tipo = await tipoArquivo(arquivo);
    const url = await new Promise((resolve,reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Não foi possível preparar o arquivo para salvar.'));
      reader.readAsDataURL(arquivo);
    });
    return {nome:arquivo.name,tipo,base64:url.split(',')[1]};
  }));
}
