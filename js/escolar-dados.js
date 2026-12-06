import {centavos, identificar, MAX_ITENS, normalizar, resumir, subtotal} from './escolar-core.js';
import {tipoArquivo} from './escolar-leitura.js';

export function validarProduto(valor) {
  const nome = String(valor.nome ?? '').trim();
  const unidade = String(valor.unidade ?? '').trim().toUpperCase();
  if (!normalizar(nome) || nome.length > 180 || !/^[\p{L}\d][\p{L}\d ./²³-]{0,23}$/u.test(unidade)) {
    throw new Error('Informe um nome e uma unidade válidos.');
  }
  return {nome,unidade,valorCentavos:centavos(valor.valorUnitario)};
}

export function itemEscolar(valor) {
  const texto = typeof valor.texto === 'string' ? valor.texto.trim().slice(0,220) : '';
  if (!texto) throw new Error('Informe o nome do material.');
  const quantidade = valor.quantidade;
  if (quantidade != null && (!Number.isSafeInteger(quantidade) || quantidade < 1 || quantidade > 10000000)) {
    throw new Error('Quantidade inválida.');
  }
  const id = valor.id ?? crypto.randomUUID();
  if (!idValido(id)) throw new Error('Identificador de material inválido.');
  const produtoId = quantidade && idValido(valor.produtoId) ? valor.produtoId : null;
  const precoManualCentavos = Number.isSafeInteger(valor.precoManualCentavos) && valor.precoManualCentavos >= 0 && valor.precoManualCentavos <= 1000000 ? valor.precoManualCentavos : null;
  return {id,texto,quantidade:quantidade ?? null,produtoId,emFalta:valor.emFalta === true,precoManualCentavos,
    original:typeof valor.original === 'string' ? valor.original.slice(0,300) : '',
    unidade:typeof valor.unidade === 'string' ? valor.unidade.slice(0,24) : null,
    motivo:typeof valor.motivo === 'string' ? valor.motivo.slice(0,180) : '',
    status:valor.status === 'confirmar' ? 'confirmar' : 'nao_identificado'};
}

export const idValido = (id) => typeof id === 'string' && /^[a-zA-Z0-9_-]{12,64}$/.test(id);

export function aplicarPrecos(itens,precos) {
  return itens.map(valor => {
    const item = itemEscolar(valor);
    const p = precos.get(item.produtoId);
    if (!p) return {...item,produtoId:null,valorCentavos:item.precoManualCentavos,
      subtotalCentavos:item.quantidade && item.precoManualCentavos != null ? subtotal(item.quantidade,item.precoManualCentavos) : null,motivo:item.motivo || 'Material pendente de revisão.'};
    return {...item,nome:p.nome,unidade:p.unidade,valorCentavos:p.valorCentavos,status:'identificado',motivo:'',
      subtotalCentavos:subtotal(item.quantidade,p.valorCentavos)};
  });
}

const registro = snap => ({...snap.data(),id:snap.id});
const encerrado = status => ['Finalizado','Cancelado','Excluindo'].includes(status);
const PARTES = 320000;

async function hash(texto) {
  const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(texto));
  return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
}
const chaveProduto = p => hash(normalizar(p.nome)+'|'+normalizar(p.unidade));

