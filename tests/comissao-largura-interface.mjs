import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";

export async function verificarLarguraComissao({
  avaliar,
  comando,
  pausa,
  pasta,
}) {
  await avaliar(`(async()=>{
    const esperar=async f=>{for(let i=0;i<300;i++){if(f())return;await new Promise(r=>setTimeout(r,20));}throw Error('Planilha não abriu');};
    document.querySelector('#tabelaClientesCadastro')?.closest('body > div')?.remove();
    document.querySelectorAll('body > [data-paginacao-local-controles]').forEach(e=>e.remove());
    document.querySelector('#qaDetalhes')?.closest('body > div')?.remove();
    window.fecharModal();window.navegar('comissao');
    await esperar(()=>document.querySelector('#comissaoCards [data-action="editar"]'));
    document.querySelector('#comissaoCards [data-action="editar"]').click();
    await esperar(()=>document.getElementById('inputSenhaComissao'));
    document.getElementById('inputSenhaComissao').value='123';document.getElementById('btnConfirmarSenhaC').click();
    await esperar(()=>document.querySelector('#tbodyComissao [data-campo="data"]'));
    await esperar(()=>document.getElementById('tableWrapComissao').clientWidth>0);
    await new Promise(r=>setTimeout(r,100));
    if(document.querySelector('#tbodyComissao [data-pf-abrir]'))throw Error('Abrir não deve invadir os campos da edição');
    if(document.querySelector('#tbodyComissao').closest('table').hasAttribute('data-pf-registros'))throw Error('Estilo de listagem não pode comprimir a edição');
  })()`);
  const casos = [];
  for (const largura of [1366, 1600, 1920, 390]) {
    await comando("Emulation.setDeviceMetricsOverride", {
      width: largura,
      height: 1000,
      deviceScaleFactor: 1,
      mobile: largura === 390,
    });
    await pausa(250);
    const r = await avaliar(`(()=>{
      const w=document.getElementById('tableWrapComissao'),t=w.querySelector('table'),tr=document.querySelector('#tbodyComissao tr');
      const campos=[...tr.querySelectorAll('[data-campo]')].map(el=>{const a=el.getBoundingClientRect(),b=el.closest('td').getBoundingClientRect();return {campo:el.dataset.campo,largura:a.width,cabe:a.left>=b.left-1&&a.right<=b.right+1};});
      const celulas=[...tr.children].map(c=>c.getBoundingClientRect());
return {altura:tr.getBoundingClientRect().height,tela:innerWidth,tabela:t.getBoundingClientRect().width,area:w.clientWidth,campos,semSobreposicao:innerWidth<901||celulas.every((c,i)=>!i||c.left>=celulas[i-1].right-1),final:Math.abs(celulas.at(-1).right-t.getBoundingClientRect().right)};
    })()`);
    assert.ok(Math.abs(r.tabela - r.area) <= 1, JSON.stringify(r));
    assert.ok(
      r.campos.every((c) => c.cabe && c.largura > 30) && r.semSobreposicao,
      JSON.stringify(r),
    );
    if (largura > 900)
      assert.ok(r.final <= 1 && r.altura <= 70, JSON.stringify(r));
    fs.writeFileSync(
      path.join(pasta, "comissao-colunas-" + largura + ".png"),
      Buffer.from(
        (await comando("Page.captureScreenshot", { format: "png" })).data,
        "base64",
      ),
    );
    casos.push(r);
  }
  console.log("OK COMISSÃO/LARGURA: " + JSON.stringify(casos));
}
