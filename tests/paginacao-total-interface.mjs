import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
export async function verificarPaginacaoTotal({
  avaliar,
  comando,
  pausa,
  pasta,
}) {
  const resultado = await avaliar(`(async()=>{
    const checar=(v,m)=>{if(!v)throw Error(m);};
    const esperar=async f=>{for(let n=0;n<250;n++){if(f())return;await new Promise(r=>setTimeout(r,20));}throw Error('Tempo esgotado: '+f);};
    window.fecharModal();window.navegar('cotacoes');
    await esperar(()=>!!document.querySelector('#tabelaCotacoes tbody tr'));
    await new Promise(r=>setTimeout(r,50));
    checar(!document.querySelector('#tabelaCotacoes').hasAttribute('data-pf-registros'),'Orçamentos devem preservar o layout original');
    window.navegar('admin');document.querySelector('[data-admin-panel="vendas"]').click();
    const corpo=()=>document.getElementById('tbodyVendas');
    const linhas=()=>[...corpo().querySelectorAll('tr')];
    const botao=n=>document.querySelector('#tbodyVendasPaginador [data-pag="'+n+'"]');
    await esperar(()=>linhas().length===30&&botao(1));
    const primeira=linhas()[0].textContent;
    botao(1).click();await esperar(()=>document.querySelector('#tbodyVendasPaginador span').textContent==='Página 2');checar(linhas().length===30&&linhas()[0].textContent!==primeira,'Vendas: segunda página');
    botao(1).click();await esperar(()=>document.querySelector('#tbodyVendasPaginador span').textContent==='Página 3');checar(linhas().length===5&&botao(1).disabled,'Vendas: última página');
    const leituras=window.__leituras.length;botao(-1).click();await esperar(()=>document.querySelector('#tbodyVendasPaginador span').textContent==='Página 2');checar(window.__leituras.length===leituras,'Voltar deve usar cache');
    document.querySelector('[data-admin-panel="historico"]').click();await esperar(()=>document.querySelectorAll('#tbodyHistoricoCotacoes tr').length===30);
    document.querySelector('#tbodyHistoricoCotacoesPaginador [data-pag="1"]').click();await esperar(()=>document.querySelector('#tbodyHistoricoCotacoesPaginador span').textContent==='Página 2');checar(document.querySelectorAll('#tbodyHistoricoCotacoes tr').length===30,'Histórico: página com 30');
    document.querySelector('#tbodyHistoricoCotacoes [data-action="ver-historico"]').click();await esperar(()=>!!document.querySelector('.historico-lista'));
    const visiveis=s=>[...document.querySelectorAll(s)].filter(el=>getComputedStyle(el).display!=='none');
    await esperar(()=>visiveis('.historico-lista li').length===30);
    const pagModal=()=>document.querySelector('#modalBody [data-paginacao-local-controles]');
    pagModal().querySelector('[data-proxima]').click();checar(visiveis('.historico-lista li').length===30,'Alterações individuais: próxima');
    pagModal().querySelector('[data-proxima]').click();checar(visiveis('.historico-lista li').length===5,'Alterações individuais: última');
    window.fecharModal();
    // Campos das páginas ocultas continuam no DOM, para salvar e somar todos.
    const fixture=document.createElement('div');fixture.id='qaEditaveis';fixture.innerHTML='<div class="table-wrap"><table><thead><tr><th>Registro</th><th>Valor</th></tr></thead><tbody>'+Array.from({length:65},(_,i)=>'<tr><td>Item '+i+'</td><td><input value="'+i+'"></td></tr>').join('')+'</tbody></table></div>';
    document.body.append(fixture);await esperar(()=>visiveis('#qaEditaveis tbody tr').length===30);
    fixture.querySelector('[data-proxima]').click();checar(visiveis('#qaEditaveis tbody tr').length===30,'Campos editáveis: próxima');
    checar(fixture.querySelectorAll('input').length===65,'Paginação não pode remover campos');
    checar([...fixture.querySelectorAll('input')].reduce((s,e)=>s+Number(e.value),0)===2080,'Total deve incluir todas as páginas');
    window.mostrarRegistroPaginado(fixture.querySelector('tbody tr:last-child'));checar(visiveis('#qaEditaveis tbody tr').length===5,'Navegação por teclado deve revelar linha');
    fixture.remove();
    // Verifica também o adaptador de carregar mais usando uma requisição real simulada.
    const remoto=document.createElement('div');remoto.innerHTML='<div id="vcHistorico"><table><tbody>'+Array.from({length:30},(_,i)=>'<tr><td>Registro '+i+'</td><td>Valor</td></tr>').join('')+'</tbody></table></div><button id="vcMaisAudit">Carregar mais alterações</button>';
    document.body.append(remoto);let pedidos=0;remoto.querySelector('button').onclick=async e=>{pedidos++;e.currentTarget.disabled=true;const b=e.currentTarget;await new Promise(r=>setTimeout(r,30));remoto.querySelector('tbody').insertAdjacentHTML('beforeend',Array.from({length:5},(_,i)=>'<tr><td>Registro '+(30+i)+'</td><td>Valor</td></tr>').join(''));b.hidden=true;b.disabled=false;};
    await esperar(()=>!!remoto.querySelector('[data-proxima]'));remoto.querySelector('[data-proxima]').click();await esperar(()=>visiveis('#vcHistorico tr').length===5);
    checar(pedidos===1,'Próxima deve carregar apenas um lote');remoto.querySelector('[data-anterior]').click();checar(visiveis('#vcHistorico tr').length===30&&pedidos===1,'Anterior deve preservar lote carregado');remoto.remove();
    // Linha com dez colunas e identificador longo, como um fechamento de caixa.
    window.abrirModal('Registro completo','<div class="table-wrap"><table class="data-table pdv-tabela" id="qaLargura"><thead><tr>'+Array.from({length:10},(_,i)=>'<th>Campo '+i+'</th>').join('')+'</tr></thead><tbody><tr>'+Array.from({length:10},(_,i)=>'<td>'+(i===0?'FCX-IDENTIFICADOR-MUITO-LONGO-1234567890':i===9?'<button class="btn-secondary">Visualizar relatório</button>':'12/12/2026 13:32:31')+'</td>').join('')+'</tr></tbody></table></div>','<button onclick="window.fecharModal()">Concluir</button>',{tamanho:'lg'});
    const tb=document.querySelector('#qaLargura tbody');tb.insertAdjacentHTML('beforeend',tb.firstElementChild.outerHTML.repeat(64));
    await esperar(()=>visiveis('#qaLargura tbody tr').length===30);
    return {vendas:65,porPagina:30,historico:true,editaveisPreservados:true,carregarMaisIntegrado:true};
  })()`);
  for (const largura of [1366, 1024, 390]) {
    await comando("Emulation.setDeviceMetricsOverride", {
      width: largura,
      height: 900,
      deviceScaleFactor: 1,
      mobile: largura === 390,
    });
    await pausa(300);
    const dimensoes = await avaliar(
      `(()=>{const t=document.getElementById('qaLargura'),r=t.parentElement;return {tabela:t.scrollWidth,area:r.clientWidth,tela:innerWidth,documento:document.documentElement.scrollWidth,visiveis:[...t.querySelectorAll('tbody tr')].filter(r=>getComputedStyle(r).display!=='none').length};})()`,
    );
    assert.equal(dimensoes.visiveis, 30, JSON.stringify(dimensoes));
    assert.ok(
      dimensoes.tabela <= dimensoes.area + 1,
      JSON.stringify(dimensoes),
    );
    assert.ok(
      dimensoes.documento <= dimensoes.tela + 1,
      JSON.stringify(dimensoes),
    );
    fs.writeFileSync(
      path.join(pasta, "registro-" + largura + ".png"),
      Buffer.from(
        (await comando("Page.captureScreenshot", { format: "png" })).data,
        "base64",
      ),
    );
  }
  console.log("OK PAGINAÇÃO GLOBAL: " + JSON.stringify(resultado));
}
