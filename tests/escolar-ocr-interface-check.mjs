// Navegador isolado: não acessa o Firebase de produção.
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
if (
  !(process.env.PF_TEST_OCR_IMAGE || process.env.PF_TEST_OCR_PDF) ||
  !process.env.PF_TEST_OCR_VENDOR
) {
  console.log("SKIP OCR real: defina PF_TEST_OCR_IMAGE e PF_TEST_OCR_VENDOR.");
  process.exit(0);
}
const repo = fileURLToPath(new URL("../", import.meta.url));
const pasta = path.resolve(repo, "../loading-qa", String(Date.now()));
fs.mkdirSync(pasta, { recursive: true });
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const servidor = http.createServer((req, res) => {
  const p = new URL(req.url, "http://localhost").pathname;
  res.setHeader(
    "Content-Type",
    p.endsWith(".css") ? "text/css" : "text/javascript",
  );
  if (p === "/imagem.png") {
    res.setHeader(
      "Content-Type",
      process.env.PF_TEST_OCR_PDF ? "application/pdf" : "image/png",
    );
    return res.end(
      fs.readFileSync(
        process.env.PF_TEST_OCR_PDF || process.env.PF_TEST_OCR_IMAGE,
      ),
    );
  }
  if (p.startsWith("/pdf-vendor/")) {
    const raiz = path.resolve(process.env.PF_TEST_OCR_VENDOR, "../pdf");
    const nome = p
      .slice("/pdf-vendor/".length)
      .replace("build/pdf.mjs", "pdf.min.mjs")
      .replace("build/pdf.worker.mjs", "pdf.worker.min.mjs");
    const arq = path.resolve(raiz, nome);
    if (!arq.startsWith(raiz + path.sep) || !fs.existsSync(arq)) {
      res.statusCode = 404;
      return res.end();
    }
    res.setHeader(
      "Content-Type",
      arq.endsWith(".mjs") ? "text/javascript" : "application/octet-stream",
    );
    return res.end(fs.readFileSync(arq));
  }
  if (p === "/vloader.js") return res.end("");
  if (p.startsWith("/vendor/")) {
    const raiz = path.resolve(process.env.PF_TEST_OCR_VENDOR);
    const arquivo = path.resolve(raiz, p.slice(8));
    if (!arquivo.startsWith(raiz + path.sep) || !fs.existsSync(arquivo)) {
      res.statusCode = 404;
      return res.end();
    }
    res.setHeader(
      "Content-Type",
      p.endsWith(".wasm")
        ? "application/wasm"
        : p.endsWith(".js")
          ? "text/javascript"
          : "application/octet-stream",
    );
    return res.end(fs.readFileSync(arquivo));
  }
  if (p === "/fixture") {
    res.setHeader("Content-Type", "text/html");
    return res.end(
      '<!doctype html><link rel="stylesheet" href="/css/loading.css"><div id="page-listas-escolares"></div><div id="page-produtos-escolares"></div><div id="page-orcamentos-escolares"></div>',
    );
  }
  if (p === "/sdk.js")
    return res.end(
      'export const queryEqual=()=>false,query=(...a)=>a,limit=n=>n,startAfter=d=>d;export function onSnapshot(ref,next,error){const timer=setTimeout(()=>error(Error("Falha simulada do listener")),20);return ()=>clearTimeout(timer);}',
    );
  if (p === "/auth.js")
    return res.end("export function onAuthStateChanged(){}");
  if (p === "/js/firebase-config.js")
    return res.end("export const auth={},db={};");
  const arquivo = path.resolve(repo, "." + p);
  if (!arquivo.startsWith(repo) || !fs.existsSync(arquivo)) {
    res.statusCode = 404;
    return res.end();
  }
  let texto = fs.readFileSync(arquivo, "utf8");
  texto = texto
    .replaceAll(
      "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js",
      "/sdk.js",
    )
    .replaceAll(
      "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js",
      "/auth.js",
    );
  if (p === "/js/escolar-leitura.js")
    texto = texto
      .replace(
        "tag.src = tesseractBase + 'dist/tesseract.min.js';",
        "tag.src = '/vloader.js';",
      )
      .replace(
        "tag.onload = () => resolve(window.Tesseract);",
        "tag.onload = async () => resolve((await import('/vendor/tesseract.esm.min.js')).default);",
      )
      .replace(
        "workerPath:tesseractBase + 'dist/worker.min.js'",
        "workerPath:'/vendor/worker.min.js'",
      )
      .replace(
        "corePath:cdn + 'tesseract.js-core@6.0.0'",
        "corePath:'/vendor/core'",
      )
      .replace(
        "langPath:cdn + '@tesseract.js-data/por@1.0.0/4.0.0_best_int'",
        "langPath:'/vendor/lang',gzip:false",
      );
  if (p === "/js/escolar-leitura.js" && process.env.PF_TEST_OCR_PDF)
    texto = texto.replace(
      "const pdfBase = cdn + 'pdfjs-dist@4.10.38/';",
      "const pdfBase = '/pdf-vendor/';",
    );
  if (p === "/js/escolar-leitura.js" && process.env.PF_TEST_OCR_DUMP)
    texto = texto
      .replace(
        "      return resultado;",
        "      window.__ocrDados=resultado.data;return resultado;",
      )
      .replace(
        "return {data:{...recorte.data,",
        "window.__ocrDados={...recorte.data,regiao};return {data:{...recorte.data,",
      );
  res.end(texto);
});
await new Promise((r) => servidor.listen(0, "127.0.0.1", r));
const processo = spawn(
  process.env.CHROME_BIN ||
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
  [
    "--headless=new",
    "--disable-gpu",
    "--disable-background-networking",
    "--no-first-run",
    "--no-default-browser-check",
    "--remote-debugging-port=0",
    "--user-data-dir=" + pasta,
    "about:blank",
  ],
  { windowsHide: true, stdio: "ignore" },
);
let ws,
  id = 0;
