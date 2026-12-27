// A saída para o WhatsApp: o botão vira gota, a gota salta e entra no miolo da flor, a flor desabrocha em vidro verde à volta dela.
// Tudo é função pura de s, os segundos desde o toque no botão; andar com s para trás desfaz a cena do mesmo jeito que ela se fez.

const lim = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const jan = (t, a, b) => lim((t - a) / (b - a));
const suave = (x) => x * x * (3 - 2 * x);
const mix = (a, b, k) => a + (b - a) * k;
const chega = (x) => 1 - Math.pow(1 - x, 3);

export const BATE = 0.44, FIM = 1.7;        // a gota entra na flor; tudo está em repouso

// a flor: quanto as pétalas se fecham (graus), se afastam do miolo e giram; o caminho até o meio da tela; o verde; o soco da câmera
export function saida(s) {
  const d = Math.max(0, s - BATE), junta = 46 * suave(jan(s, 0.04, BATE - 0.04));
  return {
    fecha: s < BATE ? junta : 46 * Math.exp(-6.5 * d) * Math.cos(8.5 * d) * (1 - jan(s, 1.4, FIM)),
    sep: 0.14 * chega(jan(s, BATE, 1.25)), rolo: -10 * suave(jan(s, 0, BATE)) + 145 * chega(jan(s, BATE - 0.06, FIM)),
    vai: suave(jan(s, BATE - 0.10, 1.22)), encolhe: 0.10 * suave(jan(s, 0.04, BATE)) * (1 - chega(jan(s, BATE, 0.8))),
    soco: 0.10 * Math.sin(Math.PI * Math.pow(jan(s, BATE, 1.25), 0.6)),
    verde: 1 - Math.pow(1 - jan(s, BATE, 1.2), 2.3), cor: jan(s, BATE, BATE + 0.05), texto: 1 - jan(s, 0.05, 0.34),
  };
}

// onde ela para: no meio da tela, com o símbolo no miolo
export const pouso = (W, H) => ({ cx: W / 2, cy: H * 0.46, R: Math.min(W * 0.40, H * 0.30) });
export const MIOLO = 0.27;                  // raio do símbolo, em raios da flor

// a gota do botão: a = o quanto ainda é cápsula; sobe = 0 no lugar do botão, 1 no miolo da flor; sx e sy, a deformação da água
export function gota(s) {
  const x = jan(s, 0.19, BATE), d = Math.max(0, s - BATE), vibra = s > BATE ? Math.exp(-6 * d) * Math.cos(17 * d) * (1 - jan(s, 1.2, FIM)) : 0;
  const agacha = Math.sin(Math.PI * jan(s, 0.05, 0.24)), voa = Math.sin(Math.PI * Math.pow(x, 1.3));
  return {
    a: 1 - suave(jan(s, 0.02, 0.21)), sobe: Math.pow(x, 2.1), desce: 11 * agacha,
    sx: (1 + 0.10 * agacha - 0.24 * voa) * (1 + 0.26 * vibra), sy: (1 - 0.16 * agacha + 0.42 * voa) * (1 - 0.26 * vibra),
    cresce: suave(jan(s, 0.24, 1.0)), verde: suave(jan(s, 0, 0.2)), luz: 1 - jan(s, 0, 0.22),
  };
}
