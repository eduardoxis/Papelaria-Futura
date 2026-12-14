export function mensagemOrcamento(cliente,data=new Date()) {
  const hora=data.getHours();
  const saudacao=hora<12?'bom dia':hora<18?'boa tarde':'boa noite';
  const nome=String(cliente??'').trim();
  return `Oi, ${saudacao}${nome?', '+nome:''}! Tudo bem?\n\nSegue o orçamento em PDF para você conferir. Qualquer dúvida ou ajuste, estamos à disposição!`;
}
