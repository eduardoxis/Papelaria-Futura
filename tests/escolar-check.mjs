import assert from 'node:assert/strict';
import { test } from 'node:test';
import { centavos, extrairLinhas, identificar, resumir, subtotal } from '../js/escolar-core.js';
import { lerCatalogo, revisarImportacao } from '../js/escolar-importacao.js';
import { aplicarPrecos } from '../js/escolar-dados.js';

const catalogo = [
  ['Lápis preto HB nº 2','UN',150],['Borracha branca','UN',200],['Caderno 96 folhas','UN',1200],
  ['Caderno 200 folhas','UN',2500],['Lápis de cor 12 cores','CX',1800],['Lápis de cor 24 cores','CX',3200],
  ['Papel A4 500 folhas','RESMA',2990],['Cola branca 90g','UN',550],['Tesoura sem ponta','UN',650],
].map(([nome,unidade,valorCentavos],i)=>({id:'produto-teste-'+i,nome,unidade,valorCentavos}));

test('lê características, quantidades, abreviações, plurais e converte folhas em resmas',() => {
  const linhas=extrairLinhas('ESCOLA FUTURA\nAluno: Exemplo\n01/02/2026\n3 lápis de escrever\n02 borrachas brancas\n04 cadernos de 96 fls\n02 colas brancas 90 gramas\n01 caixa de lápis de cor 12 un\n500 folhas de papel A4');
  const itens=linhas.map(i=>identificar(i,catalogo));
  assert.deepEqual(itens.map(i=>i.quantidade),[3000,2000,4000,2000,1000,1000]);
  assert.equal(itens.length,6);
  assert.ok(itens.every(i=>i.status==='identificado'));
  assert.equal(resumir(aplicarPrecos(itens,new Map(catalogo.map(p=>[p.id,p])))).totalCentavos,11540);
  assert.equal(subtotal(1333,199),265);
  assert.equal(centavos('R$ 1.234,56'),123456);
});

test('encaminha correspondências ambíguas, quantidades ausentes e produtos fora do catálogo',() => {
  const linhas=extrairLinhas('2 Cadernos\nCaderno 96 folhas\n2 cola branca 40g\n2 papel A4 300 folhas\n04 sopradores\n250 folhas de papel A4');
  const itens=linhas.map(i=>identificar(i,catalogo));
  assert.deepEqual(itens.map(i=>i.status),['confirmar','confirmar','nao_identificado','nao_identificado','nao_identificado','confirmar']);
  assert.equal(identificar(linhas[2],catalogo,catalogo[7].id).produtoId,null);
  assert.equal(identificar(extrairLinhas('2 papel a4 500 folhas')[0],catalogo).quantidade,2000);
});
test('importa JSON e CSV, detecta valores inválidos e duplicados',() => {
  const csv='\uFEFFnome;unidade;valorUnitario\r\n"Borracha branca";UN;2,00\r\n"Lápis; cor";CX;18\r\n"Lápis; cor";CX;20\r\n";";UN;-2';
  const revisao=revisarImportacao(lerCatalogo(csv,false),catalogo);
  assert.deepEqual(revisao.map(r=>r.nota).slice(0,3),['Já cadastrado','Novo','Repetido no arquivo']);
  assert.ok(revisao.at(-1).erro);
  assert.equal(lerCatalogo('[{"nome":"Caderno","unidade":"UN","valorUnitario":12}]',true).length,1);
});
test('calcula com os preços protegidos e ignora preços enviados no material',() => {
  const p=catalogo[0];
  const item={id:'material-teste-01',texto:'Lápis preto',quantidade:2000,produtoId:p.id,valorCentavos:1,subtotalCentavos:1};
  const historico=new Map([[p.id,p]]);
  assert.equal(aplicarPrecos([item],historico)[0].subtotalCentavos,300);
  assert.equal(aplicarPrecos([{...item,quantidade:3000}],historico)[0].subtotalCentavos,450);
  assert.equal(aplicarPrecos([item],new Map([[p.id,{...p,valorCentavos:190}]]))[0].subtotalCentavos,380);
  assert.equal(aplicarPrecos([item],new Map())[0].status,'nao_identificado');
  assert.throws(()=>aplicarPrecos([{...item,quantidade:Infinity}],historico),/Quantidade inválida/);
});

test('preserva disponibilidade e preço manual sem alterar o preço do catálogo', () => {
  const produto = catalogo[0];
  const itens = aplicarPrecos([
    {texto:'Produto em falta',quantidade:2000,produtoId:produto.id,emFalta:true,precoManualCentavos:1},
    {texto:'Material sem associação',quantidade:2000,precoManualCentavos:370},
  ],new Map([[produto.id,produto]]));
  assert.equal(itens[0].emFalta,true);
  assert.equal(itens[0].valorCentavos,produto.valorCentavos);
  assert.equal(itens[1].status,'nao_identificado');
  assert.equal(itens[1].valorCentavos,370);
  assert.equal(resumir(itens).totalCentavos,740);
});
