import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mensagemOrcamento} from '../js/mensagem-orcamento.js';

test('mensagem escolar mantém cliente e valor e orienta sobre o código do vendedor',()=>{
  const texto=mensagemOrcamento('Maria',new Date(2026,11,16,10),{responsavel:'Carlos',listaEscolar:true,totalCentavos:12345});
  assert.ok(texto.includes('bom dia, Maria'));
  assert.ok(texto.includes('Me chamo Carlos, da Papelaria Futura.'));
  assert.ok(texto.replaceAll('\u00a0',' ').includes('Valor total do orçamento: R$ 123,45'));
  assert.ok(texto.includes('Se pedirem o código do vendedor no caixa, é só informar 1006, combinado?'));
  assert.ok(texto.endsWith('Qualquer dúvida ou ajuste, estou à disposição. Pode me procurar!'));
});

test('mensagens dos outros orçamentos preservam o texto anterior',()=>{
  assert.equal(mensagemOrcamento('Maria',new Date(2026,11,16,10)),
    'Oi, bom dia, Maria! Tudo bem?\n\nSegue o orçamento em PDF para você conferir. Qualquer dúvida ou ajuste, estamos à disposição!');
});
