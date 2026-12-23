import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
const fonte = fs.readFileSync(
  new URL("../js/caixa.js", import.meta.url),
  "utf8",
);
const atalho = fonte.slice(
  fonte.indexOf("function confirmarVendaPorEnter("),
  fonte.indexOf("\nfunction onTerminalKeydown("),
);
const finalizar = fonte.slice(
  fonte.indexOf("async function iniciarFinalizacaoVenda("),
  fonte.indexOf("\nasync function finalizarVenda("),
);
const campos = new Map();
const campo = (id) => {
  if (!campos.has(id))
    campos.set(id, {
      style: { display: "flex" },
      value: "",
      disabled: false,
      textContent: "",
      dataset: {},
      eventos: {},
      classList: { add() {}, remove() {} },
      addEventListener(n, f) {
        this.eventos[n] = f;
      },
      closest() {
        return null;
      },
      click() {
        if (!this.disabled) this.pendente = this.onclick?.();
      },
    });
  return campos.get(id);
};
const vendedores = ["v1", "v2"].map((id) =>
  Object.assign(campo(id), { dataset: { uid: id } }),
);
let gravacoes = 0,
  resolver,
  rejeitar;
const ctx = {
  document: { getElementById: campo, querySelectorAll: () => vendedores },
  window: {
    abrirModal() {
      campo("btnConfirmarVendedor").disabled = true;
    },
    fecharModal() {},
    mostrarToast() {},
  },
  modalAberto: () => campo("modalBackdrop").style.display === "flex",
  atualizarStatusCaixa: async () => true,
  listarVendedoresPdv: async () => ({
    sucesso: true,
    usuarios: vendedores.map((v) => ({
      id: v.dataset.uid,
      nome: v.dataset.uid,
    })),
  }),
  listarComissoes: async () => ({ sucesso: true, comissoes: [] }),
  finalizarVenda: () => {
    gravacoes++;
    return new Promise((a, b) => {
      resolver = a;
      rejeitar = b;
    });
  },
  escHtml: String,
  temCargo: () => true,
  ehCotaFirebase: () => false,
  _itens: [{}],
  _preparandoFinalizacao: false,
  _sessaoCaixa: { id: "sessao" },
  _sessaoFinalizacaoId: null,
  _vendedorSelecionadoId: null,
  _comissaoSelecionadaId: null,
  console: { error() {} },
};
vm.createContext(ctx);
vm.runInContext(atalho + "\n" + finalizar, ctx);
await ctx.iniciarFinalizacaoVenda();
const confirmar = campo("btnConfirmarVendedor");
function enter(extra = {}) {
  const e = {
    key: "Enter",
    target: campo("mCaixaNomeCliente"),
    preventDefault() {
      this.prevenido = true;
    },
    ...extra,
  };
  ctx.confirmarVendaPorEnter(e);
  return e;
}
enter();
assert.equal(gravacoes, 0, "Sem vendedor não deve confirmar");
vendedores[0].eventos.click();
assert.equal(confirmar.disabled, false);
for (const seletor of [
  "select",
  "textarea",
  "#btnCancelarVendedor",
  '[contenteditable="true"]',
]) {
  const e = enter({
    target: { closest: (s) => (s.includes(seletor) ? {} : null) },
  });
  assert.ok(!e.prevenido);
}
enter({ isComposing: true });
enter({ ctrlKey: true });
enter({ repeat: true });
assert.equal(gravacoes, 0);
assert.ok(enter().prevenido);
assert.equal(gravacoes, 1);
assert.equal(confirmar.disabled, true);
enter();
enter({ repeat: true });
vendedores[1].eventos.click();
await confirmar.onclick();
assert.equal(ctx._vendedorSelecionadoId, "v1");
assert.equal(gravacoes, 1, "Não pode duplicar durante a gravação");
rejeitar(Error("Falha de rede simulada"));
await confirmar.pendente;
assert.equal(
  confirmar.disabled,
  false,
  "Deve permitir repetir depois de falha",
);
vendedores[1].eventos.click();
enter({
  target: {
    closest: (s) =>
      s.includes(".caixa-vendedor-opcao") ? vendedores[1] : null,
  },
});
assert.equal(gravacoes, 2);
resolver();
await confirmar.pendente;
campo("modalBackdrop").style.display = "none";
enter();
assert.equal(gravacoes, 2);
assert.match(
  fonte,
  /document\.addEventListener\("keydown", confirmarVendaPorEnter\)/,
);
console.log(
  "OK ENTER/CAIXA: confirmação pelo mesmo botão, vendedor obrigatório, preservação de campos e teclado, prevenção de repetição/dupla gravação e retomada após erro.",
);