const pendentes = new Map();
function comando(method, params = {}) {
  return new Promise((resolve, reject) => {
    const n = ++id;
    pendentes.set(n, { resolve, reject });
    ws.send(JSON.stringify({ id: n, method, params }));
  });
}
try {
  const arq = path.join(pasta, "DevToolsActivePort");
  for (let i = 0; i < 200 && !fs.existsSync(arq); i++) await pausa(50);
  const porta = fs.readFileSync(arq, "utf8").split("\n")[0];
  const abas = await (
    await fetch("http://127.0.0.1:" + porta + "/json")
  ).json();
  ws = new WebSocket(abas.find((t) => t.type === "page").webSocketDebuggerUrl);
  ws.addEventListener("message", (e) => {
    const m = JSON.parse(e.data);
    if (m.id) {
      const p = pendentes.get(m.id);
      pendentes.delete(m.id);
      m.error ? p.reject(Error(m.error.message)) : p.resolve(m.result);
    }
  });
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });
  await comando("Page.navigate", {
    url: "http://127.0.0.1:" + servidor.address().port + "/fixture",
  });
  await pausa(300);
  const resultado = await comando("Runtime.evaluate", {
    awaitPromise: true,
    returnByValue: true,
    expression: `(async()=>{const {lerArquivos}=await import('/js/escolar-leitura.js');const b=await(await fetch('/imagem.png')).blob();return lerArquivos([new File([b],'${process.env.PF_TEST_OCR_PDF ? "lista.pdf" : "lista.png"}',{type:'${process.env.PF_TEST_OCR_PDF ? "application/pdf" : "image/png"}'})],{sinal:new AbortController().signal,progresso:()=>{}});})()`,
  });
  if (resultado.exceptionDetails)
    throw Error(
      resultado.exceptionDetails.exception?.description ||
        resultado.exceptionDetails.text,
    );
  const leitura = resultado.result.value;
  if (process.env.PF_TEST_OCR_DUMP) {
    const d = await comando("Runtime.evaluate", {
      returnByValue: true,
      expression: "window.__ocrDados",
    });
    fs.writeFileSync(
      path.join(pasta, "ocr-dados.json"),
      JSON.stringify(d.result.value || null),
    );
  }
  assert.ok(leitura.itens.length > 0);
  if (process.env.PF_TEST_OCR_CASE === "ilustrada") {
    assert.equal(leitura.itens.length, 25);
    assert.ok(
      !leitura.itens.some((i) =>
        /INSTITUTO|DOBRASIL|SUGESTÃO|PRÉ-ESCOLA|^Material coletivo|Trazer a lista/i.test(
          i.texto,
        ),
      ),
    );
    for (const [nome, q] of [
      ["lápis de escrever", 3000],
      ["borrachas", 2000],
      ["apontador", 1000],
    ])
      assert.ok(
        leitura.itens.some((i) => i.texto === nome && i.quantidade === q),
      );
    assert.ok(
      leitura.itens.some(
        (i) => i.texto === "Alfabeto móvel" && i.quantidade === 1000,
      ),
    );
    assert.ok(leitura.avisos.some((a) => a.includes("ilegíveis")));
  }
  if (process.env.PF_TEST_OCR_CASE === "sesi") {
    assert.equal(leitura.itens.length, 34);
    assert.ok(
      leitura.itens.some(
        (i) =>
          /lápis de cor/i.test(i.texto) &&
          i.quantidade === 1000 &&
          i.unidade === "CX",
      ),
    );
    assert.ok(
      leitura.itens.some(
        (i) =>
          /Cadernos grandes.*96 folhas/i.test(i.texto) && i.quantidade === 4000,
      ),
    );
    assert.ok(
      leitura.itens.some(
        (i) => /Pincel nº 4$/i.test(i.texto) && i.quantidade === 1000,
      ),
    );
    assert.ok(
      leitura.itens.some(
        (i) => /Pincel nº 6$/i.test(i.texto) && i.quantidade === 1000,
      ),
    );
    assert.ok(!leitura.itens.some((i) => /lápis.*Cadernos/i.test(i.texto)));
    assert.ok(
      leitura.itens.some(
        (i) => /tinta guache 250ml/i.test(i.texto) && i.quantidade === 3000,
      ),
    );
  }
  if (process.env.PF_TEST_OCR_CASE === "cvo") {
    assert.equal(leitura.itens.length, 24);
    assert.ok(
      leitura.itens.some(
        (i) =>
          /blocos de papel criativo/i.test(i.texto) && i.quantidade === 2000,
      ),
    );
    assert.ok(leitura.itens.some((i) => /cartolina dupla face/i.test(i.texto)));
    assert.ok(leitura.itens.some((i) => /feltro/i.test(i.texto)));
    assert.ok(
      !leitura.itens.some((i) =>
        /agenda|squeeze|gizao|poliondas|camiseta|caligrafia|estojo|botoes|botões|cetim|escova|dental|toalha|aviamentos/i.test(
          i.texto,
        ),
      ),
    );
    assert.ok(
      leitura.avisos.some((a) =>
        a.includes("somente os materiais de uso coletivo"),
      ),
    );
  }
  fs.writeFileSync(
    path.join(pasta, "ocr-resultado.json"),
    JSON.stringify(resultado.result.value, null, 2),
  );
  console.log("RESULTADO OCR: " + JSON.stringify(resultado.result.value));
  console.log("ARQUIVO: " + path.join(pasta, "ocr-resultado.json"));
} finally {
  if (ws?.readyState === 1) {
    await Promise.race([comando("Browser.close").catch(() => {}), pausa(1000)]);
    ws.close();
  }
  processo.kill();
  servidor.close();
}
