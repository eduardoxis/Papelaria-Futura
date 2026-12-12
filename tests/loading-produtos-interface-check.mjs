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
    const {criarAcessoEscolar}=await import('/js/escolar-dados.js');
    const {criarBancoEscolarTeste}=await import('/tests/escolar-sdk-memoria.mjs');
    const bancoEscolar=criarBancoEscolarTeste(95);
    let liberarCatalogo;
    bancoEscolar.aguardar(()=>new Promise(r=>liberarCatalogo=r));
    const acessar=criarAcessoEscolar(bancoEscolar.sdk,bancoEscolar.db,()=>({uid:'admin'}),{isAdmin:true});
    iniciarEscolar(true,acessar);
    document.dispatchEvent(new CustomEvent('navegacao',{detail:{page:'produtos-escolares'}}));
    await esperar(()=>Boolean(liberarCatalogo));checar(!indicador().hidden,'Catálogo aguardando deve mostrar loading');bancoEscolar.aguardar(null);liberarCatalogo();
    const area=()=>document.getElementById('es-produtos-pagina');
    const linhas=()=>[...area().querySelectorAll('tbody tr')];
    const pag=n=>document.querySelector('#es-produtos-paginaPaginador [data-pag="'+n+'"]');
    const ir=async(n,pagina)=>{pag(n).click();await esperar(()=>document.querySelector('#es-produtos-paginaPaginador span')?.textContent==='Página '+pagina);};
    await esperar(()=>linhas().length===30);
    checar(bancoEscolar.consultas.length===1&&bancoEscolar.consultas[0].quantidade===31,'Abertura deve ler só 31 documentos');
    const primeiro=linhas()[0].textContent;
    linhas()[0].querySelector('input').click();
    await ir(1,2);checar(linhas().length===30&&linhas()[0].textContent!==primeiro,'Próxima página deve trocar produtos');
    await ir(1,3);checar(linhas().length===30,'Terceira página');
    await ir(1,4);checar(linhas().length===5&&pag(1).disabled,'Última página com um produto');
    await ir(-1,3);await ir(-1,2);await ir(-1,1);
    checar(linhas()[0].querySelector('input').checked,'Seleção deve persistir');
    checar(bancoEscolar.consultas.length===4,'Voltar não deve consultar novamente');
    await ir(1,2);
    const busca=document.querySelector('.es-busca-produto');busca.value='Material 000';busca.dispatchEvent(new Event('input',{bubbles:true}));
    await esperar(()=>linhas().length===1&&pag(-1).disabled);
    busca.value='';busca.dispatchEvent(new Event('input',{bubbles:true}));await esperar(()=>linhas().length===30);
    const unidade=document.querySelector('.es-filtro-unidade');unidade.value='UN';unidade.dispatchEvent(new Event('change',{bubbles:true}));
    await esperar(()=>linhas().length===30&&linhas().every(r=>r.textContent.includes('UN')));
    await ir(1,2);checar(linhas().length===18,'Segunda página do filtro');
    bancoEscolar.falhar();pag(0).click();
    await esperar(()=>document.querySelector('#page-produtos-escolares .es-feedback').textContent.includes('Falha de catálogo'));
    await esperar(()=>indicador().hidden);
    return {produtos:95,porPagina:30,consultas:bancoEscolar.consultas,concorrencia:true,falhaTratada:true};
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
