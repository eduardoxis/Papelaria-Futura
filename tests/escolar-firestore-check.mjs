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
  "sessões diretas protegem preços, acesso e histórico no Firestore",
  { skip: !habilitado },
  async () => {
    const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(":");
    assert.ok(
      ["127.0.0.1", "localhost"].includes(host),
      "Use um emulador local.",
    );
    const require = createRequire(
      pathToFileURL(
        join(process.env.ESCOLAR_TEST_NODE_MODULES, "..", "package.json"),
      ),
    );
    const {
      initializeTestEnvironment,
      assertFails,
      assertSucceeds,
    } = require("@firebase/rules-unit-testing");
    const firestore = require("firebase/firestore");
    const ambiente = await initializeTestEnvironment({
      projectId: "demo-papelaria-escolar",
      firestore: {
        host,
        port: Number(port),
        rules: await readFile(
          new URL("../firebase/firestore.rules", import.meta.url),
          "utf8",
        ),
      },
    });
    try {
      await ambiente.clearFirestore();
      await ambiente.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore();
        await firestore.setDoc(firestore.doc(db, "usuarios/equipe"), {
          roles: ["admin"],
        });
        await firestore.setDoc(firestore.doc(db, "cotacoes/interna"), {
          criadoPor: "equipe",
        });
      });
      const equipeDB = ambiente
        .authenticatedContext("equipe", {
          firebase: { sign_in_provider: "password" },
        })
        .firestore();
      const clienteDB = ambiente
        .authenticatedContext("cliente", {
          firebase: { sign_in_provider: "anonymous" },
        })
        .firestore();
      const terceiroDB = ambiente
        .authenticatedContext("terceiro", {
          firebase: { sign_in_provider: "anonymous" },
        })
        .firestore();
      const equipe = criarAcessoEscolar(
        firestore,
        equipeDB,
        () => ({ uid: "equipe" }),
        { isAdmin: true, nome: "Equipe" },
      );
      const cliente = criarAcessoEscolar(firestore, clienteDB, () => ({
        uid: "cliente",
      }));
      const terceiro = criarAcessoEscolar(firestore, terceiroDB, () => ({
        uid: "terceiro",
      }));
      const produto = {
        nome: "Papel A4 500 folhas",
        unidade: "RESMA",
        valorUnitario: "29,90",
      };
      await assertFails(
        firestore.getDoc(firestore.doc(clienteDB, "cotacoes/interna")),
      );
      await assertSucceeds(
        firestore.getDoc(firestore.doc(equipeDB, "cotacoes/interna")),
      );
      await equipe("produto_salvar", { produto });
      await assert.rejects(equipe("produto_salvar", { produto }), /Já existe/);
      const [p] = await cliente("catalogo");
      const pRef = firestore.doc(clienteDB, "escolar_produtos", p.id);
      await assertFails(firestore.updateDoc(pRef, { valorCentavos: 1 }));
      const inicio = await cliente("inicio");
      const id = inicio.id;
      const qRef = firestore.doc(clienteDB, "escolar_orcamentos", id);
      const rPreco = firestore.doc(qRef, "escolar_precos", "1_" + p.id);
      await assertFails(
        firestore.setDoc(rPreco, {
          tabela: 1,
          produtoId: p.id,
          nome: p.nome,
          unidade: p.unidade,
          valorCentavos: 1,
        }),
      );
      const resultado = await cliente("identificar", {
        itens: [
          {
            texto: "papel A4",
            original: "500 folhas de papel A4",
            quantidade: 500000,
            unidade: "FOLHA",
          },
        ],
      });
      const pdf = Buffer.from("%PDF-1.7\n" + "a".repeat(500000)).toString(
        "base64",
      );
      let o = await cliente("salvar", {
        ...inicio,
        itens: resultado.itens.map((i) => ({ ...i, valorCentavos: 1 })),
        arquivos: [{ nome: "lista.pdf", tipo: "application/pdf", base64: pdf }],
      });
      assert.equal(o.resumo.totalCentavos, 2990);
      o = await cliente("salvar", {
        id: o.id,
        versao: o.versao,
        itens: o.itens,
        cadastro: {
          cliente: "Cliente",
          validade: "2027-02-10",
          observacao: "Retirar na loja.",
          telefone: "(61) 99918-4452",
        },
      });
      assert.equal(
        (await cliente("orcamento", { id: o.id })).validade,
        "2027-02-10",
      );
      assert.equal(
        (await cliente("orcamento", { id: o.id })).observacao,
        "Retirar na loja.",
      );
      assert.equal(
        (await cliente("orcamento", { id: o.id })).telefone,
        "(61) 99918-4452",
      );
      await assertFails(
        firestore.updateDoc(qRef, {
          telefone: 61999184452,
          versao: o.versao + 1,
        }),
      );
      await assertFails(
        firestore.updateDoc(qRef, {
          telefone: "1".repeat(31),
          versao: o.versao + 1,
        }),
      );
      await assertFails(
        firestore.updateDoc(qRef, {
          observacao: "x".repeat(4001),
          versao: o.versao + 1,
        }),
      );
      await assertFails(
        firestore.updateDoc(qRef, {
          validade: "data inválida",
          versao: o.versao + 1,
        }),
      );
      assert.equal(o.arquivos[0].partes, 3);
      await assertFails(firestore.updateDoc(rPreco, { valorCentavos: 1 }));
      await assertFails(
        firestore.updateDoc(qRef, {
          versao: o.versao + 1,
          tabela: 2,
          fase: "Em revisão",
        }),
      );
      await assertFails(
        firestore.updateDoc(qRef, { versao: o.versao + 1, fase: "Finalizado" }),
      );
      await assert.rejects(terceiro("orcamento", { id }), /Acesso recusado/);
      await assertFails(
        firestore.getDoc(
          firestore.doc(
            terceiroDB,
            "escolar_orcamentos",
            id,
            "escolar_precos",
            "1_" + p.id,
          ),
        ),
      );
      assert.equal((await cliente("orcamentos")).registros[0].id, id);
      assert.equal((await terceiro("orcamentos")).registros.length, 0);
      assert.equal(
        (await equipe("arquivo", { id, arquivo: o.arquivos[0].id })).base64,
        pdf,
      );
      await equipe("produto_importar", {
        produtos: [{ ...produto, valorUnitario: 31 }],
        duplicados: "atualizar",
      });
      assert.equal(
        (await cliente("orcamento", { id })).resumo.totalCentavos,
        2990,
      );
      o = await equipe("reprecificar", { id, versao: o.versao });
      assert.equal(o.telefone, "(61) 99918-4452");
      assert.equal(o.resumo.totalCentavos, 3100);
      o = await equipe("status", {
        id,
        versao: o.versao,
        status: "Finalizado",
      });
      assert.equal(o.status, "Finalizado");
      await cliente("excluir", { id, versao: o.versao });
      await ambiente.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore();
        for (const sub of ["escolar_precos", "escolar_originais"]) {
          assert.equal(
            (
              await firestore.getDocs(
                firestore.collection(db, "escolar_orcamentos", id, sub),
              )
            ).size,
            0,
          );
        }
      });
    } finally {
      await ambiente.cleanup();
    }
  },
);
