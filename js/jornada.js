// Motor do scroll. Um número contínuo e sem fim: par = flor, ímpar = contato.
// Toque, roda, trackpad e teclado entram aqui; quem desenha só recebe (t, v).
const lim = (v, a, b) => Math.min(b, Math.max(a, v));
const PERTO = .12;             // a esta distância de uma parada, o gesto conta como saindo dela
const DECIDE = .25;            // andou isto, segue; menos, volta
const DECIDE_RODA = .1;        // um clique de roda já leva
const PAUSA = 180;             // ms sem roda: o próximo evento é outro gesto

export class Jornada {
  t = 0; v = 0;
  modo = 'parada';             // parada | dedo | roda | vai
  #op; #quadro = 0; #antes = 0;
  #origem = 0; #base = 0; #pux = 0; #cru = 0;
  #de = 0; #v0 = 0; #dura = 1; #corre = 0; alvo = 0;
  #roda = { fim: 0, inicio: 0, media: 0, sinal: 0, travada: false, relogio: 0 };

  // percurso(): px de dedo entre duas paradas. seco: sem viagem, só troca
  constructor({ aoMudar, aoAssentar, percurso, seco = false }) { this.#op = { aoMudar, aoAssentar, percurso, seco }; }

  get andando() { return this.modo !== 'parada'; }
  get destino() { return this.modo === 'vai' ? this.alvo : Math.round(this.t); }

  /* ---- dedo: só diferenças em px, para cima é positivo */
  pegar() {
    this.#sair();
    this.modo = 'dedo'; this.#base = this.t; this.#pux = 0;
    this.#ligar();
  }
  puxar(px) { this.#pux = px; }
  // v em px/ms
  soltar(v = 0) {
    if (this.modo !== 'dedo') return;
    const p = this.#op.percurso();
    if (this.#op.seco) return this.ir(this.#origem + (Math.abs(this.#pux) > 48 ? Math.sign(this.#pux) : 0));
    this.t = this.#base + this.#pux / p;
    const vt = lim(v * 1000 / p, -6, 6);
    this.#largar(Math.abs(vt) > .15 ? Math.sign(vt) : 0, vt, DECIDE);
  }
  voltar() { if (this.modo === 'dedo') this.#viajar(this.#origem, 0); }

  /* ---- roda e trackpad. Um gesto leva no máximo à parada vizinha; o embalo que sobra é ignorado */
  roda(delta, quando) {
    const r = this.#roda, sinal = Math.sign(delta), forca = Math.abs(delta);
    if (!sinal || this.modo === 'dedo') return;
    // o embalo só diminui: se voltou a crescer, a mão deu outro impulso
    const impulso = forca > r.media * 1.9 + 14 && quando - r.inicio > 260;
    const novo = quando - r.fim > PAUSA || sinal !== r.sinal || (r.travada && impulso);
    r.media = quando - r.fim > PAUSA ? forca : r.media + (forca - r.media) * .3;
    r.fim = quando;
    if (novo) {
      // já indo para lá, e longe: não enfileira paradas
      if (this.modo === 'vai' && sinal === Math.sign(this.alvo - this.t) && Math.abs(this.alvo - this.t) > .35) { r.travada = true; r.sinal = sinal; r.inicio = quando; return; }
      this.#sair(sinal);
      this.modo = 'roda'; this.#cru = this.t;
      Object.assign(r, { travada: false, sinal, inicio: quando });
      this.#ligar();
    }
    if (r.travada || this.modo !== 'roda') return;
    this.#cru = lim(this.#cru + delta / 700, this.#origem - 1, this.#origem + 1);
    clearTimeout(r.relogio);
    if (Math.abs(this.#cru - this.#origem) >= .999 || this.#op.seco) this.#fimDaRoda();
    else r.relogio = setTimeout(() => this.#fimDaRoda(), 130);
  }
  #fimDaRoda() {
    const r = this.#roda;
    clearTimeout(r.relogio);
    if (this.modo !== 'roda') return;
    r.travada = true;
    const foi = this.#cru - this.#origem;
    this.#viajar(this.#origem + (Math.abs(foi) > (this.#op.seco ? 0 : DECIDE_RODA) ? Math.sign(foi) : 0), this.v);
  }

  /* ---- direto a uma parada */
  ir(parada, { ja = false } = {}) {
    if (ja || this.#op.seco) {
      const mudou = parada !== this.t;
      this.t = this.alvo = parada; this.v = 0; this.modo = 'parada';
      if (mudou) this.#op.aoMudar(this.t, 0);
      this.#op.aoAssentar(parada);
      return;
    }
    if (this.modo === 'vai' ? this.alvo === parada : this.modo === 'parada' && this.t === parada) return;
    this.#ligar();
    this.#viajar(parada, this.v);
  }
  andar(sinal) { this.ir(this.destino + sinal); }
  // a tela pedida mais perto, seguindo em frente no empate. 0 flor, 1 contato
  irPara(resto) {
    if (((this.destino % 2) + 2) % 2 === resto) return this.ir(this.destino);
    this.ir(this.destino + 1);
  }

  /* ---- por dentro */
  #sair(sinal = 0) {
    const perto = Math.round(this.t);
    this.#origem = this.modo === 'vai' && Math.abs(this.t - perto) > PERTO
      ? this.alvo - Math.sign(this.alvo - this.t)                       // pegou no meio: vale de onde vinha
      : perto;
    // roda no meio do caminho: o limite é a parada seguinte no sentido novo
    if (sinal && Math.abs(this.t - perto) > PERTO) this.#origem = sinal > 0 ? Math.floor(this.t) : Math.ceil(this.t);
  }
  #largar(sinal, v, decide) {
    const { t } = this, o = this.#origem;
    let alvo;
    if (sinal > 0) alvo = t < o - .02 ? Math.ceil(t) : Math.max(o + 1, Math.ceil(t));
    else if (sinal < 0) alvo = t > o + .02 ? Math.floor(t) : Math.min(o - 1, Math.floor(t));
    else {
      const andou = t - o, inteiro = Math.trunc(andou), resto = andou - inteiro;
      alvo = o + inteiro + (Math.abs(resto) > decide ? Math.sign(resto) : 0);
    }
    this.#viajar(alvo, v);
  }
  #viajar(alvo, v) {
    if (this.#op.seco) return this.ir(alvo, { ja: true });
    const d = alvo - this.t;
    this.modo = 'vai'; this.alvo = alvo; this.#de = this.t; this.#corre = 0;
    this.#dura = lim(.5 + 1.02 * Math.abs(d), .42, 1.7);
    // entra com a velocidade da mão, até onde a curva não passa do ponto
    const teto = 2.6 * Math.abs(d) / this.#dura;
    this.#v0 = d ? lim(v * Math.sign(d), -.6, teto) * Math.sign(d) : 0;
  }
  #ligar() {
    if (this.#quadro) return;
    this.#antes = performance.now();
    this.#quadro = requestAnimationFrame(this.#passo);
  }
  #passo = (agora) => {
    this.#quadro = 0;
    const dt = lim((agora - this.#antes) / 1000, .001, .05), t0 = this.t;
    this.#antes = agora;
    if (this.modo === 'parada') return;
    if (this.modo === 'dedo') { if (!this.#op.seco) this.t = this.#base + this.#pux / this.#op.percurso(); }
    else if (this.modo === 'roda') {
      // segue a roda sem degrau e sem atropelar as palavras
      const passo = (this.#cru - this.t) * (1 - Math.exp(-dt / .09));
      this.t += lim(passo, -1.15 * dt, 1.15 * dt);
    } else {
      const T = this.#dura, x = (this.#corre = Math.min(T, this.#corre + dt)) / T, d = this.alvo - this.#de;
      this.t = x >= 1 ? this.alvo : this.#de + d * x * x * (3 - 2 * x) + this.#v0 * T * x * (1 - x) ** 2;
    }
    const v = (this.t - t0) / dt;
    this.v += (v - this.v) * (1 - Math.exp(-dt / .04));
    if (this.modo === 'vai' && this.t === this.alvo) {
      this.modo = 'parada'; this.v = 0;
      this.#op.aoMudar(this.t, 0);
      this.#op.aoAssentar(this.t);
      return;
    }
    if (this.t !== t0 || this.modo === 'vai') this.#op.aoMudar(this.t, this.v);
    this.#ligar();
  };
}
