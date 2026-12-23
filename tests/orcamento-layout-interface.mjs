import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
export async function verificarLayoutOrcamentos({
  avaliar,
  comando,
  pausa,
  pasta,
}) {
  await avaliar(
    `document.querySelector('#tabelaClientesCadastro')?.closest('body > div')?.remove();document.querySelector('#qaDetalhes')?.closest('body > div')?.remove();document.querySelectorAll('body > [data-paginacao-local-controles]').forEach(el=>el.remove());`,
  );
  for (const [pagina, modelo, loja] of [
    ["cotacoes", "original", "Futura"],
    ["cotacoes-fw3", "fw3", "FM3"],
    ["cotacoes-avenida", "avenida", "HTL"],
  ]) {
    await comando("Emulation.setDeviceMetricsOverride", {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await avaliar(
      `window.fecharModal();window.navegar(${JSON.stringify(pagina)},${JSON.stringify(modelo)});`,
    );
    await pausa(600);
    const r = await avaliar(`(()=>{
      const tabela=document.getElementById('tabelaCotacoes');
      const celulas=[...tabela.querySelector('tbody tr').cells];
      const botoes=[...celulas.at(-1).querySelectorAll('button')].filter(el=>el.getBoundingClientRect().width);
      const caixas=botoes.map(el=>el.getBoundingClientRect());
      const icones=botoes.filter(el=>['enviar-cliente','lembrete'].includes(el.dataset.action));
      return {
        cliente:celulas[0].textContent.trim(),
        cabecalho:getComputedStyle(tabela.tHead).display,
        botoes:botoes.length,
        mesmaLinha:caixas.every(c=>Math.abs(c.top-caixas[0].top)<1),
        semSobreposicao:caixas.every((c,i)=>!i||c.left>=caixas[i-1].right),
        cabem:caixas.every(c=>c.left>=celulas.at(-1).getBoundingClientRect().left&&c.right<=celulas.at(-1).getBoundingClientRect().right),
        icones:icones.map(el=>[el.dataset.action,!!el.querySelector('svg')&&!el.textContent.trim()&&!!el.getAttribute('aria-label')]),
        status:celulas[3].querySelector('.badge').getBoundingClientRect().right<=celulas[4].getBoundingClientRect().left
      };
    })()`);
    assert.ok(
      r.cliente.startsWith(loja) &&
        r.cabecalho !== "none" &&
        r.botoes === 7 &&
        r.mesmaLinha &&
        r.semSobreposicao &&
        r.cabem &&
        r.status,
      JSON.stringify(r),
    );
    assert.deepEqual(r.icones, [
      ["enviar-cliente", true],
      ["lembrete", true],
    ]);
    await avaliar(
      `document.querySelector('#tbodyCotacoes [data-action="lembrete"]').click()`,
    );
    await pausa(350);
    assert.equal(
      await avaliar(
        `!!document.querySelector('#modal .lembrete-layout textarea')`,
      ),
      true,
    );
    await avaliar(
      `window.fecharModal();document.querySelector('#tbodyCotacoes [data-action="enviar-cliente"]').click()`,
    );
    await pausa(350);
    const mensagem = await avaliar(
      `document.querySelector('#envioCotacaoTexto')?.value`,
    );
    assert.ok(mensagem.includes(r.cliente));
    assert.ok(
      mensagem.includes(`Me chamo Carlos Eduardo, da Papelaria ${loja}.`),
    );
    assert.ok(
      mensagem
        .replaceAll("\u00a0", " ")
        .includes("O valor total do orçamento é de R$ 10,00."),
    );
    assert.ok(
      mensagem.includes(
        "Se tiver outro orçamento, pode me mandar. Podemos cobrir a oferta!",
      ),
    );
    if (modelo === "original") {
      const mensagemWhatsApp = await avaliar(`(()=>{
        let texto='';
        const abrir=window.open;
        try {
          window.open=url=>{texto=new URL(url).searchParams.get('text');};
          document.getElementById('envioCotacaoTelefone').value='61999990000';
          document.getElementById('envioCotacaoWhatsTexto').click();
        } finally {
          window.open=abrir;
        }
        return texto;
      })()`);
      assert.equal(mensagemWhatsApp, mensagem);
      assert.doesNotMatch(
        mensagemWhatsApp,
        /instagram\.com|@futurapapelaria|@eduardo_xis/i,
      );
    }
    await avaliar(`window.fecharModal()`);
    await avaliar(
      `(()=>{const linha=document.querySelector('#tabelaCotacoes tbody tr');window.__envioAcionado=0;linha.querySelector('[data-action="enviar-cliente"]').addEventListener('click',e=>{e.stopImmediatePropagation();window.__envioAcionado++;},{once:true});linha.querySelector('[data-pf-abrir]').click();})()`,
    );
    assert.equal(
      await avaliar(
        `!![...document.querySelectorAll('.pf-detalhes-rodape button')].find(b=>b.textContent==='Enviar ao cliente')`,
      ),
      true,
    );
    await avaliar(
      `[...document.querySelectorAll('.pf-detalhes-rodape button')].find(b=>b.textContent==='Enviar ao cliente').click();`,
    );
    await pausa(100);
    assert.equal(await avaliar("window.__envioAcionado"), 1);
    fs.writeFileSync(
      path.join(pasta, "orcamento-linha-" + modelo + ".png"),
      Buffer.from(
        (await comando("Page.captureScreenshot", { format: "png" })).data,
        "base64",
      ),
    );
  }
  for (const largura of [1024, 390, 320]) {
    await comando("Emulation.setDeviceMetricsOverride", {
      width: largura,
      height: 900,
      deviceScaleFactor: 1,
      mobile: largura < 600,
    });
    await pausa(100);
    const iconesCabem = await avaliar(`(()=>{
      const celula=document.querySelector('#tbodyCotacoes tr td:last-child');
      const limite=celula.getBoundingClientRect();
      return ['enviar-cliente','lembrete'].every(acao=>{
        const ret=celula.querySelector('[data-action="'+acao+'"]').getBoundingClientRect();
        return ret.width>0&&ret.left>=limite.left-1&&ret.right<=limite.right+1&&ret.right<=innerWidth+1;
      });
    })()`);
    assert.ok(
      iconesCabem,
      `Os ícones devem caber na coluna Ações em ${largura}px`,
    );
  }
  await comando("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await avaliar(`(()=>{
    document.querySelectorAll('.page--active').forEach(p=>{p.classList.remove('page--active');p.hidden=true;});
    const root=document.getElementById('page-orcamentos-escolares');root.hidden=false;root.classList.add('page--active');
    root.innerHTML='<div class="card"><div class="table-wrap"><table class="data-table es-orcamentos-tabela" data-pf-abrir-existente id="tabelaListasEscolares"><thead><tr><th>Cliente</th><th>Colégio</th><th>Turma</th><th>Data</th><th>Valor total</th><th>Status</th><th>Ações</th></tr></thead><tbody><tr><td><strong>#24 · Cleidi Duarte</strong></td><td>Colégio</td><td>Turma</td><td>14/12/2026</td><td>R$ 159,96</td><td><span class="badge badge--expirada">Aguardando revisão</span></td><td class="td-actions-col"><div class="td-actions-wrap td-actions-wrap--cotacoes"><button class="btn-action btn-action--view"><svg viewBox="0 0 20 20"><path d="M2 4h16v12H2z"/></svg>Abrir</button><button class="btn-action btn-action--send" data-es="enviar-salvo"><svg viewBox="0 0 20 20"><path d="M2 4h16v12H2z"/></svg>Enviar</button><button class="btn-action btn-action--pdf"><svg viewBox="0 0 20 20"><path d="M2 4h16v12H2z"/></svg>PDF</button><button class="btn-action btn-action--edit" data-es="editar-salvo"><svg viewBox="0 0 20 20"><path d="M2 4h16v12H2z"/></svg>Editar</button><button class="btn-action btn-action--delete"><svg viewBox="0 0 20 20"><path d="M2 4h16v12H2z"/></svg>Excluir</button></div></td></tr></tbody></table></div></div>';
  })()`);
  await pausa(200);
  const escolar = await avaliar(
    `(()=>{const t=document.getElementById('tabelaListasEscolares'),td=t.querySelectorAll('tbody td'),b=[...td[6].querySelectorAll('button')].map(el=>el.getBoundingClientRect()),status=td[5].getBoundingClientRect();return {botoes:b.length,naMesmaLinha:b.every(r=>Math.abs(r.top-b[0].top)<1),separados:b[0].left>=status.right,semSobreposicao:b.every((r,i)=>!i||r.left>=b[i-1].right),dentro:b.at(-1).right<=td[6].getBoundingClientRect().right};})()`,
  );
  assert.ok(
    escolar.botoes === 5 &&
      escolar.naMesmaLinha &&
      escolar.separados &&
      escolar.semSobreposicao &&
      escolar.dentro,
    JSON.stringify(escolar),
  );
  fs.writeFileSync(
    path.join(pasta, "listas-escolares-acoes.png"),
    Buffer.from(
      (await comando("Page.captureScreenshot", { format: "png" })).data,
      "base64",
    ),
  );
  for (const width of [1280, 390, 320]) {
    await comando("Emulation.setDeviceMetricsOverride", {
      width,
      height: 900,
      deviceScaleFactor: 1,
      mobile: width < 600,
    });
    await pausa(100);
    const r = await avaliar(
      `(()=>{const t=document.getElementById('tabelaListasEscolares'),grupo=t.querySelector('.td-actions-wrap'),b=[...grupo.querySelectorAll('button')].map(el=>el.getBoundingClientRect());return {mesmaLinha:b.every(r=>Math.abs(r.top-b[0].top)<1),semSobreposicao:b.every((r,i)=>!i||r.left>=b[i-1].right),paginaSemOverflow:document.documentElement.scrollWidth<=innerWidth+1,grupoDentro:grupo.getBoundingClientRect().right<=innerWidth+1};})()`,
    );
    assert.ok(
      r.mesmaLinha && r.semSobreposicao && r.paginaSemOverflow && r.grupoDentro,
      JSON.stringify({ width, ...r }),
    );
  }
  console.log(
    "OK LAYOUT/ORÇAMENTOS: ícones de envio e lembrete visíveis e funcionais, ações alinhadas e status separado nos três modelos.",
  );
}
