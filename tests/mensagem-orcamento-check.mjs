import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mensagemOrcamento} from '../js/mensagem-orcamento.js';

test('mensagem escolar informa o valor e oferece cobrir outro orçamento',()=>{
  const texto=mensagemOrcamento('Vicky Xavier',new Date(2026,11,17,15),{responsavel:'Carlos',listaEscolar:true,totalCentavos:12345});
  assert.equal(texto.replaceAll('\u00a0',' '),[
    'Oi, boa tarde, Vicky Xavier! Tudo bem?',
    'Me chamo Carlos, da Papelaria Futura.',
    'Segue o orçamento da sua lista escolar em PDF para você conferir.\nO valor total do orçamento é de R$ 123,45.',
    'Se tiver outro orçamento, pode me mandar. Podemos cobrir a oferta!',
    'Qualquer dúvida ou ajuste, estou à disposição. Pode me procurar!'
  ].join('\n\n'));
});

test('mensagens dos outros orçamentos preservam o texto anterior',()=>{
  assert.equal(mensagemOrcamento('Maria',new Date(2026,11,16,10)),
    'Oi, bom dia, Maria! Tudo bem?\n\nSegue o orçamento em PDF para você conferir. Qualquer dúvida ou ajuste, estamos à disposição!');
});
