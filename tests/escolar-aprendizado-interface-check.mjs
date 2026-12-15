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
  if(p==='/js/escolar-leitura.js'&&process.env.PF_TEST_FLUXO_CONFERENCIA)return res.end("export const LIMITE_ARQUIVOS=12,LIMITE_BYTES=20000000;export async function tipoArquivo(){return 'image/png';}export async function serializarArquivos(){return [];}export async function lerArquivos(){return {itens:[{texto:'Régua para atividade',quantidade:1000,unidade:'UN'},{texto:'Cadernos 96 folhas',quantidade:4000,unidade:'UN'}],avisos:[]};}");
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
  const resultado=await comando('Runtime.evaluate',{awaitPromise:true,returnByValue:true,expression:`(async()=>{
const checar=(v,m)=>{if(!v)throw Error(m);};const esperar=async f=>{for(let n=0;n<200;n++){if(f())return;await new Promise(r=>setTimeout(r,20));}throw Error('Tempo esgotado: '+document.getElementById('page-listas-escolares').textContent);};
const {criarAcessoEscolar}=await import('/js/escolar-dados.js');const {criarBancoEscolarTeste}=await import('/tests/escolar-sdk-memoria.mjs');
const b=criarBancoEscolarTeste(0),endpoint=criarAcessoEscolar(b.sdk,b.db,()=>({uid:'admin'}),{isAdmin:true});
window.__acoesEscolar=[];const {iniciarEscolar}=await import('/js/escolar-ui.js');iniciarEscolar(true,(acao,...args)=>{window.__acoesEscolar.push(acao);if(acao==='associar'&&window.__memoriaSemConfirmacao)return Promise.resolve({});if(acao==='salvar'&&window.__falharOrcamento)return Promise.reject(new Error('Falha de orçamento simulada'));return endpoint(acao,...args);});
const root=document.getElementById('page-listas-escolares'),dialog=()=>root.querySelector('dialog');
root.querySelector('[data-es="adicionar"]').click();await esperar(()=>dialog().open);
let form=dialog().querySelector('form');checar(form.elements.aprender.checked,'Memorização deve vir marcada');
form.elements.texto.value='Régua para atividade';form.elements.quantidade.value='2';form.elements.unidade.value='UN';form.elements.precoManual.value='4,50';form.requestSubmit();
await esperar(()=>root.querySelector('.es-feedback').textContent.includes('associação memorizada'));
checar([...b.documentos.keys()].filter(k=>k.startsWith('escolar_produtos/')).length===1,'Produto deve ser cadastrado uma vez');
root.querySelector('.excel-table [data-es="revisar"]').click();await esperar(()=>dialog().open);form=dialog().querySelector('form');checar(form.elements.aprender.checked,'Revisão deve iniciar marcada');
form.elements.texto.value='Material escolhido pela professora';form.requestSubmit();await esperar(()=>!dialog().open);await esperar(()=>root.querySelector('.es-feedback').textContent.includes('associação memorizada'));
const novaSessao=criarAcessoEscolar(b.sdk,b.db,()=>({uid:'cliente'}));const reconhecidos=await novaSessao('identificar',{itens:[{texto:'Material escolhido pela professora',quantidade:1000,unidade:'UN'}]});
checar(reconhecidos.itens[0].status==='identificado','Próxima lista deve aproveitar a correção');
const antes=b.gravacoes.length;
root.querySelector('[data-es="adicionar"]').click();await esperar(()=>dialog().open);form=dialog().querySelector('form');checar(form.elements.aprender.checked,'Nova revisão deve continuar marcada');
form.elements.aprender.checked=false;form.elements.texto.value='Ajuste somente desta lista';form.elements.quantidade.value='1';form.elements.unidade.value='UN';form.elements.precoManual.value='3';form.requestSubmit();await esperar(()=>!dialog().open);
checar(b.gravacoes.length===antes,'Desmarcar deve preservar edição somente na lista');
const campoCliente=root.querySelector('[data-es-cadastro="cliente"]');campoCliente.value='Cliente de teste';campoCliente.dispatchEvent(new Event('input',{bubbles:true}));
Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async texto=>{window.__mensagemCopiada=texto;}}});
root.querySelector('[data-es="enviar-cliente"]').click();await esperar(()=>dialog().open&&dialog().querySelector('.es-mensagem-cliente'));
checar(dialog().querySelector('textarea').value.includes('Cliente de teste'),'Mensagem deve usar o cliente');
checar(dialog().querySelector('textarea').value.includes('Me chamo Carlos, da Papelaria Futura.')&&dialog().querySelector('textarea').value.includes('Qualquer dúvida ou ajuste, estou à disposição. Pode me procurar!'),'Mensagem padrão ausente');
dialog().querySelector('textarea').value='Mensagem editada para o cliente';dialog().querySelector('[data-es="copiar-mensagem-cliente"]').click();
await esperar(()=>window.__mensagemCopiada==='Mensagem editada para o cliente');
checar(!!dialog().querySelector('[data-es="compartilhar-mensagem-cliente"]'),'Compartilhar PDF deve continuar disponível');
dialog().querySelector('[data-es="fechar"]').click();await esperar(()=>!dialog().open);

root.querySelector('.excel-table [data-es="revisar"]').click();await esperar(()=>dialog().open);form=dialog().querySelector('form');
const numeroAssociacoes=()=>[...b.documentos.keys()].filter(k=>k.startsWith('escolar_associacoes/')).length;
const antesFalha=numeroAssociacoes();window.__memoriaSemConfirmacao=true;
form.elements.texto.value='Novo material que deve ser memorizado';form.requestSubmit();
await esperar(()=>form.querySelector('.es-form-erro')?.textContent.includes('confirmar a gravação'));
checar(dialog().open,'Sem confirmação do banco, o modal deve continuar aberto');
checar(numeroAssociacoes()===antesFalha,'Não deve criar uma associação falsa');
window.__memoriaSemConfirmacao=false;window.__falharOrcamento=true;
await esperar(()=>!form.querySelector('[type=submit]').disabled);form.requestSubmit();await esperar(()=>!dialog().open);
await esperar(()=>root.querySelector('.es-feedback').textContent.includes('o orçamento ainda precisa ser salvo'));
const novaLeitura=criarAcessoEscolar(b.sdk,b.db,()=>({uid:'cliente'}));
const memorizado=await novaLeitura('identificar',{itens:[{texto:'Novo material que deve ser memorizado',quantidade:1000,unidade:'UN'}]});
checar(memorizado.itens[0].status==='identificado','A falha do orçamento não deve apagar uma associação já gravada');
window.__falharOrcamento=false;
return {memorizacaoPadrao:true,cadastroAutomatico:true,aprendizadoPersistente:true,desmarcarPreservado:true,mensagemCliente:true,copiaEditada:true,confirmacaoBancoObrigatoria:true,falhasSemFalsoSucesso:true};
})()`});
if(resultado.exceptionDetails)throw Error(resultado.exceptionDetails.exception?.description||resultado.exceptionDetails.text);
if(process.env.PF_TEST_FLUXO_CONFERENCIA)await (await import('./escolar-fluxo-conferencia.mjs')).verificarFluxoConferencia(comando);
console.log('OK MEMORIZAÇÃO/INTERFACE: '+JSON.stringify(resultado.result.value));
} finally {
  if (ws?.readyState === 1) {
    await Promise.race([comando("Browser.close").catch(() => {}), pausa(1000)]);
    ws.close();
  }
  processo.kill();
  servidor.close();
}
