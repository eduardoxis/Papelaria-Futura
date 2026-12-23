import fs from "node:fs";
import assert from "node:assert/strict";
import { criarCacheLeituras } from "../js/leituras-cache.js";
const url = (s) =>
  "data:text/javascript;base64," + Buffer.from(s).toString("base64");
const fonte = (n) =>
  fs.readFileSync(new URL("../js/" + n, import.meta.url), "utf8");
const helper = new URL("./escolar-sdk-memoria.mjs", import.meta.url).href;
const sdkUrl =
  url(`import {criarBancoEscolarTeste} from ${JSON.stringify(helper)};
export const banco=criarBancoEscolarTeste(150);
export const {query,limit,startAfter,where,orderBy,getDocsFromServer,getDocFromServer,runTransaction,writeBatch,setDoc,deleteDoc}=banco.sdk;
export const getDocs=getDocsFromServer,getDoc=getDocFromServer;
export const queryEqual=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export const collection=(...a)=>({...banco.sdk.collection(...a),type:'collection'});
export const doc=(...a)=>({...banco.sdk.doc(...a),type:'document'});
export const collectionGroup=(db,nome)=>({path:'@grupo:'+nome,type:'query'});
export async function updateDoc(r,d){return setDoc(r,{...banco.documentos.get(r.path),...d});}
export let emitir;
export function onSnapshot(q,fn){emitir=fn;queueMicrotask(()=>fn({docs:[],metadata:{}}));return()=>{};}`);
const cfgUrl = url(
  'export const db={};export const auth={currentUser:{uid:"ana"}};',
);
const apiUrl = url(
  fonte("operacoes-banco.js")
    .replaceAll(
      "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js",
      sdkUrl,
    )
    .replaceAll(
      "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js",
      url("export function onAuthStateChanged(){}"),
    )
    .replaceAll("./firebase-config.js", cfgUrl)
    .replaceAll("./leituras-cache.js", url(fonte("leituras-cache.js")))
    .replaceAll("./firebase-limites.js", url(fonte("firebase-limites.js"))),
);
try {
  const api = await import(apiUrl),
    { banco, emitir: ignorar } = await import(sdkUrl),
    cfg = await import(cfgUrl);
  const { criarPaginador } = await import(
    url(fonte("paginacao.js").replaceAll("./operacoes-banco.js", apiUrl))
  );
  const base = () =>
    api.query(api.collection(cfg.db, "escolar_produtos"), api.orderBy("nome"));
  const p = criarPaginador();
  await p.iniciar(base());
  await p.mover(1);
  await p.mover(1);
  assert.equal(banco.consultas.length, 3);
  await p.mover(-1);
  await p.mover(1);
  assert.equal(banco.consultas.length, 3);
  // Reabrir a listagem também reaproveita as consultas equivalentes.
  await p.iniciar(base());
  assert.equal(banco.consultas.length, 3);
  const versao = api.versaoLeituras(base());
  api.invalidarLeituras(["outra_colecao"]);
  assert.equal(api.versaoLeituras(base()), versao);
  await p.mover(1);
  assert.equal(banco.consultas.length, 3);
  await api.updateDoc(api.doc(cfg.db, "escolar_produtos", "produto-00000"), {
    valorCentavos: 999,
  });
  const renovada = await p.mover(-1);
  assert.equal(renovada.pagina, 1);
  assert.equal(renovada.itens[0].valorCentavos, 999);
  assert.equal(banco.consultas.length, 4);
  cfg.auth.currentUser.uid = "bia";
  await p.mover(1);
  assert.equal(banco.consultas.length, 5);
  const agora = Date.now;
  try {
    Date.now = () => agora() + 120001;
    await p.mover(1);
    assert.equal(banco.consultas.length, 6);
  } finally {
    Date.now = agora;
  }
  // Gravações em subcoleções invalidam consultas de grupo relacionadas.
  const grupo = api.query(
    api.collectionGroup(cfg.db, "registros"),
    api.limit(30),
  );
  await api.getDocs(grupo);
  await api.getDocs(grupo);
  const antes = banco.consultas.length;
  await api.setDoc(
    api.doc(cfg.db, "comissoes", "planilha", "registros", "linha"),
    { valor: 10 },
  );
  await api.getDocs(grupo);
  assert.equal(banco.consultas.length, antes + 1);
  const ordem = base();
  const v = api.versaoLeituras(ordem);
  const parar = api.onSnapshot(ordem, () => {});
  await Promise.resolve();
  assert.notEqual(api.versaoLeituras(ordem), v);
  parar();
  const fresh = banco.consultas.length;
  await api.getDocsFromServer(ordem);
  await api.getDocsFromServer(ordem);
  assert.equal(banco.consultas.length, fresh + 2);
  const rejeitada = api.query(
    api.collection(cfg.db, "escolar_produtos"),
    api.limit(2),
  );
  api.invalidarLeituras();
  banco.falhar();
  await assert.rejects(api.getDocs(rejeitada), /Falha/);
  await api.getDocs(rejeitada);
  const cache = criarCacheLeituras({ maximo: 2 });
  let chamadas = 0;
  const ler = (k) =>
    cache.ler(k, async () => {
      chamadas++;
      return k;
    });
  await ler("a");
  await ler("b");
  await ler("a");
  await ler("c");
  await ler("a");
  assert.equal(chamadas, 3);
  await ler("b");
  assert.equal(chamadas, 4);
  console.log(
    "OK CACHE GLOBAL: reabertura, próxima/anterior, expiração, invalidação por coleção, gravações, subcoleções/grupos, atualização em tempo real, troca de conta, falhas, LRU e consultas obrigatórias ao servidor preservadas.",
  );
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
