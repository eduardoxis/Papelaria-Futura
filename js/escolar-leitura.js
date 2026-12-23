import {
  colegioSomenteColetivo,
  textoSomenteColetivo,
  regiaoColetiva,
} from "./escolar-colegios.js";
import {
  textoPosicionadoOcr,
  regioesTabelasOcr,
} from "./escolar-ocr-layout.js";
import { extrairLinhas, MAX_ITENS } from "./escolar-core.js";

const cdn = "https://cdn.jsdelivr.net/npm/";
const pdfBase = cdn + "pdfjs-dist@4.10.38/";
const tesseractBase = cdn + "tesseract.js@6.0.1/";
export const LIMITE_ARQUIVOS = 12;
export const LIMITE_BYTES = 20000000;
export const LIMITE_ORIGINAIS = 2000000;
const LIMITE_PAGINAS = 25;
let scriptOCR;

function carregarOCR() {
  scriptOCR ??= new Promise((resolve, reject) => {
    const tag = document.createElement("script");
    tag.src = tesseractBase + "dist/tesseract.min.js";
    tag.onload = () => resolve(window.Tesseract);
    tag.onerror = () => {
      scriptOCR = null;
      tag.remove();
      reject(
        new Error(
          "Falha ao carregar o leitor de imagens. Verifique a conexão.",
        ),
      );
    };
    document.head.append(tag);
  });
  return scriptOCR;
}

export async function tipoArquivo(arquivo) {
  const b = new Uint8Array(await arquivo.slice(0, 12).arrayBuffer());
  const ascii = (de, ate) => String.fromCharCode(...b.slice(de, ate));
  if (ascii(0, 5) === "%PDF-") return "application/pdf";
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => b[i] === v))
    return "image/png";
  if (b[0] === 255 && b[1] === 216 && b[2] === 255) return "image/jpeg";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  throw new Error("Formato inválido. Use PDF, JPG, PNG ou WEBP.");
}

function linhasPDF(items) {
  const linhas = [];
  for (const item of items) {
    if (!item.str?.trim()) continue;
    const [, , , , x, y] = item.transform;
    let linha = linhas.find(
      (l) => Math.abs(y - l.y) <= Math.max(2, item.height * 0.28),
    );
    if (!linha) {
      linha = { y, trechos: [] };
      linhas.push(linha);
    }
    if (
      !linha.trechos.some(
        (t) => t.texto === item.str && Math.abs(t.x - x) < 0.5,
      )
    ) {
      linha.trechos.push({
        x,
        fim: x + item.width,
        texto: item.str,
        altura: item.height,
      });
    }
  }
  return linhas
    .sort((a, b) => b.y - a.y)
    .map(({ trechos }) => {
      let fim = 0;
      return trechos
        .sort((a, b) => a.x - b.x)
        .map((trecho, i) => {
          const gap = trecho.x - fim;
          fim = trecho.fim;
          return (
            (i ? (gap > Math.max(14, trecho.altura * 1.4) ? "\t" : " ") : "") +
            trecho.texto.trim()
          );
        })
        .join("");
    })
    .join("\n");
}

function prepararCanvas(largura, altura) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(largura));
  canvas.height = Math.max(1, Math.ceil(altura));
  return canvas;
}
function limparImagemOcr(canvas) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height),
    d = pixels.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i],
      g = d[i + 1],
      b = d[i + 2];
    const cinza = 0.299 * r + 0.587 * g + 0.114 * b;
    // Suprime desenhos e marca-textos claros, preservando letras escuras.
    const cor = Math.max(r, g, b) - Math.min(r, g, b) > 70 && cinza > 110;
    const valor = cor
      ? 255
      : Math.max(0, Math.min(255, (cinza - 128) * 1.3 + 128));
    d[i] = d[i + 1] = d[i + 2] = valor;
  }
  ctx.putImageData(pixels, 0, 0);
}
async function foto(arquivo) {
  const bitmap = await createImageBitmap(arquivo);
  try {
    const escala = Math.min(2, 3200 / Math.max(bitmap.width, bitmap.height));
    const canvas = prepararCanvas(
      bitmap.width * escala,
      bitmap.height * escala,
    );
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    bitmap.close();
  }
}

