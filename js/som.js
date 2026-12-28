// Sonorização da página: horizonte. Ar aberto, brilhos distantes, água. Sem música, batida ou laço:
// só soa o que a pessoa move ou o que acontece na tela, e tudo se desfaz em silêncio.
// As amostras são nossas, sintetizadas em trilha/sons.py; a sala longa é criada aqui, no aparelho.

/* ---- ajustes fáceis ---- */
const VOLUME = 1;
const SALA = { cauda: 5.2, longe: .09, escura: 2600 };     // segundos até o silêncio; atraso até ela chegar; brilho do começo, em Hz
const NIVEIS = {               // cada som, em relação aos outros
  atmosfera: .2, vento: .035, petala: .07, palavra: .06, entra: .46, sai: .44, pingo: .17,
  aperta: .30, clique: .27, hover: .035, liga: .05, nasce: .05, clarao: .05,
};

/* ---- a gota, em posição da jornada (t módulo 2). Quem chama gota() é a interface, nestes cruzamentos:
   toca: a gota encontra o botão. Avançando 'entra', recuando 'sai'.
   recolhe: o botão se desfaz em água. Avançando 'sai', recuando 'entra'. ---- */
export const GOTA = { toca: .86, recolhe: 1.06 };

/* ---- amostras: [começo, duração] em segundos. Escrito por trilha/sons.py ---- */
const PECAS = {
  agua: {entra: [[0.06, 2.7], [2.82, 2.7]], sai: [[5.58, 2.6], [8.24, 2.6]], pingo: [[10.9, 0.75], [11.71, 0.75], [12.52, 0.75]], aperta: [[13.33, 1.0]], clique: [[14.39, 1.1], [15.55, 1.1]]},
  vidro: {flor: [[0.06, 2.7], [2.82, 2.7], [5.58, 2.7]], fria: [[8.39, 4.0]], quente: [[12.55, 4.0]]},
};
const BASES = [61, 69, 77];                           // nota em que cada 'flor' foi feita
const PETALAS = [57, 62, 64, 69, 66, 73, 76, 81];     // um acorde aberto de ré com nona, espalhado
const MAX_VOZES = 16;

const prende = (v, a, b) => Math.min(b, Math.max(a, v));
const sorte = (a, b) => a + Math.random() * (b - a);

/* Ganho com memória: sabe quanto vale agora, então muda de ideia no meio sem estalo.
   (cancelAndHoldAtTime não existe no Firefox.) */
class Rampa {
  constructor(param, v) { this.param = param; param.value = v; this.pontos = [[0, v]]; }
  valor(t) {
    let a = this.pontos[0];
    for (const b of this.pontos) { if (b[0] > t) return a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0]); a = b; }
    return a[1];
  }
  vai(t, ...pontos) {
    const v = this.valor(t);
    this.pontos = [[t, v], ...pontos];
    this.param.cancelScheduledValues(0);
    this.param.setValueAtTime(v, t);
    for (const [q, x] of pontos) this.param.linearRampToValueAtTime(x, q);
  }
}

export class Som {
  ligado = false;
  #dado; #ctx; #g = {}; #saida; #ruido; #cru = {}; #som = {}; #baixando; #pronto;
  #vozes = []; #ultimas = {}; #vez = 0; #dormindo = false; #desperta = -9; #sono; #ouve;
  #fase = 'carregando'; #ligouEm = -9; #cliqueEm = -9;
  #ar; #t = 0; #viaja = false; #forca = 0; #girando = 0; #pingou = { em: -9, t: 0, longe: 1 };

