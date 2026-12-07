// Navegador isolado: não acessa o Firebase de produção.
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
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
    expression: `(async()=>{
    const checar=(v,m)=>{if(!v)throw Error(m);};
    const pausa=ms=>new Promise(r=>setTimeout(r,ms));
    const esperar=async fn=>{for(let i=0;i<200;i++){if(fn())return;await pausa(20);}throw Error('Tempo esgotado: '+fn);};
    const l=await import('/js/loading.js');
    const indicador=()=>document.getElementById('pfLoadingGlobal');
    let resolver;
    const promessa=l.withLoading(()=>new Promise(r=>resolver=r),'Operação demorada');
    checar(!indicador().hidden,'Deve aparecer enquanto aguarda');
    const concluir=l.beginLoading('Segunda operação');resolver();await promessa;await pausa(350);
    checar(!indicador().hidden,'Operação simultânea não pode sumir');
    checar(indicador().querySelectorAll('.pf-loader').length===1,'Sem loader duplicado');
    concluir();await esperar(()=>indicador().hidden);
    const inicio=performance.now();
    await l.withLoading(()=>Promise.reject(Error('falha esperada'))).catch(()=>{});
    await esperar(()=>indicador().hidden);
    checar(performance.now()-inicio>=290,'Exibição mínima deve evitar piscadas');
    const requisicao=fetch('/css/loading.css');checar(!indicador().hidden,'Requisições devem mostrar loading');await requisicao;await esperar(()=>indicador().hidden);
    const banco=await import('/js/firebase-limites.js');
    let fimBanco;
    const consulta=banco.executarFirebaseComLimite(()=>new Promise(r=>fimBanco=r));
    await esperar(()=>Boolean(fimBanco));checar(!indicador().hidden,'Consulta real deve acionar loading');fimBanco();await consulta;
    await esperar(()=>indicador().hidden);
    const facade=await import('/js/operacoes-banco.js');
    const desligar=facade.onSnapshot({},()=>{});
    checar(!indicador().hidden,'Primeira atualização deve mostrar loading');
    await esperar(()=>indicador().hidden);desligar();
    const {iniciarEscolar}=await import('/js/escolar-ui.js');
    let consultas=0,liberarCatalogo,falhar=false;
    const catalogo=Array.from({length:22},(_,i)=>({id:'p'+i,nome:'Material '+String(i).padStart(2,'0'),unidade:i%2?'CX':'UN',valorCentavos:299}));
    iniciarEscolar(true,async op=>{checar(op==='catalogo','Operação inesperada: '+op);consultas++;await new Promise(r=>liberarCatalogo=r);if(falhar)throw Error('Falha de catálogo simulada');return catalogo;});
    document.dispatchEvent(new CustomEvent('navegacao',{detail:{page:'produtos-escolares'}}));
    await esperar(()=>Boolean(liberarCatalogo));checar(!indicador().hidden,'Catálogo aguardando deve mostrar loading');liberarCatalogo();
    const area=()=>document.getElementById('es-produtos-pagina');
    const linhas=()=>[...area().querySelectorAll('tbody tr')];
    const pag=n=>document.querySelector('#es-produtos-paginaPaginador [data-pag="'+n+'"]');
    await esperar(()=>linhas().length===7);
    const primeiro=linhas()[0].textContent;
    linhas()[0].querySelector('input').click();
    pag(1).click();checar(linhas().length===7&&linhas()[0].textContent!==primeiro,'Próxima página deve trocar produtos');
    pag(1).click();checar(linhas().length===7,'Terceira página');
    pag(1).click();checar(linhas().length===1&&pag(1).disabled,'Última página com um produto');
    pag(-1).click();pag(-1).click();pag(-1).click();
    checar(linhas()[0].querySelector('input').checked,'Seleção deve persistir');
    checar(consultas===1,'Troca de página não deve consultar novamente');
    pag(1).click();
    const busca=document.querySelector('.es-busca-produto');busca.value='Material 00';busca.dispatchEvent(new Event('input',{bubbles:true}));
    checar(linhas().length===1&&pag(-1).disabled,'Busca deve filtrar e voltar à primeira página');
    busca.value='';busca.dispatchEvent(new Event('input',{bubbles:true}));
    const unidade=document.querySelector('.es-filtro-unidade');unidade.value='UN';unidade.dispatchEvent(new Event('change',{bubbles:true}));
    checar(linhas().length===7&&linhas().every(r=>r.textContent.includes('UN')),'Filtro por unidade deve ser preservado');
    pag(1).click();checar(linhas().length===4,'Segunda página do filtro');
    falhar=true;liberarCatalogo=null;pag(0).click();await esperar(()=>Boolean(liberarCatalogo));liberarCatalogo();
    await esperar(()=>document.querySelector('#page-produtos-escolares .es-feedback').textContent.includes('Falha de catálogo'));
    await esperar(()=>indicador().hidden);
    return {produtos:22,porPagina:7,consultas,concorrencia:true,falhaTratada:true};
  })()`,
  });
  assert.equal(
    resultado.exceptionDetails,
    undefined,
    resultado.exceptionDetails?.exception?.description,
  );
  console.log("OK LOADING/PRODUTOS: " + JSON.stringify(resultado.result.value));
} finally {
  if (ws?.readyState === 1) {
    await Promise.race([comando("Browser.close").catch(() => {}), pausa(1000)]);
    ws.close();
  }
  processo.kill();
  servidor.close();
}
