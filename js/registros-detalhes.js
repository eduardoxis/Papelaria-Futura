// Resumo visual apenas: os dados originais permanecem na linha e no banco.
export function prepararDetalhesRegistro(tabela,corpo){
  tabela.removeAttribute('data-pf-cartoes');
  for(const linha of corpo.children){
    if(linha.children.length<2)continue;
    for(const celula of linha.children){
      if(celula.querySelector('button,a,input,select,textarea,.pf-registro-resumo'))continue;
      const resumo=document.createElement('div');resumo.className='pf-registro-resumo';
      resumo.append(...celula.childNodes);celula.append(resumo);
    }
    if(linha.querySelector('[data-pf-abrir]'))continue;
    const abrir=document.createElement('button');abrir.type='button';abrir.className='btn-action btn-action--view';
    abrir.dataset.pfAbrir='';abrir.textContent='Abrir';abrir.setAttribute('aria-label','Abrir informações completas do registro');
    abrir.onclick=e=>{e.stopPropagation();mostrar(linha,tabela);};
    const celula=linha.lastElementChild;
    let acoes=celula.querySelector('.td-actions-wrap,.vc-acoes,.pf-registro-acoes');
    if(!acoes){acoes=document.createElement('div');acoes.className='pf-registro-acoes';acoes.append(...celula.childNodes);celula.append(acoes);}
    acoes.classList.add('pf-registro-acoes');acoes.append(abrir);
  }
}
function mostrar(linha,tabela){
  const dialogo=document.createElement('dialog');dialogo.className='pf-detalhes-registro';
  const titulo=document.createElement('h2');titulo.textContent='Informações completas';dialogo.append(titulo);
  const lista=document.createElement('dl');
  const titulos=[...tabela.querySelectorAll('thead tr:last-child th')].map(t=>t.textContent.trim());
  [...linha.children].forEach((celula,i)=>{
    if(/ações|selecionar/i.test(titulos[i]||'')||celula.querySelector('input,select,textarea'))return;
    const nome=document.createElement('dt'),valor=document.createElement('dd');
    nome.textContent=titulos[i]||'Campo '+(i+1);valor.textContent=celula.textContent.trim()||'—';lista.append(nome,valor);
  });dialogo.append(lista);
  const fechar=document.createElement('button');fechar.type='button';fechar.className='btn-primary';fechar.textContent='Fechar';fechar.onclick=()=>dialogo.close();dialogo.append(fechar);
  dialogo.addEventListener('close',()=>dialogo.remove(),{once:true});document.body.append(dialogo);dialogo.showModal();
}