  // só para teste: contexto (OfflineAudioContext)
  constructor({ contexto } = {}) { this.#dado = contexto; }

  /* ---------- preparar: baixa, cria o contexto, a sala e decodifica, tudo longe do gesto ---------- */
  preparar() {
    return this.#baixando ??= (async () => {
      const nomes = ['agua', 'vidro'];
      await Promise.all(nomes.filter((n) => !this.#som[n] && !this.#cru[n]).map(async (n) => {
        try {
          const r = await fetch(new URL(`../audio/${n}.m4a`, import.meta.url));
          if (r.ok) this.#cru[n] = await r.arrayBuffer();
        } catch { /* sem rede: fica o silêncio */ }
      }));
      if (!this.#ctx) { await this.#folga(); this.#montar(); }
      if (!this.#ctx) return;
      await this.#decodificar();
      await this.#mobiliar();
      if (nomes.some((n) => !this.#som[n])) this.#baixando = null;    // tenta de novo no próximo ligar()
    })();
  }
  // a parte que ocupa a linha principal (contexto, sala, ar). Chame com a gota pingando: ela é CSS e não sente
  async adiantar() { this.#montar(); if (this.#ctx) await this.#mobiliar(); }
  #folga() {
    if (this.#dado) return Promise.resolve();
    return new Promise((ok) => (globalThis.requestIdleCallback ?? ((f) => setTimeout(f, 40)))(ok, { timeout: 1500 }));
  }
  #decodificar() {
    return Promise.all(Object.keys(this.#cru).map(async (n) => {
      const dados = this.#cru[n]; delete this.#cru[n];
      try { this.#som[n] = this.#emendar(await this.#ctx.decodeAudioData(dados), PECAS[n]); } catch { /* fica o silêncio */ }
    }));
  }

  // o fim de cada atmosfera se funde no que vem antes do começo dela: a emenda some, mesmo depois da compressão
  #emendar(b, pecas) {
    for (const [de, tam] of [pecas.fria?.[0], pecas.quente?.[0]].filter(Boolean)) {
      const sr = b.sampleRate, i = Math.round(de * sr), f = Math.round((de + tam) * sr), m = Math.round(.04 * sr);
      for (let k = 0; k < b.numberOfChannels; k++) {
        const d = b.getChannelData(k);
        for (let q = 0; q < m; q++) { const u = q / m; d[f - m + q] = d[f - m + q] * (1 - u) + d[i - m + q] * u; }
      }
    }
    return b;
  }

  #montar() {
    if (this.#ctx) return;
    // 'playback': toca mesmo com a chave de silêncio do iPhone, como os vídeos do Instagram. Em troca, pode pausar a música que a pessoa ouvia
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* sem suporte */ }
    try { this.#ctx = this.#dado ?? new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); } catch { return; }
    const c = this.#ctx, g = this.#g;
    const ganho = (v, para) => { const n = c.createGain(); n.gain.value = v; n.connect(para); return n; };
    // limitador: só age quando muitos sons se somam
    const teto = c.createDynamicsCompressor();
    teto.threshold.value = -13; teto.ratio.value = 12; teto.knee.value = 6; teto.attack.value = .004; teto.release.value = .25;
    teto.connect(ganho(10 ** (-13 * (1 - 1 / 12) * .6 / 20), c.destination));    // desfaz o ganho automático do nó
    g.saida = ganho(0, teto); this.#saida = new Rampa(g.saida.gain, 0);
    g.tudo = ganho(VOLUME, g.saida);
    g.sala = c.createGain();
    if (!this.#dado) c.onstatechange = () => { if (this.ligado && !this.#dormindo && !this.#sono?.dorme && c.state !== 'running') this.#acordar(); };
  }

  // a sala e o ar são contas grandes: fatias de até 4 ms, com respiro entre elas, para caber num quadro
  #fatia = 0;
  #respira() {
    if (this.#dado || performance.now() - this.#fatia < 4) return null;
    return new Promise((ok) => setTimeout(ok, 6)).then(() => { this.#fatia = performance.now(); });
  }
  #mobiliar() {
    return this.#pronto ??= (async () => {
      const c = this.#ctx, sr = c.sampleRate, n = Math.round(sr * SALA.cauda), sala = c.createBuffer(2, n, sr);
      for (let k = 0; k < 2; k++) {
        const d = sala.getChannelData(k); let a = 0, b = 0, h = 0, e = 0;
        for (let i = 0; i < n; i++) {
          if (!(i & 2047)) await this.#respira();
          const t = i / sr - SALA.longe;
          if (i % 64 === 0 || !h) h = 1 - Math.exp(-2 * Math.PI * (380 + SALA.escura * Math.exp(-Math.max(0, t) / .9)) / sr);   // escurece enquanto se afasta
          if (t < 0) continue;
          a += (Math.random() * 2 - 1 - a) * h; b += (a - b) * h;
          const v = b * (1 - Math.exp(-t / .13)) * Math.exp(-6.2 * t / SALA.cauda) * Math.min(1, (n - i) / (sr * .6)) / Math.sqrt(h);
          d[i] = v; e += v * v;
        }
        e = 1 / Math.sqrt(e); for (let i = 0; i < n; i++) d[i] *= e;
      }
      const L = sala.getChannelData(0), R = sala.getChannelData(1);              // um tanto em comum: largo no fone, inteiro no celular
      for (let i = 0; i < n; i++) { const m = (L[i] + R[i]) * .32; L[i] = L[i] * .72 + m; R[i] = R[i] * .72 + m; }
      await this.#respira();
      // ar: ruído macio e largo, 3 s, com a emenda fundida
      const q = Math.round(sr * 3), m = 8192, r = c.createBuffer(2, q, sr);
      for (let k = 0; k < 2; k++) {
        const d = r.getChannelData(k), cauda = new Float32Array(m); let x = 0;
        for (let i = 0; i < q + m; i++) { if (!(i & 8191)) await this.#respira(); x += (Math.random() * 2 - 1 - x) * .3; if (i < q) d[i] = x; else cauda[i - q] = x; }
        for (let i = 0; i < m; i++) { const u = i / m; d[i] = d[i] * Math.sqrt(u) + cauda[i] * Math.sqrt(1 - u); }
      }
      this.#ruido = r; await this.#respira();
      const v = c.createConvolver(); v.normalize = false; v.buffer = sala;
      const corta = c.createBiquadFilter(); corta.type = 'highpass'; corta.frequency.value = 260; corta.Q.value = .5;
      this.#g.sala.connect(corta).connect(v).connect(this.#g.tudo);
    })();
  }

  /* ---------- ligar, desligar, dormir ---------- */
  // dentro de um gesto, antes de tudo estar pronto: o iPhone só libera o áudio ali, então o toque não pode se perder
  destravar() { if (!this.#dado && this.#ctx && this.#ctx.state !== 'running') this.#ctx.resume().catch(() => {}); }
  get estado() { return { ctx: this.#ctx?.state ?? 'nenhum', sessao: navigator.audioSession?.type ?? 'sem', ligado: this.ligado, bancos: Object.keys(this.#som).length }; }

  ligar() {
    if (this.ligado) return;
    this.#montar();
    if (!this.#ctx) return;
    this.ligado = true; ++this.#vez;
    const c = this.#ctx, t = c.currentTime;
    this.#acordar();
    this.#saida.vai(t, [t + .05, 1]);
    this.preparar();
    this.#ligouEm = t;
    this.#flor(69, { t: t + .05, nivel: NIVEIS.liga, corte: 1800 });           // confirmação mínima
    if (!this.#dado && !this.#ouve) {
      this.#ouve = () => { if (this.ligado && !this.#dormindo) this.#acordar(); };
      for (const q of ['pointerdown', 'touchend', 'click', 'keydown']) addEventListener(q, this.#ouve, { capture: true, passive: true });
    }
    this.#cochilar();
  }

  desligar() {
    if (!this.ligado) return;
    const t = this.#ctx.currentTime, vez = ++this.#vez;
    this.#toca('aperta', { t: t + .01, nivel: NIVEIS.liga * 2.6, molha: 0 });
    this.ligado = false;
    this.#saida.vai(t, [t + .1, .8], [t + .45, 0]);                             // o horizonte se fecha, sem corte
    clearTimeout(this.#sono?.id);
    if (this.#ouve) { for (const q of ['pointerdown', 'touchend', 'click', 'keydown']) removeEventListener(q, this.#ouve, true); this.#ouve = null; }
    setTimeout(() => { if (vez === this.#vez) { this.#parar(); this.#ctx.suspend().catch(() => {}); } }, 520);
  }

  dormir(sim) {
    this.#dormindo = !!sim;
    if (!this.ligado || !this.#ctx) return;
    const t = this.#ctx.currentTime, vez = ++this.#vez;
    if (sim) {
      // abrir o WhatsApp esconde a página: o clique termina de soar, o resto se cala na hora
      const resta = prende(1.6 - (t - this.#cliqueEm), .08, .9);
      this.#saida.vai(t, ...(resta > .1 ? [[t + resta - .3 * resta, .8]] : []), [t + resta, 0]);
      setTimeout(() => { if (vez === this.#vez) { this.#parar(); this.#ctx.suspend().catch(() => {}); } }, resta * 1000 + 40);
    } else { this.#acordar(); this.#saida.vai(t, [t + .02, 0], [t + .4, 1]); this.#cochilar(); }
  }

  #parar() {
    for (const v of this.#vozes.splice(0)) { try { v.f.stop(); } catch { /* já parou */ } }
    this.#calaAr();
  }

  // Ligação, Siri ou outro app deixam o contexto 'interrupted' no iPhone. Cada toque tenta de novo.
  #acordar() {
    const c = this.#ctx;
    if (this.#dado || !c || c.state === 'running') return;
    if (this.#sono) this.#sono.dorme = false;
    this.#desperta = performance.now();
    c.resume().catch(() => {});
    this.#cochilar();
  }
  // vinte segundos sem som: o áudio do aparelho descansa. O próximo toque acorda
  #cochilar() {
    if (this.#dado) return;
    clearTimeout(this.#sono?.id);
    const s = this.#sono = { dorme: false };
    s.id = setTimeout(() => {
      if (!this.ligado || this.#dormindo) return;
      if (this.#ar || this.#vivas()) return this.#cochilar();
      s.dorme = true; this.#ctx.suspend().catch(() => {});
    }, 20000);
  }

  /* ---------- peças ---------- */
  #agora() {
    const c = this.#ctx;
    if (!this.ligado || !c || this.#dormindo) return null;
    // parado, os sons se acumulariam; acordando neste instante, valem
    if (!this.#dado && c.state !== 'running') {
      this.#acordar();
      if (performance.now() - this.#desperta > 350) return null;
    }
    return c.currentTime + .003;
  }
  #repetido(nome, t, minimo) {
    if (t - (this.#ultimas[nome] ?? -9) < minimo) return true;
    this.#ultimas[nome] = t;
    return false;
  }
  #vivas() { const t = this.#ctx.currentTime; this.#vozes = this.#vozes.filter((v) => v.fim > t); return this.#vozes.length; }
  #corta(v, s) {
    const t = this.#ctx.currentTime;
    v.g.gain.setTargetAtTime(0, Math.max(t, v.t), s / 3);
    try { v.f.stop(Math.max(t, v.t) + s * 2); } catch { /* já parou */ }
    v.fim = Math.min(v.fim, t + s * 2);
  }
  // variação sem repetir a última
  #outra(nome, n) { let k; do k = Math.floor(Math.random() * n); while (n > 1 && k === this.#ultimas['k' + nome]); return (this.#ultimas['k' + nome] = k); }

  /* Toca uma amostra. Altura, força, brilho e lado mudam um fio a cada vez: nunca sai idêntica.
     pan pode ser [de, ate, segundos]: o som atravessa. molha: quanto vai para o horizonte. */
  #toca(nome, { t, nivel, k, tom = 0, pan = 0, corte = 0, molha = .8, seco = 1, entra = 0, solo = '' }) {
    const banco = PECAS.agua[nome] ? 'agua' : 'vidro', b = this.#som[banco], lista = PECAS[banco][nome];
    if (!b || !lista) return null;
    const c = this.#ctx, [de, tam] = lista[k ?? this.#outra(nome, lista.length)];
    const f = c.createBufferSource(), g = c.createGain(), v = 2 ** ((tom + sorte(-.06, .06)) / 12), fim = t + tam / v;
    let no = f;
    f.buffer = b; f.playbackRate.value = v;
    if (corte) {
      const q = c.createBiquadFilter(), alto = Math.min(corte * sorte(.9, 1.12), c.sampleRate * .45);
      q.type = 'lowpass'; q.Q.value = .3;
      q.frequency.setValueAtTime(alto * .45, t); q.frequency.setTargetAtTime(alto, t, .35); q.frequency.setTargetAtTime(alto * .5, t + 1.3, .6);   // abre e volta a fechar
      no.connect(q); no = q;
    }
    const n = nivel * sorte(.9, 1.06);
    if (entra) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(n, t + entra); } else g.gain.setValueAtTime(n, t);
    no.connect(g); no = g;
    if (pan && c.createStereoPanner) {
      const p = c.createStereoPanner();
      if (pan.length) { p.pan.setValueAtTime(pan[0], t); p.pan.linearRampToValueAtTime(pan[1], t + pan[2]); } else p.pan.value = prende(pan, -1, 1);
      no.connect(p); no = p;
    }
    if (seco) { const s = c.createGain(); s.gain.value = seco; no.connect(s).connect(this.#g.tudo); }
    if (molha) { const s = c.createGain(); s.gain.value = molha; no.connect(s).connect(this.#g.sala); }
    f.start(t, de, tam); f.stop(fim + .01);
    if (this.#vivas() >= MAX_VOZES) this.#corta(this.#vozes.find((q) => !q.solo) ?? this.#vozes[0], .25);
    const voz = { f, g, t, fim, solo };
    this.#vozes.push(voz);
    return voz;
  }
  // um brilho que floresce em qualquer nota
  #flor(midi, op) {
    let k = 0; BASES.forEach((m, i) => { if (Math.abs(m - midi) < Math.abs(BASES[k] - midi)) k = i; });
    return this.#toca('flor', { molha: 1, seco: .5, ...op, k, tom: midi - BASES[k] });
  }

  /* ---------- a jornada: o scroll sopra o horizonte ----------
     t: posição contínua (par é flor, ímpar é contato, sem fim nos dois sentidos); v: velocidade, em t por segundo.
     Parou, o ar se desfaz sozinho em cerca de três segundos. */
  jornada(t, v) {
    this.#t = +t || 0; this.#viaja = true;
    const p = this.#pingou; p.longe = Math.max(p.longe, Math.abs(this.#t - p.t));
    this.#forca = 1 - Math.exp(-Math.abs(+v || 0) / .55);
    this.#soprar();
  }
  // giro livre: o mesmo ar, mais fraco. v em graus por segundo
  girar(v) {
    this.#girando = .45 * (1 - Math.exp(-Math.max(0, Math.abs(+v || 0) - 4) / 260));
    this.#soprar();
  }
  #soprar() {
    const n = Math.max(this.#forca, this.#girando);
    if (!this.#ar && n < .02) return;
    const t = this.#agora(); if (t === null) return;
    const c = this.#ctx, b = this.#som.vidro;
    if (!this.#ar) {
      if (!b || !this.#ruido) return;
      const A = this.#ar = { quando: -1, n: 0, fontes: [], bus: c.createGain(), filtro: c.createBiquadFilter() };
      A.filtro.type = 'lowpass'; A.filtro.Q.value = .4; A.filtro.frequency.value = 500;
      A.bus.gain.value = 0; A.filtro.connect(A.bus);
      const s1 = c.createGain(), s2 = c.createGain(); s1.gain.value = .45; s2.gain.value = .8;
      A.bus.connect(s1).connect(this.#g.tudo); A.bus.connect(s2).connect(this.#g.sala);
      const fio = (buffer, de, tam, vel, para, pan) => {
        const s = c.createBufferSource(), g = c.createGain(); g.gain.value = 0;
        s.buffer = buffer; s.loop = true; s.loopStart = de; s.loopEnd = de + tam; s.playbackRate.value = vel;
        s.connect(g); let no = g;
        if (c.createStereoPanner) { no = c.createStereoPanner(); no.pan.value = pan; g.connect(no); }
        no.connect(para); s.start(t, de + Math.random() * tam * .98); A.fontes.push(s);
        return g;
      };
      // cada cor é lida duas vezes, em pontos sorteados e um fio desafinadas: a repetição não se percebe
      A.cor = ['fria', 'quente'].map((cor) => { const [de, tam] = PECAS.vidro[cor][0]; return [fio(b, de, tam, 1.0023, A.filtro, -.35), fio(b, de, tam, .9971, A.filtro, .35)]; });
      A.vf = c.createBiquadFilter(); A.vf.type = 'bandpass'; A.vf.Q.value = .45; A.vf.frequency.value = 400; A.vf.connect(A.bus);
      A.vento = fio(this.#ruido, 0, 3, 1, A.vf, 0);
    }
    const A = this.#ar;
    if (t - A.quando < .045) return;                                      // no máximo 22 ajustes por segundo
    A.quando = t;
    const tau = n > A.n ? .30 : .75; A.n = n;                             // cresce sem pressa, larga mais devagar ainda
    const calor = .5 - .5 * Math.cos(Math.PI * this.#t);                  // 0 na flor, 1 no contato, e volta ao início sem emenda
    const poe = (p, x, s) => { p.cancelScheduledValues(t); p.setTargetAtTime(x, t, s); };
    const espaco = t - this.#pingou.em < 1.1 ? .5 : 1;                    // a água pinga: o ar abre espaço
    poe(A.bus.gain, n * espaco, espaco < 1 ? .12 : tau);
    A.bus.gain.setTargetAtTime(0, t + .16, .75);                          // as chamadas pararam: desfaz-se
    poe(A.filtro.frequency, (650 + 1900 * n) * (1.25 - .45 * calor), .4);
    const f = Math.cos(calor * Math.PI / 2), q = Math.sin(calor * Math.PI / 2), balanco = .5 + .22 * Math.sin(t * .9);
    A.cor[0].forEach((g, i) => poe(g.gain, NIVEIS.atmosfera * f * 1.3 * (i ? balanco : 1 - balanco), .35));
    A.cor[1].forEach((g, i) => poe(g.gain, NIVEIS.atmosfera * q * 1.3 * (i ? 1 - balanco : balanco), .35));
    poe(A.vf.frequency, 340 + 700 * n - 120 * calor, .4); poe(A.vento.gain, NIVEIS.vento * (.5 + n), .3);
    // cada mudança renova o prazo; sem novas chamadas, os fios param depois de desfeitos
    if (this.#dado) return;
    clearTimeout(A.fim); A.fim = setTimeout(() => { if (this.#ar === A) this.#calaAr(); }, 5500);
  }
  #calaAr() {
    const A = this.#ar; if (!A) return;
    this.#ar = null; clearTimeout(A.fim); this.#forca = this.#girando = 0;
    const t = this.#ctx.currentTime;
    A.bus.gain.cancelScheduledValues(t); A.bus.gain.setTargetAtTime(0, t, .08);
    for (const s of A.fontes) { try { s.stop(t + .6); } catch { /* já parou */ } }
  }

  /* ---------- a gota ----------
     'entra': pinga e o botão se abre como água que se espalha. 'sai': a água se recolhe e se solta para a flor.
     Chamar no quadro em que a gota toca. Ir e vir no mesmo ponto não metralha:
     sem se afastar 0,12 em t, só soa de novo depois de 2,4 s. */
  gota(lado = 'entra', { forca = 1, x = .5 } = {}) {
    const t = this.#agora(); if (t === null) return;
    if (lado !== 'sai') lado = 'entra';
    const p = this.#pingou;
    if (t - p.em < (Math.max(p.longe, Math.abs(this.#t - p.t)) > .12 ? .55 : 2.4)) return;
    this.#pingou = { em: t, t: this.#t, longe: 0 };
    this.#vivas();
    for (const v of this.#vozes) if (v.solo === 'gota') this.#corta(v, .3); else if (v.t < t && !v.solo) v.g.gain.setTargetAtTime(0, t, .5);   // os outros abrem espaço
    this.#toca(lado, { t, nivel: NIVEIS[lado] * prende(forca, .3, 1), tom: sorte(-.4, .4), pan: (prende(x, 0, 1) - .5) * .8, molha: .34, solo: 'gota' });
    // o vidro floresce atrás da água, já longe
    const notas = lado === 'entra' ? [57, 66] : [64, 76];
    notas.forEach((m, i) => this.#flor(m, { t: t + (lado === 'entra' ? .45 : .80) + i * .16, nivel: NIVEIS.petala * .42, corte: 1500, seco: .15, pan: i ? .5 : -.5 }));
  }

  /* ---------- o que acontece na tela ---------- */
  petala(i) {
    const t = this.#agora(); if (t === null) return;
    i = prende(i | 0, 0, 7);
    if (this.#repetido('p' + i, t, .35)) return;
    const pan = Math.sin(i * Math.PI / 4) * .7, muitas = this.#vozes.filter((v) => t - v.t < 1).length;       // juntas, cada uma recua para o acorde respirar
    const n = NIVEIS.petala / Math.sqrt(1 + muitas);
    this.#flor(PETALAS[i], { t: t + sorte(0, .03), nivel: n, pan, corte: 2300 });
    this.#flor(PETALAS[i] + (PETALAS[i] > 72 ? -12 : 12), { t: t + sorte(.12, .22), nivel: n * .2, pan: -pan, corte: 1900, seco: .1 });
  }
  // as oito acesas: um clarão que se abre e some no horizonte
  completar() {
    const t = this.#agora(); if (t === null || this.#repetido('completar', t, 3)) return;
    [50, 57, 62, 66, 73, 76].forEach((m, i) => this.#flor(m, { t: t + .07 * i, nivel: NIVEIS.clarao * (1 - i * .07), pan: (i % 2 ? 1 : -1) * (.2 + i * .12), corte: 2600, seco: .35 }));
  }
  // uma palavra atravessa a tela: um sopro que passa, de um lado ao outro
  palavra(i = 0) {
    const t = this.#agora(); if (t === null || this.#repetido('palavra' + i, t, .8) || !this.#ruido) return;
    i = prende(i | 0, 0, 2);
    const c = this.#ctx, lado = i % 2 ? -1 : 1, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), d = 1.9;
    s.buffer = this.#ruido; s.loop = true; f.type = 'bandpass'; f.Q.value = .8;
    f.frequency.setValueAtTime(300 + 60 * i, t); f.frequency.exponentialRampToValueAtTime(980 + 160 * i, t + d * .42); f.frequency.exponentialRampToValueAtTime(260, t + d);
    const curva = new Float32Array(48); for (let q = 0; q < 48; q++) curva[q] = NIVEIS.palavra * 1.5 * Math.sin(Math.PI * (q / 47) ** .8) ** 2;
    g.gain.value = 0; g.gain.setValueCurveAtTime(curva, t, d);
    s.connect(f).connect(g); let no = g;
    if (c.createStereoPanner) { no = c.createStereoPanner(); no.pan.setValueAtTime(-.75 * lado, t); no.pan.linearRampToValueAtTime(.75 * lado, t + d); g.connect(no); }
    const m = c.createGain(); m.gain.value = .7; no.connect(this.#g.tudo); no.connect(m).connect(this.#g.sala);
    s.start(t, Math.random() * 2.5); s.stop(t + d + .05);
    const [a, b] = [[57, 64], [62, 69], [66, 73]][i];
    this.#flor(a, { t: t + .12, nivel: NIVEIS.palavra, corte: 1300, pan: [-.6 * lado, .6 * lado, d], seco: .3 });
    this.#flor(b, { t: t + .34, nivel: NIVEIS.palavra * .6, corte: 1500, pan: [-.4 * lado, .8 * lado, d], seco: .2 });
  }
  // a flor nasce; as demais trocas de tela quem conta é jornada() e gota()
  fase(nome) {
    const de = this.#fase; this.#fase = nome;
    const t = this.#agora(); if (nome === de || t === null || t - this.#ligouEm < .3) return;
    if (de === 'carregando' && nome === 'flor') [57, 64, 69, 76].forEach((m, i) => this.#flor(m, { t: t + .15 + .2 * i, nivel: NIVEIS.nasce * (1 - .12 * i), pan: (i % 2 ? .5 : -.5), corte: 2200 }));
    else if (!this.#viaja && nome === 'contato') this.gota('entra');         // sem jornada (movimento reduzido): a troca é direta
    else if (!this.#viaja && de === 'contato') this.gota('sai');
  }

  /* ---------- toque e botão ---------- */
  // x e y de 0 a 1 na tela: o lado é o lado, em cima é um pouco mais agudo
  onda(x = .5, y = .5) {
    const t = this.#agora(); if (t === null || this.#repetido('onda', t, .12)) return;
    x = prende(+x || 0, 0, 1); y = prende(+y || 0, 0, 1);
    this.#toca('pingo', { t, nivel: NIVEIS.pingo, pan: (x * 2 - 1) * .7, tom: (.5 - y) * 6, corte: 2600, molha: .5, seco: 1 });
  }
  hover() {
    const t = this.#agora(); if (t === null || this.#repetido('hover', t, .8)) return;
    this.#flor(62, { t, nivel: NIVEIS.hover, corte: 1200 });
  }
  pressionar() {
    const t = this.#agora(); if (t === null || this.#repetido('press', t, .12)) return;
    this.#toca('aperta', { t, nivel: NIVEIS.aperta, molha: .35, solo: 'aperta' });
  }
  clique() {
    const t = this.#agora(); if (t === null || this.#repetido('clique', t, .3)) return;
    this.#cliqueEm = t;
    for (const v of this.#vozes) if (v.solo === 'aperta') this.#corta(v, .12);
    this.#toca('clique', { t, nivel: NIVEIS.clique, molha: .6, solo: 'clique' });
    this.#flor(69, { t: t + .06, nivel: NIVEIS.petala * .5, corte: 1600, seco: .3 });
  }
  // a ida para o WhatsApp: um sopro que sobe com a gota, a água quando ela entra na flor, e o vidro se abrindo num acorde
  partida(bate = .44) {
    const t = this.#agora(); if (t === null || !this.#ruido) return;
    const b = t + bate, c = this.#ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.#ruido; s.loop = true; f.type = 'bandpass'; f.Q.value = 1.1;
    f.frequency.setValueAtTime(260, t); f.frequency.exponentialRampToValueAtTime(1500, b); f.frequency.exponentialRampToValueAtTime(420, b + .8);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(NIVEIS.palavra * 1.7, b - .03); g.gain.setTargetAtTime(0, b, .22);
    const m = c.createGain(); m.gain.value = .6; s.connect(f).connect(g); g.connect(this.#g.tudo); g.connect(m).connect(this.#g.sala);
    s.start(t, Math.random() * 2); s.stop(b + 1.6);
    this.#pingou = { em: b, t: this.#t, longe: 0 };
    this.#toca('entra', { t: b - .02, nivel: NIVEIS.entra * .8, tom: 2, molha: .45, solo: 'gota' });
    [57, 64, 69, 73, 76].forEach((n, i) => this.#flor(n, { t: b + .02 + .06 * i, nivel: NIVEIS.petala * (.6 - i * .06), pan: (i % 2 ? 1 : -1) * i * .12, corte: 2400, seco: .3 }));
  }
}
