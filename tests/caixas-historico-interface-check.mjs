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
  if (p === "/js/pdv-db.js")
    return res.end(
      "import {resumoVazio,conferirFechamento} from './pdv-core.js';window.__historicos=[];window.__buscas=0;window.__confirmacoes=0;\nconst resumo={...resumoVazio(),dinheiro:10000,liquido:10000,bruto:10000,vendas:5,itens:8};\nconst sessao={id:'f1',versaoPdv:2,caixaNumero:'CX-01',status:'aberto',revisao:1,resumo,inicialCentavos:1000,vendedores:{},abertoEm:new Date()};\nconst registros=['CX-01','CX-02','ANTIGO'].map((caixaNumero,i)=>({...sessao,...conferirFechamento(sessao,11000),id:'f'+(i+1),sessaoId:'f'+(i+1),numero:'FCX-'+(i+1),caixaNumero,operadorNome:'Ana',fechadoEm:new Date(),status:'confirmado',empresa:{nome:'Papelaria Futura'}}));\nexport async function listarNumerosCaixas(){return ['CX-01','CX-02'];}\nexport async function historicoFechamentos(f){window.__historicos.push(f);return {itens:registros.filter(r=>!f.numero||r.caixaNumero===f.numero),cursor:null};}\nexport async function buscarFechamento(id){window.__buscas++;return registros.find(f=>f.id===id);}\nexport async function conferirSessao(){return sessao;}\nexport async function confirmarFechamento(id){window.__confirmacoes++;return id;}\nexport const sessaoAtual=async()=>sessao,buscarVenda=async()=>({}),listarVendasPdv=async()=>({itens:[]}),listarAjustes=async()=>({itens:[]}),listarMovimentos=async()=>({itens:[]}),registrarMovimento=async()=>{},configuracaoPdv=async()=>({}),salvarConfiguracaoPdv=async()=>{},encerrarSessaoLegada=async()=>{},registrarCorrecaoFechamento=async()=>{};",
    );
  if (p === "/js/auth.js")
    return res.end("export const temCargo=(p,c)=>(p?.roles||[]).includes(c);");
  if (p === "/sdk.js")
    return res.end(
      'export const doc=(...a)=>({path:a.slice(1).join("/")}),collection=(...a)=>({path:a.slice(1).join("/"),type:"collection"}),query=(r,...f)=>({...r,f}),where=(...a)=>a,orderBy=(...a)=>a,limit=n=>n,startAfter=s=>s,queryEqual=(a,b)=>JSON.stringify(a)===JSON.stringify(b);export async function getDocs(){return {docs:[{id:"op1",data:()=>({nome:"Ana"})}],metadata:{}};}',
    );
  if (p === "/qa-jspdf.js" || p === "/qa-table.js")
    return res.end(
      fs.readFileSync(
        path.resolve(
          repo,
          p.includes("jspdf")
            ? "../firebase-tests/pdf.js"
            : "../firebase-tests/table.js",
        ),
      ),
    );
  if (p.endsWith(".png")) {
    res.setHeader("Content-Type", "image/png");
    return res.end(fs.readFileSync(path.resolve(repo, "." + p)));
  }
  if (p === "/fixture") {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.end(
      '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/css/main.css"><link rel="stylesheet" href="/css/escolar.css"><link rel="stylesheet" href="/css/loading.css"><link rel="stylesheet" href="/css/index.css"><link rel="stylesheet" href="/css/cotacao.css"><link rel="stylesheet" href="/css/caixa.css"><link rel="stylesheet" href="/css/admin.css"><link rel="stylesheet" href="/css/comissao.css"><link rel="stylesheet" href="/css/produtos.css"><link rel="stylesheet" href="/css/promissoria.css"><link rel="stylesheet" href="/css/clientes.css"><link rel="stylesheet" href="/css/mobile.css"><link rel="stylesheet" href="/css/vendas-comissoes.css"><link rel="stylesheet" href="/css/pdv.css"><link rel="stylesheet" href="/css/os.css"><link rel="stylesheet" href="/css/animations.css"><link rel="stylesheet" href="/css/responsivo.css"><script src="/qa-jspdf.js"></script><script src="/qa-table.js"></script><div id="pdvHistoricoCaixas"></div><div class="modal-backdrop" id="modalBackdrop" style="display:none"><div class="modal" id="modal"><header class="modal-header"><h2 id="modalTitulo" class="modal-title"></h2><button class="modal-close">×</button></header><div id="modalBody" class="modal-body"></div><footer id="modalFooter" class="modal-footer"></footer></div></div><script>  window.abrirModal = function(titulo, bodyHTML, footerHTML = "", opcoes = {}) {\r\n    document.getElementById("modalTitulo").textContent  = titulo;\r\n    document.getElementById("modalBody").innerHTML      = bodyHTML;\r\n    document.getElementById("modalFooter").innerHTML    = footerHTML;\r\n    document.getElementById("modal").classList.toggle("modal--lg", opcoes?.tamanho === "lg");\r\n    document.getElementById("modalBackdrop").style.display = "flex";\r\n    document.body.style.overflow = "hidden";\r\n  };\r\n\r\n  window.fecharModal = function() {\r\n    document.getElementById("modalBackdrop").style.display = "none";\r\n    document.body.style.overflow = "";\r\n  };\r\n\r\n</script>',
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
  await comando("Emulation.setDeviceMetricsOverride", {
    width: 1366,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });
  const resultado = await comando("Runtime.evaluate", {
    awaitPromise: true,
    returnByValue: true,
    expression: `(async()=>{
const checar=(v,m)=>{if(!v)throw Error(m);};const esperar=async f=>{for(let i=0;i<400;i++){if(f())return;await new Promise(r=>setTimeout(r,20));}throw Error('Tempo esgotado');};
window.__pdfs=[];const JsPDF=window.jspdf.jsPDF;window.jspdf.jsPDF=function(...a){const d=new JsPDF(...a);d.save=nome=>window.__pdfs.push({nome,bytes:Array.from(new Uint8Array(d.output('arraybuffer')))});return d;};
const api=await import('/js/pdv-ui.js');api.iniciarPdvUi({roles:['admin']});await api.iniciarHistoricoCaixas();
const select=document.getElementById('pdvNumeroHist');checar(select.tagName==='SELECT','Número deve ser selecionável');checar([...select.options].some(o=>o.value==='ANTIGO'),'Deve incluir caixa histórico');select.value='CX-02';select.dispatchEvent(new Event('change',{bubbles:true}));await esperar(()=>window.__historicos.at(-1)?.numero==='CX-02');await esperar(()=>document.querySelectorAll('#pdvListaFechamentos tbody tr').length===1);
document.querySelector('[data-fechamento]').click();await esperar(()=>!!document.getElementById('pdvFechamentoPrevia'));checar(window.__buscas===0,'Visualizar deve reaproveitar snapshot carregado');
const m=document.getElementById('modal').getBoundingClientRect(),footer=document.getElementById('modalFooter');checar(m.width>1100,'Modal deve ser mais largo');checar(m.height>800,'Modal deve aproveitar altura');checar(footer.scrollWidth<=footer.clientWidth+1,'Botões não podem ficar cortados');checar(document.getElementById('pdvBaixarFechamento').getBoundingClientRect().bottom<innerHeight,'Baixar PDF deve ficar visível');
document.getElementById('pdvBaixarFechamento').click();await esperar(()=>window.__pdfs.length===1);checar(window.__pdfs[0].bytes.slice(0,5).map(n=>String.fromCharCode(n)).join('')==='%PDF-','Deve gerar PDF real');
window.fecharModal();await api.fecharPdv('f1','Ana',async()=>{});document.getElementById('pdvContado').value='110,00';document.getElementById('pdvConfirmarFechamento').click();await esperar(()=>!!document.getElementById('pdvPdfAposFechar'));document.getElementById('pdvPdfAposFechar').click();await esperar(()=>window.__pdfs.length===2);document.getElementById('pdvVerAposFechar').click();await esperar(()=>!!document.getElementById('pdvFechamentoPrevia'));checar(window.__confirmacoes===1&&window.__buscas===1,'Download e visualização não podem fechar novamente ou reler o mesmo snapshot');
return {seletor:true,pdfs:window.__pdfs.length,modal:{largura:m.width,altura:m.height}};
})()`,
  });
  if (resultado.exceptionDetails)
    throw Error(
      resultado.exceptionDetails.exception?.description ||
        resultado.exceptionDetails.text,
    );
  console.log(
    "OK HISTÓRICO/FECHAMENTO: " + JSON.stringify(resultado.result.value),
  );
  const arquivos = await comando("Runtime.evaluate", {
    returnByValue: true,
    expression: "window.__pdfs",
  });
  for (const [i, a] of arquivos.result.value.entries())
    fs.writeFileSync(
      path.join(pasta, "fechamento-" + i + ".pdf"),
      Buffer.from(a.bytes),
    );
  for (const largura of [1366, 390]) {
    await comando("Emulation.setDeviceMetricsOverride", {
      width: largura,
      height: 900,
      deviceScaleFactor: 1,
      mobile: largura === 390,
    });
    await pausa(250);
    fs.writeFileSync(
      path.join(pasta, "modal-" + largura + ".png"),
      Buffer.from(
        (await comando("Page.captureScreenshot", { format: "png" })).data,
        "base64",
      ),
    );
    const d = await comando("Runtime.evaluate", {
      returnByValue: true,
      expression:
        '({tela:innerWidth,conteudo:document.documentElement.scrollWidth,modal:document.getElementById("modal").getBoundingClientRect().width,rodape:document.getElementById("modalFooter").getBoundingClientRect().bottom})',
    });
    console.log("LAYOUT " + largura + ": " + JSON.stringify(d.result.value));
    assert.ok(d.result.value.conteudo <= d.result.value.tela + 1);
    assert.ok(d.result.value.rodape <= 901);
  }
  console.log("ARQUIVOS: " + pasta);
} finally {
  if (ws?.readyState === 1) {
    await Promise.race([comando("Browser.close").catch(() => {}), pausa(1000)]);
    ws.close();
  }
  processo.kill();
  servidor.close();
}
