import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";

export async function verificarDesconto({ avaliar, comando, pausa, pasta }) {
  await avaliar(
    `document.querySelector('#tabelaClientesCadastro')?.closest('body > div')?.remove();document.querySelector('#qaDetalhes')?.closest('body > div')?.remove();document.querySelectorAll('body > [data-paginacao-local-controles]').forEach(e=>e.remove());document.documentElement.classList.remove('intro-on','site-in');window.fecharModal();`,
  );
  const casos = [];
  for (const [modelo, largura] of [
    ["original", 320],
    ["fw3", 390],
    ["avenida", 1440],
  ]) {
    await comando("Emulation.setDeviceMetricsOverride", {
      width: largura,
      height: 900,
      deviceScaleFactor: 1,
      mobile: largura < 768,
    });
    const resultado = await avaliar(`(async()=>{
      const checar=(v,m)=>{if(!v)throw Error(m);};
      const esperar=async f=>{for(let i=0;i<250;i++){if(f())return;await new Promise(r=>setTimeout(r,25));}throw Error('Tempo esgotado: '+f+' | '+document.getElementById('toastContainer').textContent);};
      const campo=id=>document.getElementById(id);
      const escrever=(el,valor)=>{el.value=valor;el.dispatchEvent(new Event('input',{bubbles:true}));};
      const tipo=valor=>{campo('cotDescontoTipo').value=valor;campo('cotDescontoTipo').dispatchEvent(new Event('change',{bubbles:true}));};
      const dinheiro=id=>Number(campo(id).textContent.replace(/[^0-9,-]/g,'').replace(',','.'));
      window.navegar('nova-cotacao',${JSON.stringify(modelo)});
      await esperar(()=>!!campo('cotDescontoValor'));
      checar(campo('cotDescontoValor').value==='0','Novo orçamento herdou desconto anterior');
      escrever(campo('cotCliente'),'Cliente do desconto ${modelo}');campo('cotValidade').value='2026-12-31';
      const linha=document.querySelector('#tbodyItens tr[data-linha]');
      escrever(linha.querySelector('[data-campo="descricao"]'),'Produto do teste');
      escrever(linha.querySelector('[data-campo="quantidade"]'),'2');
      escrever(linha.querySelector('[data-campo="valorUnitario"]'),'R$ 50,00');
      checar(dinheiro('totalGeral')===100,'Subtotal incorreto');
      tipo('real');escrever(campo('cotDescontoValor'),'12.34');
      checar(dinheiro('totalGeral')===87.66,'Desconto em reais incorreto');
      checar(!campo('cotDescontoResumo').hidden,'Resumo do desconto oculto');
      tipo('percentual');escrever(campo('cotDescontoValor'),'12.5');
      checar(dinheiro('totalGeral')===87.5,'Desconto percentual incorreto');
      escrever(linha.querySelector('[data-campo="quantidade"]'),'3');
      checar(dinheiro('totalGeral')===131.25,'Quantidade não recalculou desconto');
      escrever(linha.querySelector('[data-campo="valorUnitario"]'),'R$ 40,00');
      checar(dinheiro('totalGeral')===105,'Preço não recalculou desconto');
      escrever(campo('cotDescontoValor'),'101');
      checar(!campo('cotDescontoErro').hidden&&!campo('cotDescontoValor').checkValidity(),'Percentual inválido foi aceito');
      tipo('real');escrever(campo('cotDescontoValor'),'121');
      checar(!campo('cotDescontoErro').hidden&&!campo('cotDescontoValor').checkValidity(),'Desconto maior que subtotal foi aceito');
      escrever(campo('cotDescontoValor'),'0');
      checar(campo('cotDescontoResumo').hidden&&dinheiro('totalGeral')===120,'Remover desconto não restaurou total');
      tipo('percentual');escrever(campo('cotDescontoValor'),'10');
      const descTipo=linha.querySelector('[data-campo="descontoItemTipo"]'),descValor=linha.querySelector('[data-campo="descontoItemValor"]');
      checar(linha.cells.length===10&&!!linha.querySelector('.col-desconto-item'),'Coluna de desconto ausente');
      const referencia=linha.cloneNode(true);
      referencia.querySelector('.col-desconto-item').remove();
      const alturaAtual=linha.getBoundingClientRect().height;
      linha.replaceWith(referencia);
      const alturaOriginal=referencia.getBoundingClientRect().height;
      referencia.replaceWith(linha);
      checar(Math.abs(alturaAtual-alturaOriginal)<0.5,'Coluna de desconto aumentou a altura original da linha');
      const rTipo=descTipo.getBoundingClientRect(),rValor=descValor.getBoundingClientRect();
      checar(Math.abs(rTipo.top-rValor.top)<0.5&&rTipo.right<=rValor.left+0.5,'Tipo e valor devem ficar lado a lado');
      const preencherDesconto=(tipo,valor)=>{
        descTipo.value=tipo;descTipo.dispatchEvent(new Event('change',{bubbles:true}));
        escrever(descValor,valor);
      };
      preencherDesconto('real','20');
      checar(dinheiro('totalGeral')===54,'R$ 20 devem ser descontados de cada unidade de R$ 40');
      escrever(linha.querySelector('[data-campo="quantidade"]'),'4');
      checar(dinheiro('totalGeral')===72,'Quantidade não multiplicou o preço unitário com desconto');
      escrever(linha.querySelector('[data-campo="valorUnitario"]'),'R$ 50,00');
      checar(dinheiro('totalGeral')===108,'Novo preço não recalculou o desconto unitário');
      escrever(linha.querySelector('[data-campo="quantidade"]'),'3');
      escrever(linha.querySelector('[data-campo="valorUnitario"]'),'R$ 40,00');
      preencherDesconto('real','41');
      checar(!descValor.checkValidity(),'Desconto acima do valor unitário foi aceito');
      preencherDesconto('percentual','10');
      checar(dinheiro('totalGeral')===97.2,'Desconto geral deve ser aplicado após o item');
      preencherDesconto('percentual','101');
      checar(!descValor.checkValidity()&&descValor.getAttribute('aria-invalid')==='true','Desconto de item inválido aceito');
      checar(Math.abs(linha.getBoundingClientRect().height-alturaOriginal)<0.5,'Erro aumentou a altura da linha');
      preencherDesconto('real','0');
      checar(dinheiro('totalGeral')===108,'Remover desconto do item não restaurou o total');
      preencherDesconto('percentual','10');
      checar(Math.abs(linha.getBoundingClientRect().height-alturaOriginal)<0.5,'Aplicar desconto aumentou a linha');
      campo('btnSalvarCotacao').click();
      await esperar(()=>!!campo('cotacaoEditandoId').value&&window.__gravacoesCotacao.length>0);
      const id=campo('cotacaoEditandoId').value, salvo=window.__cotacoesTeste.find(c=>c.id===id);
      checar(salvo.desconto.tipo==='percentual'&&salvo.desconto.valor===10&&salvo.valorTotal===97.2&&salvo.subtotal===108&&salvo.itens[0].descontoItem.valor===10&&salvo.itens[0].descontoItem.base==='unitario'&&salvo.itens[0].valorUnitarioLiquido===36,'Gravação perdeu desconto unitário ou total');
      await esperar(()=>campo("envioCotacaoStatus")&&campo("envioCotacaoStatus").textContent!=="Preparando PDF...");
      checar(campo('envioCotacaoTexto').value.replaceAll(String.fromCharCode(160),' ').includes('O valor total do orçamento é de R$ 97,20.'),'A mensagem deve informar o valor com os descontos de item e geral');
      window.fecharModal();
      await window.abrirCotacaoSomenteLeitura(id);
      checar(campo('cotDescontoTipo').disabled&&campo('cotDescontoValor').disabled,'Visualização permite mudar desconto');
      checar(Array.from(document.querySelectorAll('#tbodyItens [data-campo^="descontoItem"]')).every(c=>c.disabled),'Visualização permite mudar desconto do produto');
      checar(campo('cotDescontoTipo').value==='percentual'&&campo('cotDescontoValor').value==='10'&&dinheiro('totalGeral')===97.2,'Reabertura perdeu desconto');
      await window.editarCotacaoById(id);
      checar(!campo('cotDescontoTipo').disabled&&!campo('cotDescontoValor').disabled,'Edição não liberou desconto');
      const statusAnterior=campo('envioCotacaoStatus');
      checar(document.querySelector('#tbodyItens [data-campo="descontoItemValor"]').value==='10','Item perdeu desconto ao reabrir');
      checar(document.querySelector('#tbodyItens [data-campo="descontoItemTipo"]').value==='percentual','Tipo de desconto perdido ao reabrir');
      tipo('real');escrever(campo('cotDescontoValor'),'15');campo('btnSalvarCotacao').click();
      await esperar(()=>window.__cotacoesTeste.find(c=>c.id===id).desconto.tipo==='real');
      checar(window.__cotacoesTeste.find(c=>c.id===id).valorTotal===93,'Atualização não persistiu reais');
      await esperar(()=>campo('envioCotacaoStatus')!==statusAnterior&&!campo('btnSalvarCotacao').disabled);
      await esperar(()=>campo("envioCotacaoStatus")&&campo("envioCotacaoStatus").textContent!=="Preparando PDF...");
      checar(campo('envioCotacaoTexto').value.replaceAll(String.fromCharCode(160),' ').includes('O valor total do orçamento é de R$ 93,00.'),'A mensagem deve informar o valor atualizado após editar');
      window.fecharModal();
      const largura=document.documentElement.scrollWidth;
      checar(largura<=innerWidth+2,'Formulário estourou largura da tela: '+largura);
      return {modelo:${JSON.stringify(modelo)},largura:innerWidth,alturaLinha:alturaOriginal,colunas:10,valorSalvo:93,tipoSalvo:'real',reabertura:true,validacao:true};
    })()`);
    casos.push(resultado);
    await avaliar(
      "document.getElementById('toastContainer').replaceChildren();document.querySelector('#excelWrapItens').scrollIntoView({block:'center'})",
    );
    await pausa(150);
    const captura = await comando("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: false,
    });
    fs.writeFileSync(
      path.join(pasta, "desconto-" + modelo + "-" + largura + ".png"),
      Buffer.from(captura.data, "base64"),
    );
  }
  assert.equal(casos.length, 3);
  fs.writeFileSync(
    path.join(pasta, "desconto-resultado.json"),
    JSON.stringify(casos, null, 2),
  );
  console.log("OK DESCONTO/CHROME " + JSON.stringify(casos) + " · " + pasta);
}
