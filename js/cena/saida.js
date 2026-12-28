// A ida para o WhatsApp e a volta. Tudo é função pura do tempo.
// Ida: o botão se recolhe numa gota verde, ela salta e entra no miolo da flor, que se abre em vidro verde à volta do símbolo.
// Volta: não é a ida ao contrário. A flor respira, solta a gota, o verde escorre com ela, e onde ela cai o botão se abre.
// Cada movimento é uma mola ou uma curva que começa e termina sem tranco; um sempre começa antes de o outro acabar.

const lim = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const jan = (t, a, b) => lim((t - a) / (b - a));
const mix = (a, b, k) => a + (b - a) * k;
const calmo = (t, a, b) => { const x = jan(t, a, b); return x * x * x * (x * (6 * x - 15) + 10); };
// resposta de uma mola solta em d = 0, parada: w é a pressa, z o quanto ela segura (abaixo de 1 passa do ponto e volta)
const mola = (d, w, z) => { if (d <= 0) return 0; const q = w * Math.sqrt(1 - z * z); return 1 - Math.exp(-z * w * d) * (Math.cos(q * d) + z * w / q * Math.sin(q * d)); };
const firme = (d, w) => (d <= 0 ? 0 : 1 - (1 + w * d) * Math.exp(-w * d));      // mola que chega sem passar
const recua = (x, c) => x * x * ((c + 1) * x - c);                               // toma impulso para trás e acelera

export const BATE = 0.46;            // a gota entra na flor
export const SOLTA = 0.40, CAI = 0.86, VOLTA = 1.95;      // na volta: ela se solta, chega ao lugar do botão, tudo em repouso
const GIRO = 7;                      // graus por segundo que a flor segue girando enquanto espera

/* A flor. fecha: graus que as pétalas levantam; sep: o quanto se afastam do miolo; rolo: giro no plano; vai: 0 no lugar do contato,
   1 no meio da tela; esc: tamanho; pulo: deslocamento para cima, em raios; verde: raio da luz verde, de 0 a 1; cor: força dela */
export function ida(s) {
  const d = Math.max(0, s - BATE);
  return {
    fecha: 44 * calmo(s, -0.04, BATE + 0.02) * (1 - mola(d, 8.5, 0.42)), sep: 0.14 * mola(d, 7.5, 0.5),
    rolo: -9 * calmo(s, 0, 0.42) + 144 * firme(s - 0.26, 4.2) + GIRO * (d - (1 - Math.exp(-2 * d)) / 2),
    vai: firme(s - BATE + 0.06, 5), esc: 1 - 0.10 * calmo(s, 0, BATE) * (1 - mola(d, 8, 0.38)),
    pulo: 0.17 * Math.exp(-4.6 * d) * Math.sin(7 * d),
    verde: 1 - Math.pow(1 - jan(d, 0, 0.95), 2.6), cor: jan(d, 0, 0.05), texto: 1 - jan(s, 0.04, 0.3), mexe: s < 1.8 ? 1 : 0,
  };
}
// de: o estado da flor quando a volta começou
export function volta(r, de) {
  const respira = calmo(r, 0, 0.52) * (1 - calmo(r, 0.44, 1.5)), q = Math.max(0, r - SOLTA - 0.1);
  const g = Math.min(r, 0.8), resta = Math.ceil((de.rolo + 70) / 45) * 45 - de.rolo - GIRO * 0.4;       // segue no mesmo sentido até uma pétala a prumo
  return {
    fecha: de.fecha * (1 - calmo(r, 0, 0.4)) + 38 * respira, sep: de.sep * (1 - calmo(r, 0, 0.7)),
    rolo: de.rolo + GIRO * (g - g * g / 1.6) + resta * calmo(r, 0, 1.8),
    vai: de.vai * (1 - calmo(r, 0.06, 1.2)), esc: 1 + (de.esc - 1) * (1 - calmo(r, 0, 0.5)) - 0.06 * respira,
    pulo: de.pulo * (1 - calmo(r, 0, 0.4)) + 0.10 * Math.exp(-3.6 * q) * Math.sin(5.5 * q) * (1 - calmo(r, 1.2, VOLTA)),
    verde: 1 - calmo(r, -0.1, CAI + 0.02), cor: 1 - jan(r, CAI - 0.04, CAI + 0.06), texto: calmo(r, 0.8, 1.4), mexe: 1,
  };
}

/* A gota com o símbolo. sobe: 0 no lugar do botão, 1 no miolo da flor; tam: 0 do tamanho do disco do botão, 1 da altura dele,
   2 do miolo da flor; lado: 0 onde o disco mora no botão, 1 no meio dele; sx e sy: a deformação da água */
const agua = (e) => ({ sx: 1 / Math.sqrt(1 + e), sy: 1 + e });
export function gotaIda(s) {
  const x = jan(s, 0.15, BATE), d = Math.max(0, s - BATE), fecha = calmo(s, 0, 0.27);
  return { a: 1 - fecha, lado: fecha, sobe: recua(x, 1.0), tam: calmo(s, 0.02, 0.27) + firme(s - 0.24, 7), alfa: jan(s, 0, 0.10), botao: 1 - jan(s, 0.20, 0.27),
    ...agua(s < BATE ? 0.36 * Math.pow(x, 2.4) - 0.10 * Math.sin(Math.PI * jan(s, 0.10, 0.32)) : 0.36 * Math.exp(-7.5 * d) * Math.cos(13 * d)) };
}
export function gotaVolta(r) {
  const x = jan(r, SOLTA, CAI);
  return { sobe: 1 - recua(x, 0.75), tam: 2 - calmo(r, 0.12, CAI), lado: 1, alfa: 1 - jan(r, CAI, CAI + 0.11),
    ...agua(0.30 * Math.pow(x, 2.2) * (1 - jan(r, CAI, CAI + 0.07)) - 0.07 * respiro(r)) };
}
const respiro = (r) => Math.sin(Math.PI * jan(r, 0.08, SOLTA + 0.06));

export const pouso = (W, H) => ({ cx: W / 2, cy: H * 0.46, R: Math.min(W * 0.40, H * 0.30) });      // onde a flor espera
export const MIOLO = 0.36;                  // raio da gota lá dentro, com o aro, em raios da flor
