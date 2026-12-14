export async function verificarFluxoConferencia(comando) {
  const r = await comando("Runtime.evaluate", {
    awaitPromise: true,
    returnByValue: true,
    expression: String.raw`(async()=>{
    const esperar=async f=>{for(let i=0;i<400;i++){if(f())return;await new Promise(r=>setTimeout(r,20));}throw Error('Fluxo não concluiu: '+document.getElementById('page-listas-escolares').textContent);};
    const root=document.getElementById('page-listas-escolares');
    window.confirm=()=>true;root.querySelector('[data-es="nova"]')?.click();await esperar(()=>root.querySelector('.es-entrada'));
    const arquivo=new File([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a6N8AAAAASUVORK5CYII='),c=>c.charCodeAt(0))],'lista.png',{type:'image/png'});
    const enviar=async()=>{const dt=new DataTransfer();dt.items.add(arquivo);root.querySelector('.es-entrada').files=dt.files;root.querySelector('.es-entrada').dispatchEvent(new Event('change',{bubbles:true}));await esperar(()=>root.querySelector('[data-es="gerar"]')&&!root.querySelector('[data-es="gerar"]').disabled);root.querySelector('[data-es="gerar"]').click();await esperar(()=>document.querySelector('.es-conferencia[open]'));};
    window.__acoesEscolar=[];await enviar();
    if(window.__acoesEscolar.some(a=>['inicio','identificar','salvar'].includes(a)))throw Error('Consultou ou gravou antes da conferência');
    document.querySelector('.es-conferencia [data-importar]').click();
    await esperar(()=>root.querySelector('[data-es="gerar"]')===null&&root.querySelector('.es-progresso')?.hidden);
    await esperar(()=>window.__acoesEscolar.includes('salvar'));
    if(window.__acoesEscolar.filter(a=>a==='inicio').length!==1)throw Error('Criou orçamento duplicado');
    if(window.__acoesEscolar.indexOf('identificar')>window.__acoesEscolar.indexOf('salvar'))throw Error('Ordem incorreta');
    await esperar(()=>root.querySelectorAll('.excel-table tbody tr').length===2);
    root.querySelector('[data-es="revisar"]').click();await esperar(()=>root.querySelector('dialog').open);
    root.querySelector('[data-es="dividir-material"]').click();root.querySelector('.es-texto-divisao').value='1 Régua\n4 Cadernos 96 folhas';root.querySelector('[data-es="confirmar-divisao"]').click();
    await esperar(()=>root.querySelectorAll('.excel-table tbody tr').length===3);
    root.querySelectorAll('[data-es="revisar"]')[1].click();await esperar(()=>root.querySelector('dialog').open);
    root.querySelector('[data-es="unir-material"]').click();root.querySelector('[data-es="confirmar-uniao"]').click();
    await esperar(()=>root.querySelectorAll('.excel-table tbody tr').length===2);
    window.confirm=()=>true;root.querySelector('[data-es="nova"]').click();await esperar(()=>root.querySelector('.es-entrada'));
    window.__acoesEscolar=[];await enviar();document.querySelector('.es-conferencia[open] [data-cancelar]').click();
    await esperar(()=>root.querySelector('[data-es="gerar"]')&&!root.querySelector('[data-es="gerar"]').disabled);
    if(window.__acoesEscolar.some(a=>['inicio','identificar','salvar','excluir'].includes(a)))throw Error('Cancelamento fez operação no banco');
    return true;
  })()`,
  });
  if (r.exceptionDetails)
    throw Error(
      r.exceptionDetails.exception?.description || r.exceptionDetails.text,
    );
  console.log(
    "OK FLUXO COMPLETO: conferência antes do catálogo, gravação única, dividir/unir após importar e cancelamento sem operações no banco.",
  );
}
