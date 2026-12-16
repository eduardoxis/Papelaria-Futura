import {mensagemOrcamento} from './mensagem-orcamento.js';

export function abrirEnvioEscolar(cliente,compartilhar,totalCentavos) {
  document.querySelector('.es-envio-cliente[open]')?.close();
  const dialog=document.createElement('dialog');
  dialog.className='es-dialog es-envio-cliente';
  dialog.setAttribute('aria-labelledby','es-envio-titulo');
  dialog.innerHTML='<header class="modal-header"><h2 class="modal-title" id="es-envio-titulo">Enviar orçamento escolar ao cliente</h2><button type="button" class="modal-close" data-es="fechar" aria-label="Fechar">×</button></header><div class="modal-body es-form"><label class="field"><span class="field-label">Mensagem para o cliente</span><textarea class="field-input field-input--plain es-mensagem-cliente" rows="8" maxlength="2000"></textarea></label><p class="es-nota" role="status">Copie a mensagem ou compartilhe junto com o PDF. Confira o destinatário antes de enviar.</p></div><footer class="modal-footer"><button type="button" class="btn-ghost" data-es="fechar">Fechar</button><button type="button" class="btn-secondary" data-es="copiar-mensagem-cliente">Copiar mensagem</button><button type="button" class="btn-primary" data-es="compartilhar-mensagem-cliente">Compartilhar PDF</button></footer>';
  const campo=dialog.querySelector('textarea'),status=dialog.querySelector('[role=status]');
  campo.value=mensagemOrcamento(cliente,new Date(),{responsavel:'Carlos',listaEscolar:true,totalCentavos});
  dialog.addEventListener('click',async e=>{
    const botao=e.target.closest('button[data-es]');
    if(!botao || botao.disabled)return;
    const acao=botao.dataset.es;
    if(acao==='fechar'){dialog.close();return;}
    botao.disabled=true;
    try {
      if(acao==='copiar-mensagem-cliente'){
        let copiou=false;
        try {await navigator.clipboard.writeText(campo.value);copiou=true;} catch {
          campo.focus();campo.select();
          try {copiou=document.execCommand('copy');}catch{}
        }
        status.textContent=copiou?'Mensagem copiada. Cole na conversa com o cliente.':'Selecione o texto e copie a mensagem manualmente.';
      }else if(acao==='compartilhar-mensagem-cliente'){
        await compartilhar(campo.value);
        status.textContent='Se o PDF foi baixado, anexe o arquivo e use Copiar mensagem para enviar o texto ao cliente.';
      }
    }catch(erro){status.textContent=erro.message||'Não foi possível preparar o envio. Tente novamente.';}
    finally {botao.disabled=false;}
  });
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}
