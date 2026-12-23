import * as firestore from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { criarAcessoEscolar } from "./escolar-dados.js";
import { iniciarEscolar } from "./escolar-ui.js";

export function iniciarEscolarFirebase(db, sessao, opcoes = {}) {
  iniciarEscolar(
    Boolean(opcoes.isAdmin),
    criarAcessoEscolar(firestore, db, sessao, opcoes),
  );
}
