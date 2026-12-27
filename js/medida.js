// Medida congelada. Dentro do Instagram a barra do navegador muda a altura no meio do arrasto;
// por isso a altura é lida uma vez, no <head> (window.__medida), e só a LARGURA a refaz.
// Nenhum outro arquivo lê innerHeight. Campos, em px:
//   L largura · A altura de referência · palco altura pintada (cobre a barra recolhida)
//   pe menor altura visível já vista · st sd sb se áreas seguras
export const medida = window.__medida;

export function vigiar({ aoMudar, aoPe, dedoNaTela }) {
  let tarde = 0, parada = 0;
  const refazer = () => { medida.medir(); aoMudar(medida); };

  const assentou = () => {
    // com o dedo na tela, nada se ajusta
    if (dedoNaTela()) { parada = setTimeout(assentou, 250); return; }
    const vista = innerHeight;
    // janela dividida ou janela de computador: aí a altura mudou de verdade
    if (!medida.toque ? vista !== medida.A : vista < medida.A * .6) return refazer();
    if (vista < medida.pe - 1) { medida.pe = vista; aoPe(medida); }
  };

  const olhar = () => {
    clearTimeout(parada);
    if (innerWidth !== medida.L) {
      refazer();
      clearTimeout(tarde);
      // ao girar, o iOS entrega a largura antes da altura
      tarde = setTimeout(() => { if (Math.abs(innerHeight - medida.A) > 4 && !dedoNaTela()) refazer(); }, 350);
      return;
    }
    parada = setTimeout(assentou, medida.toque ? 400 : 120);
  };
  addEventListener('resize', olhar);
  addEventListener('orientationchange', olhar);
  addEventListener('pageshow', olhar);
  if (innerWidth !== medida.L) refazer();
}
