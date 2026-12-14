import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
export async function verificarLayoutOrcamentos({avaliar,comando,pausa,pasta}) {
  await avaliar(`document.querySelector('#tabelaClientesCadastro')?.closest('body > div')?.remove();document.querySelector('#qaDetalhes')?.closest('body > div')?.remove();document.querySelectorAll('body > [data-paginacao-local-controles]').forEach(el=>el.remove());`);
  for(const [pagina,modelo] of [['cotacoes','original'],['cotacoes-fw3','fm3'],['cotacoes-avenida','htl']]) {
    await comando('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
    await avaliar(`window.fecharModal();window.navegar(${JSON.stringify(pagina)},${JSON.stringify(modelo)});`);await pausa(600);
    const r=await avaliar(`(()=>{const t=document.getElementById('tabelaCotacoes'),linha=t.querySelector('tbody tr'),td=[...linha.children],b=[...td.at(-1).querySelectorAll('button')].filter(el=>el.getBoundingClientRect().width),rect=b.map(el=>el.getBoundingClientRect());return {cabecalho:getComputedStyle(t.querySelector('thead')).display,botoes:b.length,mesmaLinha:rect.every(r=>Math.abs(r.top-rect[0].top)<1),semSobreposicao:rect.every((r,i)=>!i||r.left>=rect[i-1].right),cabem:rect.at(-1).right<=td.at(-1).getBoundingClientRect().right,envioOculto:getComputedStyle(linha.querySelector('.cotacao-acoes-extras')).display==='none',status:td[3].querySelector('.badge').getBoundingClientRect().right<=td[4].getBoundingClientRect().left};})()`);
    assert.ok(r.cabecalho!=='none'&&r.botoes===5&&r.mesmaLinha&&r.semSobreposicao&&r.cabem&&r.envioOculto&&r.status,JSON.stringify(r));
    await avaliar(`(()=>{const linha=document.querySelector('#tabelaCotacoes tbody tr');window.__envioAcionado=0;linha.querySelector('[data-action="enviar-cliente"]').addEventListener('click',e=>{e.stopImmediatePropagation();window.__envioAcionado++;},{once:true});linha.querySelector('[data-pf-abrir]').click();})()`);
    assert.equal(await avaliar(`!![...document.querySelectorAll('.pf-detalhes-rodape button')].find(b=>b.textContent==='Enviar ao cliente')`),true);
    await avaliar(`[...document.querySelectorAll('.pf-detalhes-rodape button')].find(b=>b.textContent==='Enviar ao cliente').click();`);await pausa(100);
    assert.equal(await avaliar('window.__envioAcionado'),1);
    fs.writeFileSync(path.join(pasta,'orcamento-linha-'+modelo+'.png'),Buffer.from((await comando('Page.captureScreenshot',{format:'png'})).data,'base64'));
  }
  console.log('OK LAYOUT/ORÇAMENTOS: cabeçalho, cinco ações alinhadas, status sem sobreposição e envio disponível em Abrir nos três modelos.');
}