export function criarAcessoEscolar(sdk,db,sessao,{isAdmin=false,nome=''}={}) {
  const {collection,doc,query,where,orderBy,limit,startAfter,getDocFromServer,getDocsFromServer,writeBatch,runTransaction,setDoc,deleteDoc,serverTimestamp} = sdk;
  const refs = {
    produtos:collection(db,'escolar_produtos'),chaves:collection(db,'escolar_chaves'),
    orcamentos:collection(db,'escolar_orcamentos'),associacoes:collection(db,'escolar_associacoes'),
  };
  const produto = id => doc(refs.produtos,id);
  const preco = (ref,tabela,id) => doc(ref,'escolar_precos',tabela+'_'+id);
  const arquivoRef = (ref,id,i) => doc(ref,'escolar_originais',id+'-'+i);
  const obter = getDocFromServer;
  const listar = getDocsFromServer;
  const admin = () => { if (!isAdmin) throw new Error('Acesso administrativo necessário.'); };

  async function catalogo() {
    const snap = await listar(query(refs.produtos,orderBy('nome'),limit(2001)));
    if (snap.size>2000) throw new Error('O catálogo excede 2.000 produtos.');
    return snap.docs.map(registro);
  }

  async function gravarProduto(p,duplicados,atual) {
    const key = await chaveProduto(p);
    return runTransaction(db,async tx => {
      const chave = doc(refs.chaves,key);
      const reserva = await tx.get(chave);
      const antigo = atual && await tx.get(produto(atual));
      if (atual && !antigo.exists()) throw new Error('Produto não encontrado.');
      const existente = reserva.data()?.produtoId;
      if (existente && existente!==atual) {
        if (!duplicados || atual) throw new Error('Já existe um produto com esse nome e unidade.');
        if (duplicados==='ignorar') return false;
        if (duplicados==='reusar') {
          const salvo = await tx.get(produto(existente));
          if (!salvo.exists()) throw new Error('O cadastro vinculado não foi encontrado.');
          return registro(salvo);
        }
      }
      const pRef = atual || existente ? produto(atual || existente) : doc(refs.produtos);
      if (antigo && antigo.data().chave!==key) tx.delete(doc(refs.chaves,antigo.data().chave));
      tx.set(chave,{produtoId:pRef.id});
      tx.set(pRef,{...p,chave:key});
      return duplicados==='reusar' ? {...p,id:pRef.id} : true;
    });
  }

  async function lerOrcamento(snap) {
    if (!snap.exists()) throw new Error('Orçamento não encontrado.');
    const o = registro(snap);
    const itens = o.itens.slice(0,MAX_ITENS).flatMap(i => {
      try { return [itemEscolar(i)]; } catch { return []; }
    });
    const ids = [...new Set(itens.map(i=>i.produtoId).filter(Boolean))];
    const precos = new Map(await Promise.all(ids.map(async id=>[id,(await obter(preco(snap.ref,o.tabela,id))).data()])));
    const calculados = aplicarPrecos(itens,precos);
    const arquivos = o.arquivos.filter(a=>a && idValido(a.id) && typeof a.nome==='string' &&
      Number.isInteger(a.bytes) && a.bytes>0 && Number.isInteger(a.partes) && a.partes>0 && a.partes<=9);
    const avisos = o.avisos.filter(a=>typeof a==='string').map(a=>a.slice(0,220));
    const resumo = resumir(calculados,o.desconto);
    let status = o.fase;
    if (status === 'Em revisão') status = avisos.length ? 'Aguardando revisão' :
      resumo.confirmados < resumo.totalItens ? 'Orçamento parcial' : 'Orçamento completo';
    return {...o,itens:calculados,arquivos,avisos,resumo,status,criadoEm:o.criadoEm.toDate().toISOString()};
  }

  function versaoAtual(snap,versao) {
    if (!snap.exists()) throw new Error('Orçamento não encontrado.');
    const atual = snap.data();
    if (atual.versao!==versao) throw new Error('O orçamento foi alterado. Abra a versão mais recente.');
    return atual;
  }

  async function registrarPrecos(ref,itens,tabela,forcar) {
    const ids = [...new Set(itens.map(i=>i.produtoId).filter(Boolean))];
    for (let offset=0;offset<ids.length;offset+=8) {
      const grupo = ids.slice(offset,offset+8);
      await runTransaction(db,async tx => {
        const existentes = await Promise.all(grupo.map(id=>tx.get(preco(ref,tabela,id))));
        const faltantes = existentes.flatMap((snap,i)=>forcar || !snap.exists() ? [grupo[i]] : []);
        const produtos = await Promise.all(faltantes.map(id=>tx.get(produto(id))));
        for (const snap of produtos) {
          if (!snap.exists()) throw new Error('Um produto saiu do catálogo. Revise a associação para continuar.');
          const {nome,unidade,valorCentavos} = snap.data();
          tx.set(preco(ref,tabela,snap.id),{produtoId:snap.id,tabela,nome,unidade,valorCentavos});
        }
      });
    }
  }

  async function gravarOrcamento(ref,corpo,forcar) {
    const anterior = await obter(ref);
    const base = versaoAtual(anterior,corpo.versao);
    if (encerrado(base.fase)) throw new Error('Reabra o orçamento antes de editar.');
    const itens = (forcar ? base.itens : corpo.itens)?.map(itemEscolar);
    if (!itens?.length || itens.length>MAX_ITENS) throw new Error('Adicione de 1 a 150 materiais.');
    if (new Set(itens.map(i=>i.id)).size!==itens.length) throw new Error('Cada material deve ter um identificador diferente.');
    const tabela = base.tabela + Number(forcar);
    const arquivos = base.arquivos.filter(a=>a && idValido(a.id) && Number.isInteger(a.bytes) && a.bytes>0);
    const partes = [];
    let bytes = arquivos.reduce((n,a)=>n+a.bytes,0);
    for (const a of corpo.arquivos ?? []) {
      const bin = atob(a.base64);
      bytes += bin.length;
      if (arquivos.length>=12 || bytes>2000000) throw new Error('Até 12 originais, somando no máximo 2 MB.');
      const arquivo = {id:crypto.randomUUID(),nome:String(a.nome || 'Documento').slice(0,150),
        tipo:await tipoArquivo(new Blob([Uint8Array.from(bin,c=>c.charCodeAt(0))])),bytes:bin.length,partes:Math.ceil(a.base64.length/PARTES)};
      arquivos.push(arquivo);
      for (let i=0;i<arquivo.partes;i++) partes.push([arquivoRef(ref,arquivo.id,i),a.base64.slice(i*PARTES,(i+1)*PARTES)]);
    }
    await registrarPrecos(ref,itens,tabela,forcar);
    await runTransaction(db,async tx => {
      versaoAtual(await tx.get(ref),corpo.versao);
      for (const [r,dados] of partes) tx.set(r,{dados});
      const desconto = corpo.desconto;
      if (desconto && (!['real','percentual'].includes(desconto.tipo) || !Number.isSafeInteger(desconto.valor) || desconto.valor < 0 || desconto.valor > (desconto.tipo === 'percentual' ? 10000 : 1000000))) throw new Error('Desconto inválido.');
      const cadastro = !forcar && corpo.cadastro ? Object.fromEntries(['cliente','colegio','turma']
        .map(campo => [campo,String(corpo.cadastro[campo] ?? '').trim().slice(0,100)])) : {};
      tx.update(ref,{...cadastro,...(desconto ? {desconto} : {}),itens,tabela,arquivos,avisos:forcar ? base.avisos :
        (corpo.avisos ?? []).slice(0,40).map(v=>String(v).slice(0,220)),fase:'Em revisão',versao:base.versao+1});
    });
    return lerOrcamento(await obter(ref));
  }

  async function excluirOrcamento(ref,versao) {
    await runTransaction(db,async tx => {
      const anterior = await tx.get(ref);
      const base = versaoAtual(anterior,versao);
      if (base.fase!=='Excluindo') tx.update(ref,{fase:'Excluindo',versao:base.versao+1});
    });
    for (const grupo of ['escolar_precos','escolar_originais']) {
      const sub = collection(ref,grupo);
      let pagina;
      do {
        pagina = await listar(query(sub,limit(100)));
        const batch = writeBatch(db);
        for (const filho of pagina.docs) batch.delete(filho.ref);
        if (pagina.size) await batch.commit();
      } while (pagina.size===100);
    }
    await deleteDoc(ref);
    return {};
  }

  const operacoes = {
    catalogo,
    async pesquisar_produtos({texto}) {
      const termo = String(texto ?? '').trim().slice(0,100);
      if (termo.length < 3) return [];
      const minusculo = termo.toLocaleLowerCase('pt-BR');
      const variantes = new Set([termo,minusculo,termo.toLocaleUpperCase('pt-BR'),minusculo[0].toLocaleUpperCase('pt-BR') + minusculo.slice(1)]);
      for (const prefixo of variantes) {
        const snap = await listar(query(refs.produtos,where('nome','>=',prefixo),where('nome','<=',prefixo+'\uf8ff'),orderBy('nome'),limit(12)));
        if (snap.size) return snap.docs.map(registro);
      }
      return [];
    },
    async identificar({itens},sinal) {
      const produtos = await catalogo();
      sinal?.throwIfAborted();
      const p = new Map(produtos.map(i=>[i.id,i]));
      const resultados = await Promise.all(itens.slice(0,MAX_ITENS).map(async entrada => {
        const item = itemEscolar(entrada);
        const chave = await hash(normalizar(item.texto));
        const associacao = (await obter(doc(refs.associacoes,chave))).data();
        const resultado = identificar(item,produtos,associacao?.produtoId);
        return {...aplicarPrecos([resultado],p)[0],sugestoes:resultado.sugestoes};
      }));
      return {catalogoVazio:!produtos.length,itens:resultados};
    },
    async produto_memorizar({produto:p}) {
      admin();
      return gravarProduto(validarProduto(p),'reusar');
    },
    async produto_salvar({id,produto:p}) {
      admin();
      await gravarProduto(validarProduto(p),null,id);
      return {};
    },
    async produto_importar({produtos,duplicados}) {
      admin();
      const unicos = new Map();
      for (const valor of produtos.slice(0,200)) {
        const p = validarProduto(valor);
        unicos.set(await chaveProduto(p),p);
      }
      let gravados = 0;
      for (const p of unicos.values()) if (await gravarProduto(p,duplicados)) gravados++;
      return {gravados,ignorados:produtos.length-gravados};
    },
    async produto_excluir({ids}) {
      admin();
      await runTransaction(db,async tx => {
        const snaps = await Promise.all([...new Set(ids.slice(0,200))].map(id=>tx.get(produto(id))));
        for (const p of snaps.filter(s=>s.exists())) {
          tx.delete(p.ref);
          tx.delete(doc(refs.chaves,p.data().chave));
        }
      });
      return {};
    },
    async associacoes() {
      admin();
      return (await listar(query(refs.associacoes,orderBy('texto'),limit(2000)))).docs.map(registro);
    },
    async associar({texto,produtoId},_sinal,usuario) {
      admin();
      const ref = doc(refs.associacoes,await hash(normalizar(texto)));
      await setDoc(ref,{texto:String(texto).trim().slice(0,220),produtoId,confirmadoPor:usuario.uid});
      return {};
    },
    async desassociar({id}) {
      admin();
      await deleteDoc(doc(refs.associacoes,id));
      return {};
    },
    async inicio(corpo,sinal,usuario) {
      const contador = doc(db,'escolar_contadores','orcamentos');
      return runTransaction(db,async tx => {
        const anterior = await tx.get(contador);
        sinal?.throwIfAborted();
        const numero = (anterior.data()?.ultimo ?? 0) + 1;
        if (!Number.isSafeInteger(numero)) throw new Error('Limite da numeração atingido.');
        const ref = doc(refs.orcamentos,String(numero));
        tx.set(contador,{ultimo:numero});
        tx.set(ref,{dono:usuario.uid,numero,cliente:nome.slice(0,100),criadoEm:serverTimestamp(),
          arquivos:[],itens:[],tabela:1,avisos:[],fase:'Processando',versao:1});
        return {id:ref.id,versao:1};
      });
    },
    async orcamentos({cursor,apenasMeus,tamanho},_sinal,usuario) {
      const filtros = !isAdmin || apenasMeus ? [where('dono','==',usuario.uid)] : [];
      filtros.push(orderBy('criadoEm','desc'));
      if (cursor) filtros.push(startAfter(await obter(doc(refs.orcamentos,cursor))));
      const porPagina = tamanho === 15 ? 15 : 20;
      const snap = await listar(query(refs.orcamentos,...filtros,limit(porPagina+1)));
      return {registros:await Promise.all(snap.docs.slice(0,porPagina).map(lerOrcamento)),proximo:snap.size>porPagina?snap.docs[porPagina-1].id:null};
    },
    async orcamento({id}) {
      return lerOrcamento(await obter(doc(refs.orcamentos,id)));
    },
    async salvar(corpo,sinal,usuario) {
      const inicio = corpo.id ? corpo : {...corpo,...await operacoes.inicio({},sinal,usuario)};
      return gravarOrcamento(doc(refs.orcamentos,inicio.id),inicio,false);
    },
    async reprecificar(corpo) {
      admin();
      return gravarOrcamento(doc(refs.orcamentos,corpo.id),corpo,true);
    },
    async status({id,versao,status}) {
      admin();
      const ref = doc(refs.orcamentos,id);
      if (!['Finalizado','Cancelado','Aguardando revisão'].includes(status)) throw new Error('Status inválido.');
      if (status==='Finalizado') {
        const o = await lerOrcamento(await obter(ref));
        if (!o.itens.length || o.avisos.length || o.resumo.confirmados<o.resumo.totalItens) throw new Error('Resolva as pendências antes de finalizar.');
      }
      await runTransaction(db,async tx => {
        const base = versaoAtual(await tx.get(ref),versao);
        if (base.fase==='Excluindo') throw new Error('Este orçamento está em exclusão.');
        tx.update(ref,{fase:status==='Aguardando revisão'?'Em revisão':status,versao:versao+1});
      });
      return lerOrcamento(await obter(ref));
    },
    excluir({id,versao}) {
      return excluirOrcamento(doc(refs.orcamentos,id),versao);
    },
    async arquivo({id,arquivo}) {
      const ref = doc(refs.orcamentos,id);
      const o = (await obter(ref)).data();
      const a = o?.arquivos.find(x=>x?.id===arquivo);
      if (!a || !Number.isInteger(a.partes) || a.partes<1 || a.partes>9) throw new Error('Arquivo não encontrado.');
      const partes = await Promise.all(Array.from({length:a.partes},(_,i)=>obter(arquivoRef(ref,a.id,i))));
      if (partes.some(p=>!p.exists())) throw new Error('Arquivo incompleto.');
      const base64 = partes.map(p=>p.data().dados).join('');
      const tipo = await tipoArquivo(new Blob([Uint8Array.from(atob(base64),c=>c.charCodeAt(0))]));
      return {base64,nome:String(a.nome),tipo};
    },
  };

  return async (op,corpo={},sinal) => {
    if (!Object.hasOwn(operacoes,op)) throw new Error('Operação inválida.');
    try {
      const usuario = await sessao();
      if (!usuario) throw new Error('Entre na sua conta para continuar.');
      sinal?.throwIfAborted();
      return await operacoes[op](corpo,sinal,usuario);
    } catch(e) {
      if (e.code==='permission-denied') throw new Error('Acesso recusado. Verifique a conta e as regras publicadas do Firebase.');
      if (e.code==='unavailable') throw new Error('O Firebase está indisponível. Verifique a conexão e tente novamente.');
      throw e;
    }
  };
}
