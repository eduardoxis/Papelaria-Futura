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
const esperar=async f=>{for(let n=0;n<200;n++){if(f())return;await new Promise(r=>setTimeout(r,20));}throw Error('Tempo esgotado');};
const {iniciarEscolar}=await import('/js/escolar-ui.js');
iniciarEscolar(false,async()=>{throw Error('Gravação não esperada neste teste');});
const root=document.getElementById('page-listas-escolares');
const linhas=()=>[...root.querySelectorAll('.excel-table tbody tr')];
const total=()=>root.querySelector('.total-value').textContent.replace(/[^0-9]/g,'');
const dialog=()=>root.querySelector('dialog');
async function adicionar(nome,quantidade,preco,falta){
root.querySelector('[data-es="adicionar"]').click();await esperar(()=>dialog().open);
const form=dialog().querySelector('form');form.elements.texto.value=nome;form.elements.quantidade.value=quantidade;form.elements.unidade.value='UN';form.elements.precoManual.value=preco;form.elements.emFalta.checked=falta;form.requestSubmit();await esperar(()=>!dialog().open);
}
async function disponibilidade(row,falta){row.querySelector('[data-es="revisar"]').click();await esperar(()=>dialog().open);dialog().querySelector('[name="emFalta"]').checked=falta;dialog().querySelector('form').requestSubmit();await esperar(()=>!dialog().open);}
await adicionar('Material disponível','2','5',false);
await adicionar('Material em falta','3','9',true);
checar(linhas().length===2&&total()==='1000','Item em falta não pode entrar no total');
const precoFalta=linhas()[1].querySelector('input.es-preco-na-linha');precoFalta.value='100';precoFalta.dispatchEvent(new Event('change',{bubbles:true}));checar(total()==='1000','Alterar preço em falta não pode aumentar total');
const precoDisponivel=linhas()[0].querySelector('input.es-preco-na-linha');precoDisponivel.value='10';precoDisponivel.dispatchEvent(new Event('change',{bubbles:true}));checar(total()==='2000','Resumo deve atualizar após editar o preço');
await disponibilidade(linhas()[1],false);checar(total()==='32000','Voltar a disponibilidade deve recuperar preço informado');
await disponibilidade(linhas()[1],true);checar(total()==='2000','Marcar em falta deve retirar valor');
linhas()[1].querySelector('[data-es="remover-item"]').click();await esperar(()=>dialog().open);
checar(dialog().textContent.includes('Material em falta'),'Confirmação deve mostrar o nome do material');checar(linhas().length===2,'Abrir confirmação não pode remover');
dialog().querySelector('.modal-footer [data-es="fechar"]').click();await esperar(()=>!dialog().open);checar(linhas().length===2,'Cancelar deve preservar materiais');
linhas()[0].querySelector('[data-es="remover-item"]').click();await esperar(()=>dialog().open);dialog().querySelector('[data-es="confirmar-remover-item"]').click();await esperar(()=>!dialog().open);
checar(linhas().length===1&&total()==='000','Confirmar deve remover só o escolhido e recalcular total');
return {emFaltaExcluido:true,precoPreservado:true,resumoAtualizado:true,remocaoComConfirmacao:true};
})()`,
  });
  if (resultado.exceptionDetails)
    throw Error(
      resultado.exceptionDetails.exception?.description ||
        resultado.exceptionDetails.text,
    );
  console.log("OK LISTA/INTERFACE: " + JSON.stringify(resultado.result.value));
} finally {
  if (ws?.readyState === 1) {
    await Promise.race([comando("Browser.close").catch(() => {}), pausa(1000)]);
    ws.close();
  }
  processo.kill();
  servidor.close();
}
