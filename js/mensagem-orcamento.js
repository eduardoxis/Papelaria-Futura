export function mensagemOrcamento(cliente,data=new Date(),{responsavel='',listaEscolar=false,totalCentavos=null}={}) {
  const hora=data.getHours();
  const saudacao=hora<12?'bom dia':hora<18?'boa tarde':'boa noite';
  const nome=String(cliente??'').trim();
  const apresentacao=responsavel?`Me chamo ${responsavel}, da Papelaria Futura.\n\n`:'';
  const documento=listaEscolar?'o orçamento da sua lista escolar':'o orçamento';
  const disponibilidade=responsavel?'Qualquer dúvida ou ajuste, estou à disposição. Pode me procurar!':'Qualquer dúvida ou ajuste, estamos à disposição!';
  const separador=responsavel?'\n\n':' ';
  const valor=Number.isSafeInteger(totalCentavos)&&totalCentavos>=0
    ? '\nO valor total do orçamento é de '+new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(totalCentavos/100)+'.'
    : '';
  const cobertura=listaEscolar?'\n\nSe tiver outro orçamento, pode me mandar. Podemos cobrir a oferta!':'';
  return `Oi, ${saudacao}${nome?', '+nome:''}! Tudo bem?\n\n${apresentacao}Segue ${documento} em PDF para você conferir.${valor}${cobertura}${separador}${disponibilidade}`;
}
