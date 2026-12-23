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
  if (p === "/qa-pdf.js" || p === "/qa-table.js")
    return res.end(
      fs.readFileSync(
        path.resolve(
          repo,
          p === "/qa-pdf.js"
            ? "../firebase-tests/pdf.js"
            : "../firebase-tests/table.js",
        ),
        "utf8",
      ),
    );
  if (p.startsWith("/img/") && p.endsWith(".png")) {
    const arq = path.resolve(repo, "." + p);
    if (!arq.startsWith(repo)) {
      res.statusCode = 404;
      return res.end();
    }
    res.setHeader("Content-Type", "image/png");
    return res.end(fs.readFileSync(arq));
  }
  if (p === "/fixture") {
    res.setHeader("Content-Type", "text/html");
    return res.end(
      '<!doctype html><script src="/qa-pdf.js"></script><script src="/qa-table.js"></script><link rel="stylesheet" href="/css/loading.css"><div id="page-listas-escolares"></div><div id="page-produtos-escolares"></div><div id="page-orcamentos-escolares"></div>',
    );
  }
  if (p === "/js/escolar-leitura.js" && process.env.PF_TEST_FLUXO_CONFERENCIA)
    return res.end(
      "export const LIMITE_ARQUIVOS=12,LIMITE_BYTES=20000000;export async function tipoArquivo(){return 'image/png';}export async function serializarArquivos(){return [];}export async function lerArquivos(){return {itens:[{texto:'Régua para atividade',quantidade:1000,unidade:'UN'},{texto:'Cadernos 96 folhas',quantidade:4000,unidade:'UN'}],avisos:[]};}",
    );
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
const checar=(v,m)=>{if(!v)throw Error(m);};const esperar=async f=>{for(let n=0;n<200;n++){if(f())return;await new Promise(r=>setTimeout(r,20));}throw Error('Tempo esgotado: '+document.getElementById('page-listas-escolares').textContent+(document.querySelector('.es-envio-cliente')?.textContent||''));};
const {criarAcessoEscolar}=await import('/js/escolar-dados.js');const {criarBancoEscolarTeste}=await import('/tests/escolar-sdk-memoria.mjs');
const b=criarBancoEscolarTeste(0),endpoint=criarAcessoEscolar(b.sdk,b.db,()=>({uid:'admin'}),{isAdmin:true});
window.__acoesEscolar=[];const {iniciarEscolar}=await import('/js/escolar-ui.js');iniciarEscolar(true,(acao,...args)=>{window.__acoesEscolar.push(acao);if(acao==='associar'&&window.__memoriaSemConfirmacao)return Promise.resolve({});if(acao==='salvar'&&window.__falharOrcamento)return Promise.reject(new Error('Falha de orçamento simulada'));return endpoint(acao,...args);});
const root=document.getElementById('page-listas-escolares'),dialog=()=>document.querySelector('.es-envio-cliente[open]')||root.querySelector('dialog');
root.querySelector('[data-es="adicionar"]').click();await esperar(()=>dialog().open);
let form=dialog().querySelector('form');checar(form.elements.aprender.checked,'Memorização deve vir marcada');
form.elements.texto.value='Régua para atividade';form.elements.quantidade.value='2';form.elements.unidade.value='UN';form.elements.precoManual.value='4,50';form.requestSubmit();
await esperar(()=>root.querySelector('.es-feedback').textContent.includes('associação memorizada'));
checar([...b.documentos.keys()].filter(k=>k.startsWith('escolar_produtos/')).length===1,'Produto deve ser cadastrado uma vez');
root.querySelector('.excel-table [data-es="revisar"]').click();await esperar(()=>dialog().open);form=dialog().querySelector('form');checar(form.elements.aprender.checked,'Revisão deve iniciar marcada');
form.elements.texto.value='Material escolhido pela professora';form.requestSubmit();await esperar(()=>!dialog().open);await esperar(()=>root.querySelector('.es-feedback').textContent.includes('associação memorizada'));
const novaSessao=criarAcessoEscolar(b.sdk,b.db,()=>({uid:'cliente'}));const reconhecidos=await novaSessao('identificar',{itens:[{texto:'Material escolhido pela professora',quantidade:1000,unidade:'UN'}]});
checar(reconhecidos.itens[0].status==='identificado','Próxima lista deve aproveitar a correção');
root.querySelector('.excel-table [data-es="revisar"]').click();await esperar(()=>dialog().open);form=dialog().querySelector('form');
checar(form.elements.precoManual.value==='4,50','Revisão deve mostrar o preço do produto identificado');
form.elements.aprender.checked=false;form.elements.precoManual.value='7,25';form.requestSubmit();
await esperar(()=>!dialog().open&&root.querySelector('.excel-table tbody tr').textContent.includes('14,50'));
root.querySelector('.es-feedback').textContent='';root.querySelector('[data-es="salvar"]').click();
await esperar(()=>root.querySelector('.es-feedback').textContent==='Orçamento salvo.');
const idLista=[...b.documentos.keys()].find(k=>k.startsWith('escolar_orcamentos/')&&k.split('/').length===2).split('/')[1];
const listaComPreco=await endpoint('orcamento',{id:idLista});
checar(listaComPreco.itens[0].valorCentavos===725&&listaComPreco.resumo.totalCentavos===1450,'Preço editado deve persistir na lista');
checar([...b.documentos.entries()].find(([k])=>k.startsWith('escolar_produtos/'))[1].valorCentavos===450,'Preço do catálogo não deve mudar');
root.querySelector('.excel-table [data-es="revisar"]').click();await esperar(()=>dialog().open);form=dialog().querySelector('form');
checar(form.elements.precoManual.value==='7,25','Reabrir deve mostrar o preço personalizado');
form.elements.aprender.checked=false;form.elements.precoManual.value='';form.requestSubmit();
await esperar(()=>!dialog().open&&root.querySelector('.excel-table tbody tr').textContent.includes('9,00'));
root.querySelector('.es-feedback').textContent='';root.querySelector('[data-es="salvar"]').click();
await esperar(()=>root.querySelector('.es-feedback').textContent==='Orçamento salvo.');
const antes=b.gravacoes.length;
root.querySelector('[data-es="adicionar"]').click();await esperar(()=>dialog().open);form=dialog().querySelector('form');checar(form.elements.aprender.checked,'Nova revisão deve continuar marcada');
form.elements.aprender.checked=false;form.elements.texto.value='Ajuste somente desta lista';form.elements.quantidade.value='1';form.elements.unidade.value='UN';form.elements.precoManual.value='3';form.requestSubmit();await esperar(()=>!dialog().open);
checar(b.gravacoes.length===antes,'Desmarcar deve preservar edição somente na lista');
const campoCliente=root.querySelector('[data-es-cadastro="cliente"]');campoCliente.value='Cliente de teste';campoCliente.dispatchEvent(new Event('input',{bubbles:true}));
Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async texto=>{window.__mensagemCopiada=texto;}}});
root.querySelector('[data-es="enviar-cliente"]').click();await esperar(()=>dialog().open&&dialog().querySelector('.es-mensagem-cliente'));
checar(dialog().querySelector('textarea').value.includes('Cliente de teste'),'Mensagem deve usar o cliente');
checar(dialog().querySelector('textarea').value.includes('Me chamo Carlos Eduardo, da Papelaria Futura.')&&dialog().querySelector('textarea').value.includes('Qualquer dúvida ou ajuste, estou à disposição. Pode me procurar!'),'Mensagem padrão ausente');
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
const outraLista=await endpoint('salvar',{itens:[{texto:'Material exclusivo desta lista',quantidade:1000,unidade:'UN',precoManualCentavos:12345},{texto:'Material indisponível',quantidade:1000,unidade:'UN',precoManualCentavos:99900,emFalta:true}],desconto:{tipo:'real',valor:2345},cadastro:{cliente:'Cliente selecionado',telefone:'(61) 99918-4452'}});
document.dispatchEvent(new CustomEvent('navegacao',{detail:{page:'orcamentos-escolares'}}));
const lista=document.getElementById('page-orcamentos-escolares');
await esperar(()=>lista.querySelector('[data-es="enviar-salvo"][data-id="'+outraLista.id+'"]')?.getBoundingClientRect().width>0);
const botaoEnviar=lista.querySelector('[data-es="enviar-salvo"][data-id="'+outraLista.id+'"]');
checar(botaoEnviar.getBoundingClientRect().width>0,'Enviar precisa estar visível na tabela');
const editorAntes=root.innerHTML,gravacoesAntes=b.gravacoes.length;
botaoEnviar.click();await esperar(()=>document.querySelector('.es-envio-cliente[open]'));
checar(dialog().querySelector('textarea').value.includes('Cliente selecionado'),'Envio deve usar o cliente da linha selecionada');
checar(dialog().querySelector('textarea').value.includes('Me chamo Carlos Eduardo, da Papelaria Futura.'),'Apresentação do Carlos Eduardo ausente');
checar(dialog().querySelector('textarea').value.includes('Se tiver outro orçamento, pode me mandar. Podemos cobrir a oferta!'),'Mensagem deve oferecer cobrir outro orçamento');
checar(dialog().querySelector('textarea').value.replaceAll(String.fromCharCode(160),' ').includes('O valor total do orçamento é de R$ 100,00.'),'Mensagem deve incluir o total com desconto e sem itens em falta');
const telefone=dialog().querySelector('.es-telefone-cliente');
checar(telefone.value==='(61) 99918-4452','Enviar deve preencher o telefone salvo da lista selecionada');
window.__whatsappAberto=[];window.open=(...args)=>{window.__whatsappAberto.push(args);return {};};
telefone.value='123';dialog().querySelector('[data-es="whatsapp-mensagem-cliente"]').click();
await esperar(()=>dialog().querySelector('[role=status]').textContent.includes('DDD'));
checar(!window.__whatsappAberto.length,'Não deve abrir conversa para telefone inválido');
telefone.value='(61) 99918-4452';dialog().querySelector('[data-es="whatsapp-mensagem-cliente"]').click();
await esperar(()=>window.__whatsappAberto.length===1);
const destino=new URL(window.__whatsappAberto[0][0]);
checar(destino.hostname==='wa.me'&&destino.pathname==='/5561999184452','WhatsApp deve usar o número do cliente com código do Brasil');
checar(destino.searchParams.get('text').includes('Cliente selecionado')&&destino.searchParams.get('text').includes('100,00'),'WhatsApp deve incluir a mensagem e o total da lista selecionada');
const textoWhatsApp=destino.searchParams.get('text');
checar(['instagram.com','@futurapapelaria','@eduardo_xis'].every(perfil=>!textoWhatsApp.includes(perfil)),'O WhatsApp da lista deve sair sem os perfis do Instagram');
dialog().querySelector('[data-es="copiar-mensagem-cliente"]').click();await esperar(()=>window.__mensagemCopiada.includes('Cliente selecionado'));
Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true});
Object.defineProperty(navigator,'share',{configurable:true,value:async dados=>{window.__pdfEnviado={texto:dados.text,pdf:await dados.files[0].text()};}});
await esperar(()=>!dialog().querySelector('[data-es="compartilhar-mensagem-cliente"]').disabled);
dialog().querySelector('[data-es="compartilhar-mensagem-cliente"]').click();await esperar(()=>window.__pdfEnviado);
checar(window.__pdfEnviado.texto.includes('Cliente selecionado')&&window.__pdfEnviado.texto.includes('100,00'),'Texto compartilhado deve conter o cliente e o valor correto');
checar(window.__pdfEnviado.pdf.includes('CLIENTE SELECIONADO')&&window.__pdfEnviado.pdf.includes('123,45'),'PDF deve pertencer à lista selecionada');
await esperar(()=>!dialog().querySelector('[data-es="compartilhar-mensagem-cliente"]').disabled);
window.__pdfEnviado=null;dialog().querySelector('[data-es="whatsapp-pdf-cliente"]').click();await esperar(()=>window.__pdfEnviado);
checar(window.__pdfEnviado.pdf.includes('CLIENTE SELECIONADO'),'WhatsApp + PDF deve compartilhar o PDF correto');
await esperar(()=>!dialog().querySelector('[data-es="whatsapp-pdf-cliente"]').disabled);
Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>false});
window.__downloads=[];HTMLAnchorElement.prototype.click=function(){window.__downloads.push(this.download);};
dialog().querySelector('[data-es="whatsapp-pdf-cliente"]').click();await esperar(()=>window.__whatsappAberto.length===2);
checar(window.__downloads[0]==='orcamento-escolar.pdf','Sem compartilhamento nativo, o PDF deve ser baixado para anexar');
checar(new URL(window.__whatsappAberto[1][0]).pathname==='/5561999184452','Fallback deve abrir a conversa do destinatário correto');
checar(dialog().querySelector('[role=status]').textContent.includes('Anexe o arquivo'),'Fallback deve orientar a anexar o PDF');
dialog().querySelector('[data-es="baixar-pdf-cliente"]').click();await esperar(()=>window.__downloads.length===2);
checar(root.innerHTML===editorAntes,'Enviar uma lista salva não deve substituir o editor');
checar(b.gravacoes.length===gravacoesAntes,'Enviar não deve criar ou alterar orçamentos');
dialog().querySelector('[data-es="fechar"]').click();await esperar(()=>!document.querySelector('.es-envio-cliente'));
return {envioNaTabela:true,pdfDaListaSelecionada:true,editorPreservado:true,memorizacaoPadrao:true,cadastroAutomatico:true,aprendizadoPersistente:true,desmarcarPreservado:true,mensagemCliente:true,copiaEditada:true,confirmacaoBancoObrigatoria:true,falhasSemFalsoSucesso:true};
})()`,
  });
  if (resultado.exceptionDetails)
    throw Error(
      resultado.exceptionDetails.exception?.description ||
        resultado.exceptionDetails.text,
    );
  if (process.env.PF_TEST_FLUXO_CONFERENCIA)
    await (
      await import("./escolar-fluxo-conferencia.mjs")
    ).verificarFluxoConferencia(comando);
  if (process.env.PF_TEST_LISTA_JSON)
    await (
      await import("./escolar-json-interface.mjs")
    ).verificarJsonEscolar(comando);
  console.log(
    "OK MEMORIZAÇÃO/INTERFACE: " + JSON.stringify(resultado.result.value),
  );
} finally {
  if (ws?.readyState === 1) {
    await Promise.race([comando("Browser.close").catch(() => {}), pausa(1000)]);
    ws.close();
  }
  processo.kill();
  servidor.close();
}