export async function lerArquivos(arquivos, { sinal, progresso }) {
  if (
    !arquivos.length ||
    arquivos.length > LIMITE_ARQUIVOS ||
    arquivos.reduce((n, a) => n + a.size, 0) > LIMITE_BYTES
  )
    throw new Error("Selecione até 12 arquivos, somando no máximo 20 MB.");
  let worker;
  let tarefa;
  let cancelarOCR;
  let somenteColetivo = false;
  const cancelar = () => {
    cancelarOCR?.(sinal.reason);
    worker?.terminate().catch(() => {});
    tarefa?.destroy().catch(() => {});
  };
  sinal.addEventListener("abort", cancelar, { once: true });
  async function ocr(canvas) {
    sinal.throwIfAborted();
    const Tesseract = await carregarOCR();
    sinal.throwIfAborted();
    if (!worker) {
      const carregarWorker = Tesseract.createWorker("por", 1, {
        workerPath: tesseractBase + "dist/worker.min.js",
        corePath: cdn + "tesseract.js-core@6.0.0",
        langPath: cdn + "@tesseract.js-data/por@1.0.0/4.0.0_best_int",
      });
      worker = await new Promise((resolve, reject) => {
        cancelarOCR = reject;
        carregarWorker.then((iniciado) => {
          if (sinal.aborted) iniciado.terminate().catch(() => {});
          else resolve(iniciado);
        }, reject);
      });
    }
    try {
      sinal.throwIfAborted();
      // Preserva letras e números coloridos das tabelas na primeira leitura.
      await worker.setParameters({
        preserve_interword_spaces: "1",
        tessedit_pageseg_mode: "3",
        user_defined_dpi: "300",
      });
      const reconhecer = (rectangle, fonte = canvas, posicionar = true) =>
        new Promise((resolve, reject) => {
          cancelarOCR = reject;
          worker
            .recognize(
              fonte,
              rectangle ? { rectangle } : { rotateAuto: true },
              { text: true, tsv: true },
            )
            .then((r) => {
              if (posicionar) r.data.text = textoPosicionadoOcr(r.data);
              resolve(r);
            }, reject);
        });
      let resultado = await reconhecer();
      const pontuar = (data) => {
        const linhas = extrairLinhas(data.text);
        return (
          linhas.filter((i) => !i.quantidadePadrao).length * 4 +
          linhas.length +
          Number(data.confidence || 0) / 100
        );
      };
      const linhas = extrairLinhas(resultado.data.text);
      if (
        resultado.data.confidence < 75 ||
        linhas.length < 3 ||
        linhas.filter((i) => i.quantidadePadrao).length > linhas.length * 0.3
      ) {
        sinal.throwIfAborted();
        progresso("Conferindo leitura da imagem");
        try {
          await worker.setParameters({ tessedit_pageseg_mode: "11" });
          const alternativa = await reconhecer();
          if (pontuar(alternativa.data) > pontuar(resultado.data))
            resultado = alternativa;
        } catch (e) {
          sinal.throwIfAborted();
        }
      }
      somenteColetivo ||= colegioSomenteColetivo(resultado.data.text);
      if (somenteColetivo) {
        progresso(
          "Selecionando somente os materiais de uso coletivo do Colégio CVO",
        );
        let regiao = regiaoColetiva(
          resultado.data,
          canvas.width,
          canvas.height,
        );
        if (!regiao) {
          // Realça títulos coloridos que podem desaparecer na leitura inicial.
          const copia = prepararCanvas(canvas.width, canvas.height);
          try {
            copia.getContext("2d").drawImage(canvas, 0, 0);
            limparImagemOcr(copia);
            await worker.setParameters({ tessedit_pageseg_mode: "11" });
            const conferencia = await reconhecer(null, copia);
            regiao = regiaoColetiva(
              conferencia.data,
              canvas.width,
              canvas.height,
            );
          } finally {
            copia.width = 0;
          }
        }
        if (!regiao)
          return {
            data: {
              text: "",
              confidence: resultado.data.confidence,
              somenteColetivo: true,
              secaoColetivaEncontrada: false,
            },
          };
        await worker.setParameters({ tessedit_pageseg_mode: "6" });
        const recorte = await reconhecer(regiao, canvas, false);
        // Neste recorte há uma única coluna de materiais; espaços largos
        // separam os textos dos desenhos, não produtos de outra coluna.
        recorte.data.text = recorte.data.text
          .split(/\r?\n/)
          .map((l) => l.trim().split(/\s{3,}/)[0])
          .join("\n");
        return {
          data: {
            ...recorte.data,
            somenteColetivo: true,
            secaoColetivaEncontrada: true,
          },
        };
      }
      const regioes =
        Math.abs(resultado.data.rotateRadians || 0) < 0.01
          ? regioesTabelasOcr(resultado.data, canvas.width, canvas.height)
          : [];
      if (regioes.length) {
        progresso("Relendo tabelas separadamente e conferindo quantidades");
        await worker.setParameters({ tessedit_pageseg_mode: "6" });
        const tabelas = [];
        for (const regiao of regioes) {
          sinal.throwIfAborted();
          tabelas.push((await reconhecer(regiao)).data.text);
        }
        const texto = tabelas.join("\n");
        if (
          pontuar({ text: texto, confidence: resultado.data.confidence }) >
          pontuar(resultado.data)
        )
          resultado = { data: { ...resultado.data, text: texto } };
      }
      return resultado;
    } finally {
      cancelarOCR = null;
    }
  }
  const avisos = [],
    itens = [];
  let paginas = 0;
  function lerTexto(
    texto,
    rotulo,
    confianca = 100,
    imagem = false,
    filtrado = false,
  ) {
    somenteColetivo ||= colegioSomenteColetivo(texto);
    if (somenteColetivo) {
      const coletivo = filtrado ? texto : textoSomenteColetivo(texto);
      if (coletivo == null || !coletivo.trim()) {
        avisos.push(
          rotulo +
            " — Colégio CVO: não foi possível delimitar os materiais de uso coletivo. Nenhuma outra seção foi importada; confira o original.",
        );
        return;
      }
      texto = coletivo;
      avisos.push(
        rotulo +
          " — Colégio CVO: somente os materiais de uso coletivo foram selecionados. Uso individual, materiais específicos, aviamentos e higiene não foram importados.",
      );
    }
    progresso("Identificando materiais e quantidades", rotulo);
    const alertas = [];
    const linhas = extrairLinhas(texto, { avisos: alertas });
    avisos.push(...alertas.map((a) => rotulo + " — " + a));
    if (imagem && linhas.length)
      avisos.push(
        rotulo +
          " — leitura por imagem: confira os materiais e as quantidades com o original. Trechos cobertos, riscados ou ilegíveis podem não ser recuperados.",
      );
    if (!linhas.length)
      avisos.push(
        rotulo +
          " — nenhum material legível. Envie uma imagem mais nítida ou adicione os itens manualmente.",
      );
    if (confianca < 68 && linhas.length)
      avisos.push(
        rotulo +
          " — texto de baixa confiança. Confira os materiais e as quantidades.",
      );
    itens.push(...linhas);
  }
  try {
    for (const arquivo of arquivos) {
      sinal.throwIfAborted();
      if (paginas >= LIMITE_PAGINAS) {
        avisos.push(
          "O limite de 25 páginas foi atingido. Parte dos arquivos ficou sem leitura.",
        );
        break;
      }
      const rotulo = arquivo.name;
      somenteColetivo = false;
      progresso("Validando documentos", rotulo);
      try {
        const tipo = await tipoArquivo(arquivo);
        if (tipo !== "application/pdf") {
          paginas++;
          progresso("Preparando imagem", rotulo);
          const canvas = await foto(arquivo);
          try {
            progresso("Extraindo texto da imagem", rotulo);
            const { data } = await ocr(canvas);
            lerTexto(
              data.text,
              rotulo,
              data.confidence,
              true,
              data.secaoColetivaEncontrada,
            );
          } finally {
            canvas.width = 0;
          }
          continue;
        }
        const pdfjs = await import(pdfBase + "build/pdf.mjs");
        sinal.throwIfAborted();
        pdfjs.GlobalWorkerOptions.workerSrc = pdfBase + "build/pdf.worker.mjs";
        tarefa = pdfjs.getDocument({
          data: await arquivo.arrayBuffer(),
          isEvalSupported: false,
          useWasm: false,
          cMapUrl: pdfBase + "cmaps/",
          cMapPacked: true,
          standardFontDataUrl: pdfBase + "standard_fonts/",
        });
        const pdf = await tarefa.promise;
        for (let i = 1; i <= pdf.numPages; i++) {
          sinal.throwIfAborted();
          const nome = rotulo + " — página " + i;
          if (paginas >= LIMITE_PAGINAS) {
            avisos.push(nome + " em diante — limite de 25 páginas atingido.");
            break;
          }
          paginas++;
          let pagina;
          try {
            pagina = await pdf.getPage(i);
            progresso("Extraindo texto do PDF", nome);
            const conteudo = (await pagina.getTextContent()).items;
            let texto = linhasPDF(conteudo),
              filtrado = false;
            somenteColetivo ||= colegioSomenteColetivo(texto);
            if (somenteColetivo) {
              const normal = pagina.getViewport({ scale: 1 });
              const posicoes = conteudo
                .filter((p) => p.str?.trim())
                .map((p) => ({
                  texto: p.str,
                  x: p.transform[4],
                  y: normal.height - p.transform[5] - p.height,
                  w: p.width,
                  h: p.height,
                }));
              const regiao = regiaoColetiva(
                { palavras: posicoes },
                normal.width,
                normal.height,
              );
              if (regiao) {
                texto = linhasPDF(
                  conteudo.filter((p) => {
                    const x = p.transform[4],
                      y = normal.height - p.transform[5] - p.height / 2;
                    return (
                      x >= regiao.left &&
                      x < regiao.left + regiao.width &&
                      y >= regiao.top &&
                      y < regiao.top + regiao.height
                    );
                  }),
                );
                filtrado = true;
              } else texto = "";
            }
            if (!/\p{L}{2}/u.test(texto) || !extrairLinhas(texto).length) {
              progresso("Preparando página digitalizada", nome);
              const normal = pagina.getViewport({ scale: 1 });
              const viewport = pagina.getViewport({
                scale: Math.min(
                  4,
                  3200 / Math.max(normal.width, normal.height),
                ),
              });
              const canvas = prepararCanvas(viewport.width, viewport.height);
              try {
                const render = pagina.render({
                  canvasContext: canvas.getContext("2d"),
                  viewport,
                });
                const pararRender = () => render.cancel();
                sinal.addEventListener("abort", pararRender, { once: true });
                try {
                  await render.promise;
                } finally {
                  sinal.removeEventListener("abort", pararRender);
                }
                progresso("Extraindo texto da página digitalizada", nome);
                const { data } = await ocr(canvas);
                lerTexto(
                  data.text,
                  nome,
                  data.confidence,
                  true,
                  data.secaoColetivaEncontrada,
                );
              } finally {
                canvas.width = 0;
              }
            } else lerTexto(texto, nome, 100, false, filtrado);
          } catch (e) {
            sinal.throwIfAborted();
            avisos.push(
              nome + " — não foi possível ler esta página. Tente outra cópia.",
            );
          } finally {
            pagina?.cleanup();
          }
        }
      } catch (e) {
        sinal.throwIfAborted();
        avisos.push(
          rotulo +
            " — " +
            (e.name === "PasswordException"
              ? "PDF protegido. Retire a senha e tente novamente."
              : e.name === "InvalidPDFException" || e.name === "EncodingError"
                ? "Arquivo corrompido ou ilegível."
                : String(e.message || "Falha na leitura.").slice(0, 150)),
        );
      } finally {
        await tarefa?.destroy().catch(() => {});
        tarefa = null;
      }
    }
    if (itens.length > MAX_ITENS)
      avisos.push(
        "A leitura encontrou mais de 150 materiais. Divida a lista em dois orçamentos.",
      );
    return { itens: itens.slice(0, MAX_ITENS), avisos: avisos.slice(0, 40) };
  } finally {
    sinal.removeEventListener("abort", cancelar);
    await worker?.terminate().catch(() => {});
  }
}

export async function serializarArquivos(arquivos) {
  if (arquivos.reduce((n, a) => n + a.size, 0) > LIMITE_ORIGINAIS)
    throw new Error(
      "Para guardar os originais, envie até 2 MB no total ou desmarque essa opção.",
    );
  return Promise.all(
    arquivos.map(async (arquivo) => {
      const tipo = await tipoArquivo(arquivo);
      const url = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () =>
          reject(new Error("Não foi possível preparar o arquivo para salvar."));
        reader.readAsDataURL(arquivo);
      });
      return { nome: arquivo.name, tipo, base64: url.split(",")[1] };
    }),
  );
}
