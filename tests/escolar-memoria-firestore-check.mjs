import assert from "node:assert/strict";
import { test } from "node:test";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { readFile } from "node:fs/promises";
import { criarAcessoEscolar } from "../js/escolar-dados.js";

const habilitado =
  process.env.FIRESTORE_EMULATOR_HOST && process.env.ESCOLAR_TEST_NODE_MODULES;
test(
  "check Memorizar persiste no Firestore e outra conta reutiliza em uma nova lista",
  { skip: !habilitado },
  async () => {
    const [host, porta] = process.env.FIRESTORE_EMULATOR_HOST.split(":");
    assert.ok(
      ["127.0.0.1", "localhost"].includes(host),
      "Use somente um emulador local.",
    );
    const require = createRequire(
      pathToFileURL(
        join(process.env.ESCOLAR_TEST_NODE_MODULES, "..", "package.json"),
      ),
    );
    const {
      initializeTestEnvironment,
      assertFails,
    } = require("@firebase/rules-unit-testing");
    const sdk = require("firebase/firestore");
    const ambiente = await initializeTestEnvironment({
      projectId: "demo-escolar-memoria",
      firestore: {
        host,
        port: Number(porta),
        rules: await readFile(
          new URL("../firebase/firestore.rules", import.meta.url),
          "utf8",
        ),
      },
    });
    try {
      await ambiente.clearFirestore();
      await ambiente.withSecurityRulesDisabled(async (ctx) => {
        await sdk.setDoc(sdk.doc(ctx.firestore(), "usuarios/equipe"), {
          roles: ["admin"],
        });
      });
      const token = { firebase: { sign_in_provider: "password" } };
      const db = ambiente.authenticatedContext("equipe", token).firestore();
      const equipe = criarAcessoEscolar(sdk, db, () => ({ uid: "equipe" }), {
        isAdmin: true,
      });
      const produto = await equipe("produto_memorizar", {
        produto: {
          nome: "Régua flexível 30 cm",
          unidade: "UN",
          valorUnitario: "4,50",
        },
      });
      const memoria = await equipe("associar", {
        texto: "Material pedido pela professora",
        textos: ["Régua para a atividade"],
        produtoId: produto.id,
      });
      assert.deepEqual(memoria, {
        salvoNoBanco: true,
        produtoId: produto.id,
        associacoes: 2,
      });
      // Leitura direta do servidor, usando um contexto Firebase independente.
      const outroAdmin = ambiente
        .authenticatedContext("equipe", token)
        .firestore();
      const salvas = await sdk.getDocsFromServer(
        sdk.query(
          sdk.collection(outroAdmin, "escolar_associacoes"),
          sdk.limit(10),
        ),
      );
      assert.equal(salvas.size, 2);
      assert.ok(
        salvas.docs.every(
          (d) =>
            d.data().produtoId === produto.id &&
            d.data().confirmadoPor === "equipe",
        ),
      );
      const clienteDB = ambiente
        .authenticatedContext("cliente", token)
        .firestore();
      const outraLista = criarAcessoEscolar(sdk, clienteDB, () => ({
        uid: "cliente",
      }));
      const resultado = await outraLista("identificar", {
        itens: [
          {
            texto: "Professora pela material pedido",
            quantidade: 2000,
            unidade: "UN",
          },
        ],
      });
      assert.equal(resultado.itens[0].produtoId, produto.id);
      assert.equal(resultado.itens[0].status, "identificado");
      assert.equal(resultado.itens[0].valorCentavos, 450);
      // Mesmo uma interface adulterada não pode contornar a permissão do banco.
      const semPermissao = criarAcessoEscolar(
        sdk,
        clienteDB,
        () => ({ uid: "cliente" }),
        { isAdmin: true },
      );
      await assert.rejects(
        semPermissao("associar", {
          texto: "Associação não autorizada",
          produtoId: produto.id,
        }),
        /Acesso recusado/,
      );
      const anonimo = ambiente.unauthenticatedContext().firestore();
      await assertFails(
        sdk.getDocFromServer(
          sdk.doc(anonimo, "escolar_associacoes", salvas.docs[0].id),
        ),
      );
      const depois = await sdk.getDocsFromServer(
        sdk.query(
          sdk.collection(outroAdmin, "escolar_associacoes"),
          sdk.limit(10),
        ),
      );
      assert.equal(depois.size, 2);
    } finally {
      await ambiente.cleanup();
    }
  },
);
