import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import {
  getAuth,
  signInAnonymously,
  onAuthStateChanged,
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { firebaseConfig } from "./firebase-config.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { iniciarEscolarFirebase } from "./escolar-firebase.js";

const app = initializeApp(firebaseConfig, "listas-escolares");
const auth = getAuth(app);
const inicializado = new Promise((resolve) => {
  const parar = onAuthStateChanged(auth, () => {
    parar();
    resolve();
  });
});
let login;
async function visitante() {
  await inicializado;
  if (auth.currentUser) return auth.currentUser;
  login ??= signInAnonymously(auth).finally(() => {
    login = null;
  });
  try {
    return (await login).user;
  } catch (e) {
    if (
      e.code === "auth/operation-not-allowed" ||
      e.code === "auth/admin-restricted-operation"
    ) {
      throw new Error(
        "O acesso de clientes ainda não foi ativado. Entre em contato com a papelaria.",
      );
    }
    throw new Error(
      "Não foi possível iniciar sua sessão. Verifique a conexão e tente novamente.",
    );
  }
}
iniciarEscolarFirebase(getFirestore(app), visitante);
