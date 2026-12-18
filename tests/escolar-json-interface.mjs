export async function verificarJsonEscolar(comando) {
  const r = await comando("Runtime.evaluate", {
    awaitPromise: true,
    returnByValue: true,
    expression: String.raw`(async()=>{
    const checar=(v,m)=>{if(!v)throw Error(m);};
    const esperar=async f=>{for(let i=0;i<400;i++){if(f())return;await new Promise(r=>setTimeout(r,20));}throw Error('JSON não concluiu: '+document.body.textContent);};
    const root=document.getElementById('page-listas-escolares'),historico=document.getElementById('page-orcamentos-escolares');
    window.confirm=()=>true;
    window.navegar=page=>{root.hidden=page!=='listas-escolares';historico.hidden=page!=='orcamentos-escolares';document.dispatchEvent(new CustomEvent('navegacao',{detail:{page}}));};
    window.navegar('listas-escolares');
    root.querySelector('[data-es="nova"]')?.click();
    const escolher=(dados,pagina=root)=>{
      const input=pagina.querySelector('.es-importar-lista-json'),dt=new DataTransfer();
      dt.items.add(new File([typeof dados==='string'?dados:JSON.stringify(dados)],'lista.json',{type:'application/json'}));
      input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));
    };
    root.querySelector('[data-es="prompt-lista-json"]').click();
    await esperar(()=>document.querySelector('.es-prompt-lista-json[open]'));
    let prompt=document.querySelector('.es-prompt-lista-json');
    checar(prompt.querySelector('textarea').value.includes('UND, UNID ou unidade = UN'),'Prompt deve restringir e explicar as unidades');
    prompt.querySelector('[data-copiar-prompt]').click();await esperar(()=>window.__mensagemCopiada.includes('lista-escolar.json'));
    prompt.querySelector('[data-fechar-prompt]').click();
    window.__acoesEscolar=[];escolher('{');
    await esperar(()=>root.querySelector('.es-feedback').textContent.includes('JSON inválido'));
    checar(!window.__acoesEscolar.length,'JSON inválido não deve consultar o banco');
    const dados={cliente:'Cliente JSON',colegio:'Escola de teste',turma:'5 ano',itens:[
      {descricao:'Régua para atividade',quantidade:2,unidade:'und',valorUnitario:.01},
      {descricao:'Palitos de picolé',quantidade:2,unidade:'pct',valorUnitario:3},
      {descricao:'TNT azul',quantidade:.5,unidade:'metro',valorUnitario:4},
    ]};
    escolher(dados);await esperar(()=>document.querySelector('.es-conferencia[open]'));
    checar(!window.__acoesEscolar.length,'Conferência JSON deve acontecer antes das consultas');
    let modal=document.querySelector('.es-conferencia[open]');
    checar([...modal.querySelectorAll('[data-unidade]')].map(c=>c.value).join(',')==='UN,PCT,M','Unidades precisam vir das opções existentes');
    modal.querySelector('[data-cancelar]').click();await esperar(()=>!document.querySelector('.es-conferencia[open]'));
    await esperar(()=>!root.querySelector('[data-es="importar-lista-json"]').disabled);
    checar(!window.__acoesEscolar.length,'Cancelar não deve gravar ou apagar dados');
    escolher(dados);await esperar(()=>document.querySelector('.es-conferencia[open]'));
    document.querySelector('.es-conferencia [data-importar]').click();
    await esperar(()=>root.querySelector('.es-referencia')&&root.querySelector('.es-progresso')?.hidden);
    checar(root.querySelectorAll('.excel-table tbody tr').length===3,'Importação deve persistir os três materiais');
    checar(root.querySelector('[data-es-cadastro=cliente]').value==='Cliente JSON','Cliente importado incorreto');
    checar(root.querySelector('.excel-table tbody tr').textContent.includes('4,50'),'Preço do catálogo deve prevalecer sobre o preço do JSON');
    checar(window.__acoesEscolar.filter(a=>a==='inicio').length===1,'Não deve duplicar o orçamento');
    const primeira=root.querySelector('.excel-table tbody tr').textContent;
    window.__acoesEscolar=[];
    escolher({cliente:'Outro cliente',itens:[{descricao:'Borracha',quantidade:1,unidade:'und'}]});
    await esperar(()=>document.querySelector('.es-conferencia[open]'));
    document.querySelector('.es-conferencia [data-importar]').click();
    await esperar(()=>root.querySelectorAll('.excel-table tbody tr').length===4&&root.querySelector('.es-progresso')?.hidden);
    checar(root.querySelector('.excel-table tbody tr').textContent===primeira,'Adicionar JSON deve preservar os materiais anteriores');
    checar(root.querySelector('[data-es-cadastro=cliente]').value==='Cliente JSON','Adicionar itens não deve trocar o cliente do orçamento atual');
    checar(!window.__acoesEscolar.includes('inicio'),'Adicionar itens não deve criar outra venda/lista');
    window.navegar('orcamentos-escolares');
    checar(historico.querySelector('[data-es="importar-lista-json"]')&&historico.querySelector('[data-es="prompt-lista-json"]'),'Botões precisam aparecer também no histórico');
    escolher({cliente:'Cliente CVO',colegio:'CVO',itens:[{descricao:'Papel A4',unidade:'pct',secao:'COLETIVO'},{descricao:'Agenda',secao:'INDIVIDUAL'}]},historico);
    await esperar(()=>document.querySelector('.es-conferencia[open]'));
    modal=document.querySelector('.es-conferencia[open]');
    checar(modal.querySelectorAll('.es-conferencia-item').length===1,'CVO deve incluir somente o material coletivo');
    modal.querySelector('[data-importar]').click();
    await esperar(()=>!root.hidden&&root.querySelector('[data-es-cadastro=cliente]').value==='Cliente CVO'&&root.querySelector('.es-progresso')?.hidden);
    checar(root.querySelectorAll('.excel-table tbody tr').length===1,'Importação pelo histórico precisa gerar uma nova lista');
    const validade=root.querySelector('[data-es-cadastro=validade]');
    const telefone=root.querySelector('[data-es-cadastro=telefone]');
    telefone.value='(61) 99918-4452';telefone.dispatchEvent(new Event('input',{bubbles:true}));
    const observacao=root.querySelector('[data-es-cadastro=observacao]');
    observacao.value='Minha observação para o cliente';observacao.dispatchEvent(new Event('input',{bubbles:true}));
    validade.value='2027-02-10';validade.dispatchEvent(new Event('input',{bubbles:true}));
    root.querySelector('.es-feedback').textContent='';root.querySelector('[data-es="salvar"]').click();
    await esperar(()=>root.querySelector('.es-feedback').textContent==='Orçamento salvo.');
    window.navegar('orcamentos-escolares');
    await esperar(()=>[...historico.querySelectorAll('tbody tr')].some(tr=>tr.textContent.includes('Cliente CVO'))&&!historico.querySelector('#es-listas-pagina').hidden);
    [...historico.querySelectorAll('tbody tr')].find(tr=>tr.textContent.includes('Cliente CVO')).querySelector('[data-es="abrir-orcamento"]').click();
    await esperar(()=>!root.hidden&&root.querySelector('[data-es-cadastro=validade]').value==='2027-02-10');
    checar(root.querySelector('[data-es-cadastro=observacao]').value==='Minha observação para o cliente','Observação deve permanecer salva ao reabrir');
    checar(root.querySelector('[data-es-cadastro=telefone]').value==='(61) 99918-4452','Telefone deve permanecer salvo ao reabrir');
    window.navegar('orcamentos-escolares');
    escolher({cliente:'Cliente lista paginada',itens:Array.from({length:61},(_,i)=>({
      descricao:'Caderno de teste '+(i+1), quantidade:1, unidade:'UN', valorUnitario:5
    }))},historico);
    await esperar(()=>document.querySelector('.es-conferencia[open]'));
    document.querySelector('.es-conferencia [data-importar]').click();
    const barraItens=()=>root.querySelector('.excel-wrap + [data-paginacao-local-controles]');
    const primeiroItemVisivel=()=>root.querySelector('.excel-table tbody tr:not([data-pf-pagina-oculta]) td')?.textContent;
    await esperar(()=>!root.hidden&&barraItens()&&primeiroItemVisivel()==='1');
    for (const pagina of [2,3]) {
      barraItens().querySelector('[data-proxima]').click();
      const primeiroItem=String((pagina-1)*30+1);
      checar(primeiroItemVisivel()===primeiroItem,'A paginação deve exibir os materiais corretos');
      root.querySelector('.es-feedback').textContent='';
      root.querySelector('[data-es="salvar"]').click();
      await esperar(()=>root.querySelector('.es-feedback').textContent==='Orçamento salvo.'&&barraItens());
      checar(barraItens().textContent.includes('Página '+pagina+' de 3')&&primeiroItemVisivel()===primeiroItem,
        'Salvar deve manter os materiais visíveis na página '+pagina);
    }
    root.querySelector('.excel-table tbody tr:not([data-pf-pagina-oculta]) [data-es="revisar"]').click();
    await esperar(()=>root.querySelector('dialog[open] form'));
    const revisao=root.querySelector('dialog[open] form');
    revisao.elements.aprender.checked=true;
    revisao.elements.precoManual.value='5,00';
    revisao.requestSubmit();
    await esperar(()=>root.querySelector('.es-feedback').textContent.includes('Orçamento salvo e associação memorizada')&&barraItens());
    checar(primeiroItemVisivel()==='61'&&barraItens().textContent.includes('Página 3 de 3'),
      'Salvar pela revisão de um material também deve manter a página');
    const linhas=[...root.querySelectorAll('.excel-table tbody tr')];
    const pendente=linhas.find(tr=>tr.textContent.includes('Não identificado'));
    checar(pendente&&linhas.at(-1).textContent.includes('Identificado'),
      'Materiais identificados e não identificados devem permanecer na mesma tabela');
    checar(!root.querySelector('#es-pendencias'),'Não deve duplicar materiais em uma seção separada');
    root.querySelector('[data-es="pendencias"]').click();
    await esperar(()=>document.activeElement===pendente.querySelector('[data-es="revisar"]'));
    checar(!pendente.hasAttribute('data-pf-pagina-oculta')&&primeiroItemVisivel()==='1',
      'Revisar pendências deve abrir a página do primeiro material pendente');
    barraItens().querySelector('[data-proxima]').click();
    barraItens().querySelector('[data-proxima]').click();
    const removerVisivel=()=>{
      root.querySelector('.excel-table tbody tr:not([data-pf-pagina-oculta]) [data-es="remover-item"]').click();
    };
    removerVisivel();
    await esperar(()=>root.querySelector('dialog[open] [data-es="confirmar-remover-item"]'));
    root.querySelector('dialog[open] [data-es="confirmar-remover-item"]').click();
    await esperar(()=>root.querySelectorAll('.excel-table tbody tr').length===60&&barraItens()?.textContent.includes('Página 2 de 2'));
    checar(primeiroItemVisivel()==='31','Ao excluir a última linha da última página, voltar à página anterior');
    removerVisivel();
    await esperar(()=>root.querySelector('dialog[open] [data-es="confirmar-remover-item"]'));
    root.querySelector('dialog[open] [data-es="confirmar-remover-item"]').click();
    await esperar(()=>root.querySelectorAll('.excel-table tbody tr').length===59&&barraItens()?.textContent.includes('Página 2 de 2'));
    checar(primeiroItemVisivel()==='31','Excluir item deve manter a página atual');
    return true;
  })()`,
  });
  if (r.exceptionDetails)
    throw Error(
      r.exceptionDetails.exception?.description || r.exceptionDetails.text,
    );
  console.log(
    "OK JSON/INTERFACE: importação, preços, dados salvos e paginação preservada ao salvar nas páginas 2 e 3.",
  );
}
