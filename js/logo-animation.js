const INTERVALO_LOGO_MS = 2 * 60 * 1000;
const seletorLogos = ".sidebar-logo-icon img, .mobile-hero-logo-icon img";
const movimentoReduzido = window.matchMedia("(prefers-reduced-motion: reduce)");

function animarLogo() {
  if (document.hidden || movimentoReduzido.matches) return;
  document.querySelectorAll(seletorLogos).forEach((logo) => {
    logo.classList.remove("pf-logo-pulo");
    // Reinicia a animação para cada ciclo de dois minutos.
    void logo.offsetWidth;
    logo.classList.add("pf-logo-pulo");
    logo.addEventListener(
      "animationend",
      () => logo.classList.remove("pf-logo-pulo"),
      { once: true },
    );
  });
}

window.setInterval(animarLogo, INTERVALO_LOGO_MS);
