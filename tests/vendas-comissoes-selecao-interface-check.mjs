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
  if (p === "/js/vendas-comissoes-db.js")
    return res.end(
      "window.__cadastros=0;window.__observacoes=0;window.__historicos=[];\nexport async function carregarCadastros(){window.__cadastros++;return {usuarios:[{id:'bruno',nome:'Bruno',roles:['vendedor']},{id:'ana',nome:'Ana',roles:['vendedor']}],configs:new Map([['ex',{nome:'Ex-colaborador',percentualBps:500}]]),base:{excluirFrete:true}};}\nexport function observarPeriodo(p,fn){window.__observacoes++;fn({vendas:[{id:'v1',vendedorId:'ana',vendedorNome:'Ana',total:10,pago:true},{id:'v2',vendedorId:'bruno',vendedorNome:'Bruno',total:20,pago:true},{id:'v3',total:5,pago:true},{id:'v4',vendedorId:'ex',vendedorNome:'Ex-colaborador',total:30,pago:true}],registros:[]});return ()=>{};}\nexport async function consultarHistorico(...args){window.__historicos.push(args);return {itens:[],cursor:null};}\nexport async function salvarPercentual(){}export async function salvarBase(){}export async function gerarRetroativa(){}export async function novoLotePagamento(){}export async function registrarPagamento(){}export async function ajustarVenda(){}export async function listarPendentes(){}",
    );
  if (p === "/js/auth.js")
    return res.end("export const temCargo=(p,c)=>(p?.roles||[]).includes(c);");
  if (p === "/js/index.js")
    return res.end('export const escHtml=v=>String(v??"");');
  if (p === "/fixture") {
    res.setHeader("Content-Type", "text/html");
    return res.end(
      '<!doctype html><div id="vcConteudo"></div><link rel="stylesheet" href="/css/loading.css"><div id="page-listas-escolares"></div><div id="page-produtos-escolares"></div><div id="page-orcamentos-escolares"></div>',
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
const checar=(v,m)=>{if(!v)throw Error(m);};const esperar=async f=>{for(let i=0;i<100;i++){if(f())return;await new Promise(r=>setTimeout(r,20));}throw Error('Tempo esgotado');};
const {iniciarVendasComissoes,abrirPainelComissoes}=await import('/js/vendas-comissoes.js');
iniciarVendasComissoes({uid:'admin'},{roles:['admin']});await abrirPainelComissoes();
const select=document.getElementById('vcVendedor'),linhas=()=>document.querySelectorAll('#vcTabela tr');
checar(select.tagName==='SELECT'&&!document.getElementById('vcBusca'),'Deve existir seleção sem campo de pesquisa');
checar(select.options[0].textContent==='Todos os vendedores','Opção todos');
checar([...select.options].some(o=>o.value==='ex'),'Deve manter vendedores históricos');
checar(linhas().length===4,'Tabela deve mostrar todos inicialmente');
const mudar=v=>{select.value=v;select.dispatchEvent(new Event('change',{bubbles:true}));};
mudar('bruno');checar(linhas().length===1&&linhas()[0].textContent.includes('Bruno'),'Selecionar deve filtrar o vendedor');
checar(document.querySelector('#vcCards strong').textContent.replace(/[^0-9]/g,'')==='2000','Totais devem seguir a seleção');
checar(window.__cadastros===1&&window.__observacoes===1,'Troca de vendedor não deve fazer novas leituras');
document.getElementById('vcConsultarPag').click();await esperar(()=>window.__historicos.length===1);checar(window.__historicos[0][5]==='bruno','Pagamentos devem usar vendedor selecionado');
mudar('__sem_vendedor__');checar(linhas().length===1&&linhas()[0].textContent.includes('não identificado'),'Opção sem vendedor');
mudar('');checar(linhas().length===4,'Todos deve restaurar os vendedores');
mudar('bruno');document.getElementById('vcAtualizar').click();await esperar(()=>window.__observacoes===2);checar(select.value==='bruno'&&linhas().length===1,'Atualizar deve preservar seleção');
return {selecao:true,totaisFiltrados:true,pagamentosFiltrados:true,semNovasLeiturasAoSelecionar:true};
})()`,
  });
  if (resultado.exceptionDetails)
    throw Error(
      resultado.exceptionDetails.exception?.description ||
        resultado.exceptionDetails.text,
    );
  console.log("OK VENDEDOR/SELEÇÃO: " + JSON.stringify(resultado.result.value));
} finally {
  if (ws?.readyState === 1) {
    await Promise.race([comando("Browser.close").catch(() => {}), pausa(1000)]);
    ws.close();
  }
  processo.kill();
  servidor.close();
}
