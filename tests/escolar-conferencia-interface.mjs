import assert from "node:assert/strict";
export async function verificarConferencia({ avaliar }) {
  const r = await avaliar(`(async()=>{
    const {conferirLeitura}=await import('/js/escolar-conferencia.js');
    const leituras=window.__leituras.length;
    const promessa=conferirLeitura([{texto:'lápis de cor Cadernos 96 folhas',quantidade:1000,quantidadePadrao:true}],[]);
    const d=document.querySelector('.es-conferencia');
    if(!d?.open||!d.querySelector('.es-conferencia-avisos').textContent.includes('mais de um produto'))throw Error('Aviso de inconsistência ausente');
    d.querySelector('textarea').value='1 Caixa de lápis de cor\\n4 Cadernos 96 folhas';
    d.querySelector('[data-dividir]').click();
    if(d.querySelectorAll('.es-conferencia-item').length!==2)throw Error('Divisão falhou');
    d.querySelectorAll('[data-unir]')[1].click();
    if(d.querySelectorAll('.es-conferencia-item').length!==1)throw Error('União falhou');
    d.querySelector('textarea').value='1 Caixa de lápis de cor\\n4 Cadernos 96 folhas';d.querySelector('[data-dividir]').click();
    d.querySelector('[data-adicionar]').click();
    d.querySelectorAll('[data-remover]')[2].click();
    if(d.querySelectorAll('.es-conferencia-item').length!==2)throw Error('Adicionar/remover falhou');
    d.querySelector('[data-importar]').click();if(d.open)throw Error(d.querySelector('.es-conferencia-erro').textContent);const itens=await promessa;
    await new Promise(r=>setTimeout(r,20));
    if(itens.length!==2||itens[0].quantidade!==1000||itens[1].quantidade!==4000)throw Error('Quantidades incorretas');
    if(window.__leituras.length!==leituras)throw Error('Conferência não deve consultar o catálogo');
    let cancelou=false;const cancelada=conferirLeitura(itens,[]).catch(e=>{cancelou=e.name==='AbortError';});
    document.querySelector('.es-conferencia[open] [data-cancelar]').click();await cancelada;
    const unidades=conferirLeitura([{texto:'Lápis de cor',quantidade:1000},{texto:'Papel A4',quantidade:1000}],[]);
    const nova=document.querySelector('.es-conferencia[open]'),campos=nova.querySelectorAll('[data-unidade]');
    if([...campos].some(c=>c.value!=='UN'))throw Error('Unidade padrão ausente');
    campos[1].value='UN';campos[1].dispatchEvent(new Event('input',{bubbles:true}));
    nova.querySelector('[data-importar]').click();const confirmados=await unidades;
    if(confirmados[0].unidadeInferida!==true||confirmados[1].unidadeInferida!==false)throw Error('Unidade padrão foi confundida com unidade informada');
    return {itens:itens.length,quantidades:itens.map(i=>i.quantidade),cancelou,leituras:window.__leituras.length-leituras};
  })()`);
  assert.equal(r.cancelou, true);
  assert.equal(r.leituras, 0);
  console.log(
    "OK CONFERÊNCIA: dividir, unir, adicionar, remover, quantidades, cancelamento e nenhuma consulta antes da confirmação.",
  );
}
