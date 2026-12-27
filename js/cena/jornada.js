// A jornada: tudo que a cena mostra como função pura de t. 0 = flor, 1 = contato, 2 = a mesma flor de novo, sem fim.
// Aqui não há relógio, dedo nem memória: o mesmo t dá sempre o mesmo quadro. A física entra por cima, em cena.js.
// É uma flor só, de vidro, o tempo todo: ela nunca some, nunca nasce da luz e nunca vira luz.

export const TOCA = 0.86;            // a gota de água toca o lugar do botão
export const SOLTA = 1.22;           // o botão terminou de se recolher numa gota, que passa a cair
export const RESPINGA = 1.535;       // e encontra a borda de baixo
export const MOMENTOS = {
  fecha: [0.01, 0.45], desabrocha: [0.45, 0.98],      // o respiro
  gota: [0.735, TOCA], botao: [TOCA, 0.96], nome: [0.84, 0.98],
  sai: [1.02, SOLTA], desce: [1.02, 1.97], cai: [SOLTA, RESPINGA], respingo: [RESPINGA, 1.76],
};

const lim = (x, a, b) => (x < a ? a : x > b ? b : x);
export const jan = (t, a, b) => lim((t - a) / (b - a), 0, 1);
const suave = (x) => x * x * (3 - 2 * x);
const sobe = (t, a, b) => suave(jan(t, a, b));
const mix = (a, b, k) => a + (b - a) * k;

// curva que passa por todos os pontos [u, valor, inclinação?], sem quina e sem passar do ponto
function trilha(...pts) {
  const n = pts.length, inc = (i) => (pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]);
  const m = pts.map((p, i) => {
    if (p[2] !== undefined) return p[2];
    if (i === 0 || i === n - 1) return 0;
    const a = inc(i - 1), b = inc(i);
    return a * b <= 0 ? 0 : 2 * a * b / (a + b);
  });
  return (u) => {
    if (u <= pts[0][0]) return pts[0][1];
    if (u >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0; while (u > pts[i + 1][0]) i++;
    const h = pts[i + 1][0] - pts[i][0], x = (u - pts[i][0]) / h, y = 1 - x;
    return pts[i][1] * (1 + 2 * x) * y * y + pts[i + 1][1] * (3 - 2 * x) * x * x + m[i] * h * x * y * y - m[i + 1] * h * x * x * y;
  };
}

export const volta = (t) => ((t % 2) + 2) % 2;

// 1 nas paradas, 0 logo adiante
export const calma = (u) => 1 - sobe(Math.abs(u - Math.round(u)), 0.004, 0.06);

/* ---------- o respiro, escolhido pelo dono entre duas direções (Adendo 7) ----------
   A flor só gira no próprio plano, 45 graus por trecho, sempre para o mesmo lado e em velocidade constante.
   São oito pétalas iguais: 45 graus depois a logo é a mesma, então cada parada é a mesma pose e a volta emenda sozinha.
   O resto é câmera (zoom em potência, para parecer uniforme) e uma luz larga que atravessa. */
let larga = false;
export function enquadrar(w, h) { larga = w > h * 1.1; }

const LUZ_DIR = [0.42, 0.907];                        // a luz cruza quase de cima a baixo
const calmo = (x) => x * x * x * (x * (6 * x - 15) + 10);
const vai = (u, a, b) => calmo(jan(u, a, b));

// as pétalas se fecham juntas numa forma compacta, ela se desloca inteira, e desabrocha uma pétala depois da outra
const RESPIRO = {
  zoom: [trilha([0, 0], [0.40, 0.18], [0.82, 0], [1.2, 0], [1.62, 0.18], [2, 0]), trilha([0, 0], [0.38, 0.16], [0.78, 0], [1.24, 0], [1.64, 0.16], [2, 0])],
  perto: trilha([0, 0], [0.42, 0.22], [0.86, 0], [1.16, 0], [1.6, 0.22], [2, 0]),
  k: (u) => (u < 1 ? vai(u, 0.20, 0.84) : 1 - vai(u, 1.18, 1.82)),
  luz: trilha([0.05, -2.1], [0.48, -0.25], [0.95, 2.1], [1.06, 2.1], [1.5, 0.25], [1.95, -2.1]),
};
const FECHADA = 54;
// quanto a pétala da casa d (0 a mais perto da ponta que começa, 4 a oposta) está fechada
function fechada(u, d) {
  const v = u < 1 ? u : u - 1;
  return vai(v, 0.01 + d * 0.010, 0.45 + d * 0.010) * (1 - vai(v, 0.45 + d * 0.036, 0.84 + d * 0.036));
}
// graus que cada pétala levanta. casa: a posição na roda em que a pétala 0 está parada
export function leque(i, t, casa) {
  const u = volta(t), p = (((i + casa + 2 * Math.floor(t / 2) + (u < 1 ? 1 : 2)) % 8) + 8) % 8, topo = Math.min(p, 8 - p);
  return FECHADA * fechada(u, u < 1 ? 4 - topo : topo);        // na ida começa por baixo, de onde a gota cai; na volta, por cima
}
// u de 0 a 2. Devolve a pose, a luz e a força de cada elemento
export function quadro(u) {
  const T = RESPIRO, l = larga ? 1 : 0;
  const c = [0, 1, 2, 3, 4].reduce((s, d) => s + fechada(u, d), 0) / 5, meio = u < 1 ? vai(u, 0.01, 0.24) * (1 - vai(u, 0.80, 1)) : vai(u, 1, 1.24) * (1 - vai(u, 1.74, 1.99));
  return {
    zoom: Math.exp(T.zoom[l](u)), perto: T.perto(u), rolo: 45 * u,
    fy: -0.13 * c, k: T.k(u),
    luz: u < 1 ? mix(1, 0.62, vai(u, 0.45, 1)) : mix(0.62, 1, vai(u, 1, 1.7)),
    varre: [LUZ_DIR[0], LUZ_DIR[1], T.luz(u), u < 1 ? vai(u, 0.02, 0.26) * (1 - vai(u, 0.64, 0.97)) : vai(u, 1.02, 1.28) * (1 - vai(u, 1.70, 1.98))],
    junta: c, sep: 0.15 * c, volume: 1 - 0.5 * c,
    abre: u < 1 ? sobe(u, 0.72, 0.92) : 1 - sobe(u, 1.05, 1.5), anc: u < 1 ? sobe(u, TOCA, 0.97) : 1 - sobe(u, 1.02, 1.2),
    nome: u < 1 ? sobe(u, 0.80, 0.88) : 1 - sobe(u, 1.12, 1.26), get faixa() { return this.nome; },
    traco: 0, enche: 1, borda: 1, pousa: 1, fundo: 1 - 0.96 * meio, poeira: 1 - 0.6 * meio,      // silêncio em volta
  };
}
