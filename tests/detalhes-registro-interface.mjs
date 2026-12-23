import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";

export async function verificarDetalhesRegistro({
  avaliar,
  comando,
  pausa,
  pasta,
}) {
  await avaliar(`(async()=>{
    const area=document.createElement('div');area.id='qaModalDetalhes';area.style.cssText='position:fixed;bottom:0;left:0;width:1px;height:1px;overflow:hidden';
    area.innerHTML='<table><thead><tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th>Observação</th><th>Ações</th></tr></thead><tbody><tr><td><div><span>C</span><strong>Carlos Veras</strong></div></td><td>cliente@example.test</td><td><span class="role-badge">Administrador</span> <span class="role-badge">Vendedor</span></td><td></td><td><button>Editar</button></td></tr></tbody></table>';
    area.querySelectorAll('td')[3].textContent='Texto longo completo, com acentos e informações do registro. '.repeat(80);
    document.body.append(area);const m=await import('/js/registros-detalhes.js');m.prepararDetalhesRegistro(area.querySelector('table'),area.querySelector('tbody'));
  })()`);
  for (const largura of [1366, 390, 320]) {
    await comando("Emulation.setDeviceMetricsOverride", {
      width: largura,
      height: 900,
      deviceScaleFactor: 1,
      mobile: largura < 600,
    });
    await avaliar(
      `document.querySelector('#qaModalDetalhes [data-pf-abrir]').focus();document.querySelector('#qaModalDetalhes [data-pf-abrir]').click();`,
    );
    await pausa(150);
    const r = await avaliar(
      `(()=>{const d=document.querySelector('.pf-detalhes-registro'),r=d.getBoundingClientRect(),footer=d.querySelector('footer').getBoundingClientRect();return {centroX:r.left+r.width/2,centroY:r.top+r.height/2,aberto:d.open,nome:d.querySelector('dd').textContent,perfil:d.querySelectorAll('dd')[2].textContent,campos:d.querySelectorAll('dd').length,completo:d.querySelectorAll('dd')[3].textContent.length,largura:d.clientWidth,conteudo:d.scrollWidth,esquerda:r.left,direita:r.right,rodape:footer.bottom,janela:document.documentElement.clientWidth,altura:innerHeight,titulo:d.getAttribute('aria-labelledby')===d.querySelector('h2').id};})()`,
    );
    assert.ok(
      Math.abs(r.centroX - r.janela / 2) <= 1 &&
        Math.abs(r.centroY - r.altura / 2) <= 1,
      JSON.stringify(r),
    );
    if (largura > 640) assert.ok(r.largura <= 640, JSON.stringify(r));
    assert.equal(r.nome, "Carlos Veras");
    assert.equal(r.perfil, "Administrador · Vendedor");
    assert.equal(r.campos, 4);
    assert.ok(
      r.aberto &&
        r.titulo &&
        r.completo > 4000 &&
        r.conteudo <= r.largura + 1 &&
        r.esquerda >= 0 &&
        r.direita <= r.janela + 1 &&
        r.rodape <= r.altura,
      JSON.stringify(r),
    );
    await avaliar(
      `document.querySelector('.pf-detalhes-conteudo').scrollTop=99999;`,
    );
    fs.writeFileSync(
      path.join(pasta, "detalhes-" + largura + ".png"),
      Buffer.from(
        (await comando("Page.captureScreenshot", { format: "png" })).data,
        "base64",
      ),
    );
    if (largura === 1366) {
      await comando("Input.dispatchKeyEvent", {
        type: "keyDown",
        key: "Escape",
        code: "Escape",
        windowsVirtualKeyCode: 27,
      });
      await comando("Input.dispatchKeyEvent", {
        type: "keyUp",
        key: "Escape",
        code: "Escape",
        windowsVirtualKeyCode: 27,
      });
    } else
      await avaliar(`document.querySelector('.pf-detalhes-fechar').click();`);
    await pausa(50);
    assert.equal(
      await avaliar(`!!document.querySelector('.pf-detalhes-registro')`),
      false,
    );
    assert.equal(
      await avaliar(
        `document.activeElement===document.querySelector('#qaModalDetalhes [data-pf-abrir]')`,
      ),
      true,
    );
  }
  await avaliar(`document.getElementById('qaModalDetalhes').remove();`);
  console.log(
    "OK MODAL/DETALHES: desktop, celular, nomes sem avatar duplicado, perfis separados, texto integral, fechamento e retorno de foco.",
  );
}
