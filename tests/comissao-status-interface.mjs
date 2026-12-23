import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";

export async function verificarStatusComissao({
  avaliar,
  comando,
  pausa,
  pasta,
}) {
  await avaliar(
    `document.querySelector('#tabelaClientesCadastro')?.closest('body > div')?.remove();document.querySelector('#qaDetalhes')?.closest('body > div')?.remove();document.querySelectorAll('body > [data-paginacao-local-controles]').forEach(e=>e.remove());document.documentElement.classList.remove('intro-on','site-in');window.fecharModal();`,
  );
  const resultado = await avaliar(`(async()=>{
    const checar=(v,m)=>{if(!v)throw Error(m);};
    const esperar=async f=>{for(let i=0;i<250;i++){if(f())return;await new Promise(r=>setTimeout(r,25));}throw Error('Tempo esgotado: '+f+' | '+document.getElementById('toastContainer').textContent);};
    const botao=()=>document.querySelector('#comissaoCards [data-action="alternar-ativo"][data-id="0000"]');
    const escrever=(el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));};
    const voltar=async()=>{window.fecharModal();window.navegar('comissao');document.getElementById('btnVoltarComissao').click();await esperar(()=>!!botao());};
    const finalizar=async()=>{
      const selecaoAnterior=document.getElementById('mCaixaSelectComissao');
      window.navegar('caixa');
      if(!document.querySelector('#tbodyCaixaItens tr [data-action]')){
        document.querySelector('[data-atalho="P"]').click();
        await esperar(()=>!!document.querySelector('#mCaixaListaProd [data-id]'));
        document.querySelector('#mCaixaListaProd [data-preco-id]').value='10';
        document.querySelector('#mCaixaListaProd [data-id]').click();
        await esperar(()=>!!document.querySelector('#tbodyCaixaItens tr [data-action]'));
      }
      document.getElementById('btnFinalizarVenda').click();
      await esperar(()=>!!document.getElementById('mCaixaSelectComissao')&&document.getElementById('mCaixaSelectComissao')!==selecaoAnterior);
      return Array.from(document.getElementById('mCaixaSelectComissao').options,o=>o.value);
    };
    await voltar();
    checar(botao().dataset.ativo==='true','Planilha antiga deve começar ativa no caixa');
    const leituras=window.__leituras.length;
    botao().click();
    await esperar(()=>!!document.getElementById('inputSenhaComissao'));
    await new Promise(r=>setTimeout(r,180));
    document.getElementById('inputSenhaComissao').value='123';document.getElementById('btnConfirmarSenhaC').click();
    await esperar(()=>botao().dataset.ativo==='false'&&!botao().disabled);
    checar(window.__planilhasTeste.find(c=>c.id==='0000').ativaNoCaixa===false,'Status não foi persistido');
    checar(window.__leituras.length===leituras,'Alternar status releu toda a lista');
    await voltar();
    checar(botao().dataset.ativo==='false','Status perdido ao recarregar a lista');
    const pdf=document.querySelector('#comissaoCards [data-action="pdf"][data-id="0000"]');
    checar(pdf&&!pdf.disabled,'Planilha oculta perdeu a ação de PDF');
    document.querySelector('#comissaoCards [data-action="abrir"][data-id="0000"]').click();
    await esperar(()=>!!document.querySelector('#tbodyComissao tr[data-registro-id]'));
    checar(document.getElementById('tbodyComissao').textContent.includes('Cliente histórico'),'Histórico da planilha foi alterado');
    document.getElementById('btnVoltarComissao').click();
    await esperar(()=>!!botao());
    document.querySelector('#comissaoCards [data-action="editar"][data-id="0000"]').click();
    await esperar(()=>!document.getElementById('btnAdicionarLinhaComissao').hidden);
    await esperar(()=>!!document.querySelector('#tbodyComissao tr[data-registro-id]'));
    document.getElementById('btnAdicionarLinhaComissao').click();
    const nova=document.querySelector('#tbodyComissao tr[data-linha]:last-child');
    escrever(nova.querySelector('[data-campo="cliente"]'),'Registro manual na planilha oculta');
    document.getElementById('btnSalvarComissao').click();
    await esperar(()=>window.__gravacoesPlanilha.some(g=>g.path.startsWith('comissoes/0000/registros/')));
    await esperar(()=>!document.getElementById('btnSalvarComissao').disabled);
    checar(window.__planilhasTeste.find(c=>c.id==='0000').ativaNoCaixa===false,'Registro manual mudou a disponibilidade no caixa');
    const ocultas=await finalizar();
    checar(!ocultas.includes('0000')&&!ocultas.includes('0001')&&ocultas.includes('0002')&&ocultas.includes('0003'),'Caixa não separou planilhas ocultas, ativas e antigas');
    await voltar();botao().click();
    await esperar(()=>botao().dataset.ativo==='true'&&!botao().disabled);
    const reativadas=await finalizar();checar(reativadas.includes('0000'),'Planilha reativada não voltou ao caixa');
    await voltar();window.__falharStatus=true;botao().click();
    await esperar(()=>!botao().disabled);window.__falharStatus=false;
    checar(botao().dataset.ativo==='true'&&window.__planilhasTeste.find(c=>c.id==='0000').ativaNoCaixa===true,'Falha de gravação alterou o status');
    document.getElementById('btnNovaComissao').click();
    escrever(document.getElementById('comissaoTitulo'),'Nova planilha ativa');
    document.getElementById('comissaoSenha').value='1234';document.getElementById('comissaoSenhaConf').value='1234';
    document.getElementById('btnCriarComissao').click();
    await esperar(()=>window.__planilhasTeste.some(c=>c.titulo==='Nova planilha ativa'));
    checar(window.__planilhasTeste.find(c=>c.titulo==='Nova planilha ativa').ativaNoCaixa===true,'Nova planilha não começou ativa no caixa');
    window.fecharModal();await esperar(()=>!!botao());
    return {persistencia:true,reativacao:true,historicoPreservado:true,registroManual:true,novasAtivas:true,falhaSemAlteracao:true,leiturasExtrasAoAlternar:0};
  })()`);
  assert.ok(
    resultado.registroManual && resultado.persistencia && resultado.reativacao,
  );
  for (const largura of [320, 390, 1440]) {
    await comando("Emulation.setDeviceMetricsOverride", {
      width: largura,
      height: 900,
      deviceScaleFactor: 1,
      mobile: largura < 768,
    });
    await pausa(100);
    assert.ok(
      await avaliar("document.documentElement.scrollWidth<=innerWidth+2"),
      "Status de comissão causou estouro da tela",
    );
    assert.ok(
      await avaliar(
        'document.getElementById("page-comissao").getBoundingClientRect().width>=Math.min(innerWidth*.85,700)',
      ),
      "Conteúdo da comissão ficou comprimido",
    );
    if (largura === 390) {
      await avaliar(
        'document.getElementById("toastContainer").replaceChildren();window.scrollTo(0,0)',
      );
      const captura = await comando("Page.captureScreenshot", {
        format: "png",
        captureBeyondViewport: false,
      });
      fs.writeFileSync(
        path.join(pasta, "comissao-status-mobile.png"),
        Buffer.from(captura.data, "base64"),
      );
    }
  }
  fs.writeFileSync(
    path.join(pasta, "comissao-status.json"),
    JSON.stringify(resultado, null, 2),
  );
  console.log(
    "OK COMISSÃO/STATUS: " + JSON.stringify(resultado) + " · " + pasta,
  );
}
