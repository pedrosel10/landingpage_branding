// Cena 3D da página de contato: a flor de vidro com brasa dentro.
// WebGL2 puro. Física em passo fixo de 60 Hz, desenho interpolado.
import { Numeros, CELULAS_FS, NUMEROS_FS } from './cena/numeros.js';
import { CELULAR, COMPUTADOR, SEGREDO } from './obras.js';
import * as S from './cena/shaders.js';
import * as G from './cena/petala.js';
import { enquadrar, leque, quadro, volta, calma, TOCA, SOLTA, RESPINGA, MOMENTOS } from './cena/jornada.js';
import { Governador } from './cena/governador.js';
export { MOMENTOS };
import { pouso } from './cena/saida.js';
import { ultimaGota, nascimento, tombo, desenharAbertura, ASSENTA, BALANCO, DURA, TINTA, ABRE_VS, ABRE_FS } from './cena/abertura.js';

const PASSO = 1 / 60;
const GRAU = Math.PI / 180;
const VOLTA = 270;               // graus somados para acender as oito e dar o clarão
const EMBALO = 0.3;              // quanto do giro por inércia vale para acender pétalas
const MARGEM = 1.05;             // meia largura da região da flor, em raios
const DENSO = 3;                 // densidade máxima: a flor é desenhada no pixel do aparelho
const RAZAO = 1.42;              // região do brilho difuso / região da flor
const APAGADA = 0.34, APAGADA_CEL = 0.41, ACESA = 0.86;
const ONDAS = 4;                 // pulsos ao mesmo tempo
const FAGULHAS = 44;             // faíscas soltas pelo dedo e pelas pétalas
const ORBITA_PONTA = 0.985, NADA = { x: 0, y: 0 }, ORBITA = 0.42, LUZ_NO_FUNDO = 0.28;
const MIOLO = 0.8;               // maior resolução do miolo quando ele é desenhado à parte
const SEGURA = 0.22;             // dedo parado este tempo recolhe as pétalas
const FICA = 5;                  // s que a pintura exclusiva e a luz da flor duram depois de soltar
const ESPERA = 2;                // s que um toque espera pela pintura que ainda não chegou
const GUARDA = 5;                // s que uma pétala tocada fica acesa; tocar outra renova todas
const CONVITE = 4;               // s de flor quieta até uma luz passar de pétala em pétala

const lim = (x, a, b) => (x < a ? a : x > b ? b : x);
const mix = (a, b, k) => a + (b - a) * k;
const janela = (t, a, b) => lim((t - a) / (b - a), 0, 1);
const suave = (x) => x * x * (3 - 2 * x);
// aproximação exponencial que não depende do tamanho do passo
const chega = (v, alvo, tau, dt) => alvo + (v - alvo) * Math.exp(-dt / tau);

// quatérnios [w, x, y, z]: a flor gira livre em qualquer direção, sem ângulo que trave
const qMul = (a, b) => [
  a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
  a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]];
const qNorma = (q) => { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; };
// giro em graus em torno de um vetor (o comprimento é o ângulo)
const qGiro = (x, y, z) => { const g = Math.hypot(x, y, z); if (g < 1e-7) return [1, 0, 0, 0]; const m = g * GRAU / 2, k = Math.sin(m) / g; return [Math.cos(m), x * k, y * k, z * k]; };
const qMix = (a, b, k) => { const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1; return qNorma([0, 1, 2, 3].map((i) => mix(a[i], b[i] * s, k))); };
const qFrente = (q) => [2 * (q[1] * q[3] + q[0] * q[2]), 2 * (q[2] * q[3] - q[0] * q[1]), 1 - 2 * (q[1] * q[1] + q[2] * q[2])];   // para onde a face aponta

function bezier(x1, y1, x2, y2) {
  const f = (a, b, t) => { const u = 1 - t; return 3 * u * u * t * a + 3 * u * t * t * b + t * t * t; };
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let a = 0, b = 1, t = x;
    for (let i = 0; i < 22; i++) { if (f(x1, x2, t) < x) a = t; else b = t; t = (a + b) / 2; }
    return f(y1, y2, t);
  };
}
const entra = bezier(0.16, 1, 0.3, 1);
const desliza = bezier(0.65, 0, 0.35, 1);

// Parâmetros de cada fase. Toda transição parte de onde a cena está, nunca de um valor fixo.
const ALVOS = {
  carregando: { k: 0, abre: 0, luz: 1, anc: 0, faixa: 0, fundo: 0, poeira: 0, borda: 0, enche: 0, pousa: 0, volume: 0 },
  flor: { k: 0, abre: 0, luz: 1, anc: 0, faixa: 0, fundo: 1, poeira: 1, borda: 1, enche: 1, pousa: 1, volume: 1 },
};
const DA_JORNADA = ['k', 'abre', 'luz', 'anc', 'faixa'], DO_NASCER = ['enche', 'borda', 'volume', 'pousa', 'fundo', 'poeira'];

export class Cena {
  constructor(canvas, { reduzido = false, aoGirar, aoCompletar, aoPetala, aoToque, aoSegurar, aoDuplo } = {}) {
    this.canvas = canvas;
    this.reduzido = reduzido;
    this.aoGirar = aoGirar || (() => {});
    this.aoCompletar = aoCompletar || (() => {});
    this.aoPetala = aoPetala || (() => {});
    this.aoSegurar = aoSegurar || (() => {});
    this.aoDuplo = aoDuplo || (() => {});
    this.aoToque = aoToque || (() => {});

    this.toque = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);
    this.W = 0; this.H = 0; this.HC = 0; this.dpr = 1;      // H enquadra; HC é a altura pintada, com sobra embaixo
    this.tempo = 0; this.resto = 0; this.ultimo = 0;
    this.nome = 'carregando'; this.tr = null;
    this.P = { ...ALVOS.carregando };
    this.gotaCss = null; this.nasc = null; this.tomba = null; this.S = null; this.clareia = 1;   // abertura: a última gota do carregamento, a flor nascendo, o fundo chegando depois dela
    this.veu = 0;

    // rotação: Q é a orientação livre; wx e wy a velocidade em graus/s em torno dos eixos da tela
    this.Q = [1, 0, 0, 0]; this.wx = 0; this.wy = 0; this.rolo = 0;
    // o que balança por cima dela e volta sozinho: batida da onda (graus) e sopro (tamanho)
    this.incl = 0; this.vincl = 0; this.desv = 0; this.vdesv = 0; this.sopro = 0; this.vsopro = 0;
    this.bal = 0; this.faseBal = 0; this.puxaX = 0; this.puxaY = 0; this.pend = 0;
    // jornada: t sem limite, v em trechos por segundo, E o quadro puro daquele t
    this.t = 0; this.v = 0; this.vt = 0; this.auto = null; this.E = quadro(0);
    // gestos por cima dela: pétalas que se recolhem, giram no próprio eixo e se afastam
    this.mexe = 0;      // 0 parada, 1 em movimento: quanto o miolo do vidro pode ceder
    this.dobra = 0; this.vdobra = 0; this.pirueta = 0; this.onda = 0; this.sepL = 0; this.pingos = []; this.toqueAntes = null; this.festa = 0;
    this.tilt = { x: 0, y: 0, ax: 0, ay: 0 };
    this.cauda = { x: 0, y: 0, f: 0 }; this.fag = []; this.proxFag = 0; this.solte = 0;
    this.ocioso = 0;
    this.antes = null; this.agora = null;
    this.soma = 0; this.parado = 0; this.apaga = 0; this.acesas = 0; this.completou = false; this.ultimoP = -1;
    this.pet = Array.from({ length: 8 }, () => ({ calor: APAGADA, faisca: 0, toque: 0, fica: 0 }));
    this.jaTocou = false; this.sob = -1; this.proxSob = 0;      // já descobriu que as pétalas respondem? e a pétala sob o mouse
    this.alvoFoco = 0; this.vfoco = 0;
    this.pulsos = []; this.fila = []; this.numeros = new Numeros([CELULAR, COMPUTADOR]);
    this.gota = null;
    this.cursor = { x: 0, y: 0, fx: 0, fy: 0, forca: 0, alvo: 0 };
    this.arr = null;
    this.anc = null; this.faixaRect = null;
    this.pose = null;

    // resolução: 1 = um ponto da flor por pixel do aparelho. Tela comum (densidade 1) superamostra, há folga de sobra
    const comum = (window.devicePixelRatio || 1) < 1.5 && !this.toque;
    this.gov = new Governador(comum ? [[2, 5], [1.5, 4], [1.2, 4], [1, 3]] : [[1, 4], [1, 3], [0.85, 3], [0.72, 3]], comum ? 1 : 0);
    this.escMax = comum ? 2 : 1;
    this.fps = 60;

    this.pausada = false; this.perdido = false; this.morta = false; this.rodando = 0; this.pronta = false;
    this.manual = false;
    this.uni = {
      M: new Float32Array(9), eixos: new Float32Array(72), ordem: new Int32Array(8), pet: new Float32Array(16), pulsoF: new Float32Array(4 * ONDAS), pulsoB: new Float32Array(4 * ONDAS),
    };
    this._laco = this._laco.bind(this);
    window.__cena = this;
  }

  /* ================= ciclo de vida ================= */

  async iniciar() {
    const op = { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', premultipliedAlpha: true };
    const gl = this.canvas.getContext('webgl2', op);
    if (!gl) throw new Error('WebGL2 indisponível');
    this.gl = gl;
    this.canvas.style.opacity = 0;        // monta e aquece escondido: até a flor nascer, quem está na tela é a #gota da página
    this._ouvir();
    this._medir(true);
    await this._montar();
    if (this.morta) return;
    this.pronta = true;
    const q = new URLSearchParams(location.search).get('fase');
    if (q === 'flor' || q === 'contato') this._pular(q);
    else if (this.pedido) { const p = this.pedido; this.pedido = null; this.fase(p.nome, p.op).then(p.ok); }
  }

  async _montar() {
    const gl = this.gl;
    const ext = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
    this.tipo = ext ? { i: gl.RGBA16F, t: gl.HALF_FLOAT } : { i: gl.RGBA8, t: gl.UNSIGNED_BYTE };
    this.par = gl.getExtension('KHR_parallel_shader_compile');
    this.cron = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.consultas = []; this.tex = {}; this.prog_ = {};
    this.vazio = gl.createVertexArray();
    this.fboM = gl.createFramebuffer(); this.prof = null; this.brilhou = false;
    gl.disable(gl.DITHER);

    // tudo isto acontece com o canvas escondido, enquanto a gota pinga: um trabalho por vez, com folga entre eles
    await this._compilar({
      abre: [ABRE_VS, ABRE_FS], gota: [S.GOTA_VS, S.GOTA_FS], flor: [G.PETALA_VS, G.PETALA_FS], borda: [G.PETALA_VS, G.BORDA_FS], fundo: [S.TELA_VS, S.FUNDO_FS], final: [S.TELA_VS, S.FINAL_FS],
      claro: [S.TELA_VS, S.CLARO_FS], borra: [S.TELA_VS, S.BORRA_FS], poeira: [S.POEIRA_VS, S.POEIRA_FS], celulas: [S.TELA_VS, CELULAS_FS], numeros: [S.TELA_VS, NUMEROS_FS.replace('ATRAS', '.76')],
    });
    if (this.morta || this.perdido) return;
    this._poeiraGpu(); this._cascoGpu(); this.numeros.gpu(gl);
    await this._folga();
    if (this.morta || this.perdido) return;
    this._alocar();
    await this._folga();
    if (this.morta || this.perdido) return;
    await this._aquecer();
    if (this.morta || this.perdido) return;
    this.vidroPronto = true;
    this._ligar(); this._desenhar(1);
    await this._folga();        // só aparece com a noite já pintada: a mesma cor da página, ninguém vê a troca
    this.canvas.style.opacity = '';
  }

  async _compilar(lista) {
    const gl = this.gl, feitos = [];
    for (const nome in lista) {
      if (!this.par && feitos.length) await new Promise((r) => setTimeout(r, 16));      // sem compilação paralela, um por quadro
      if (this.morta || gl.isContextLost()) return;
      const p = gl.createProgram(), sh = [];
      [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER].forEach((t, i) => {
        const s = gl.createShader(t); gl.shaderSource(s, lista[nome][i]); gl.compileShader(s); gl.attachShader(p, s); sh.push(s);
      });
      gl.linkProgram(p); feitos.push({ nome, p, sh });
    }
    for (const f of feitos) {
      if (this.par) {
        while (!gl.isContextLost() && !gl.getProgramParameter(f.p, this.par.COMPLETION_STATUS_KHR)) await new Promise((r) => setTimeout(r, 12));
      } else await new Promise((r) => setTimeout(r, 0));
      if (gl.isContextLost()) return;
      if (!gl.getProgramParameter(f.p, gl.LINK_STATUS)) {
        const log = f.sh.map((s) => gl.getShaderInfoLog(s)).join('\n') + gl.getProgramInfoLog(f.p);
        throw new Error('Shader "' + f.nome + '" não compilou: ' + log);
      }
      f.sh.forEach((s) => gl.deleteShader(s));
      const u = {}, n = gl.getProgramParameter(f.p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) { const nome = gl.getActiveUniform(f.p, i).name; u[nome.replace('[0]', '')] = gl.getUniformLocation(f.p, nome); }
      this.prog_[f.nome] = { p: f.p, u };
    }
  }

  // O primeiro desenho com um shader novo engasga, e o Safari monta o pipeline na primeira vez que usa cada estado: tudo é
  // desenhado uma vez aqui, escondido. Primeiro minúsculo, um por quadro; no fim, a própria transformação em tamanho real.
  _folga() { return new Promise((ok) => { let foi = false; const vai = () => { if (!foi) { foi = true; ok(); } }; requestAnimationFrame(() => requestAnimationFrame(vai)); setTimeout(vai, 120); }); }      // dois quadros de respiro
  async _aquecer() {
    const gl = this.gl, soma = () => { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR); };
    const o = { ax: 9, ay: 9, bx: 12, by: 12, ra: 2, rb: 2, f: 0.01 }, P = this.P, rolo = this.rolo;
    const em = (t) => { const n = this.nasc = nascimento(t); this.P = { ...ALVOS.flor, volume: n.volume, pousa: n.pousa, fundo: 0 }; this.rolo = n.giro; this.antes = this.agora = null; };
    for (const passo of [
      () => this._desenharFundo(), () => this._desenharFlor(0.02), () => this._miolo(0.02), () => this._desenharFlor(0.02, 0.02), () => this._desenharBrilho(true), () => this._desenharFinal(),
      () => { this._celulas(); this._alvo(null, this.canvas.width, this.canvas.height); soma(); this._desenharNumeros(0.01); if (this.graos.length) this._desenharPoeira(); this._desenharGota(o); gl.disable(gl.BLEND); },
      () => desenharAbertura(gl, this.prog_.abre, { W: this.W, H: this.HC, dpr: this.dpr, cx: 50, cy: 50, R: 40, D: 5, M: this.uni.M, grao: 0 }, 0.3),
      ...[0.6, 1.1, 1.3, 1.6].map((t) => () => { em(t); this._atualizarUniformes(1); this._desenharFundo(); this._desenharFlor(); this._desenharBrilho(true); this._desenharFinal(); }),
    ]) {
      this._atualizarUniformes(1); this._alvo(null, this.canvas.width, this.canvas.height); gl.bindVertexArray(this.vazio); passo();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.SCISSOR_TEST); gl.flush();
      this.nasc = null; this.P = P; this.rolo = rolo; this.antes = this.agora = null;
      await this._folga();
      if (this.morta || this.perdido || gl.isContextLost()) return;
    }
  }

  destruir() {
    this.morta = true; this._desligar();
    (this.ouvintes || []).forEach((f) => f());
    if (this.obs) this.obs.disconnect();
    const gl = this.gl;
    if (gl && !gl.isContextLost()) {
      for (const n in this.prog_) gl.deleteProgram(this.prog_[n].p);
      for (const n in this.tex) { gl.deleteTexture(this.tex[n].t); if (this.tex[n].f) gl.deleteFramebuffer(this.tex[n].f); }
      this.numeros.soltar(); gl.deleteFramebuffer(this.fboM); if (this.prof) gl.deleteRenderbuffer(this.prof.r); gl.deleteVertexArray(this.vazio);
      if (this.vaoC) { gl.deleteVertexArray(this.vaoC); gl.deleteBuffer(this.bufC); }
      if (this.vaoP) { gl.deleteVertexArray(this.vaoP); gl.deleteBuffer(this.bufP); gl.deleteBuffer(this.bufZ); }
    }
    if (window.__cena === this) window.__cena = null;
  }

  pausar() { this.pausada = true; this._desligar(); }
  retomar() { this.pausada = false; this._ligar(); }
  _ligar() {
    if (this.rodando || this.pausada || this.perdido || this.morta || this.manual || document.hidden || !this.prog_ || !this.prog_.abre) return;
    this.ultimo = 0; this.rodando = requestAnimationFrame(this._laco);
  }
  _desligar() { cancelAnimationFrame(this.rodando); this.rodando = 0; }

  _laco(agora) {
    this.rodando = requestAnimationFrame(this._laco);
    const passou = agora - this.ultimo;
    // celular: tela de 120 Hz desenha a 60; parado há alguns segundos, a 30. A física não muda, só o gasto
    const economia = this.toque && this.ocioso > 5;
    if (this.toque && this.ultimo && passou < (economia ? 28 : 9.5)) return;
    let dt = this.ultimo ? passou / 1000 : 0;
    this.ultimo = agora;
    if (economia) this.gov.zerar(); else if (dt) this._governar(dt);
    dt = Math.min(dt || PASSO, 0.1);       // aba que ficou lenta não dá pulo
    this.resto += dt;
    while (this.resto >= PASSO) { this._passo(PASSO); this.resto -= PASSO; }
    this._desenhar(this.resto / PASSO);
  }
  _acordar() { this.ocioso = 0; }

  /* ================= interface ================= */

  fase(nome, { duracao } = {}) {
    if (!ALVOS[nome] && nome !== 'contato') return Promise.reject(new Error('Fase desconhecida: ' + nome));
    if (!this.pronta) return new Promise((ok) => { if (this.pedido) this.pedido.ok(); this.pedido = { nome, op: { duracao }, ok }; });
    this._acordar();
    if (duracao === 0) { this._pular(nome); return Promise.resolve(); }
    if (this.nome !== 'carregando' && nome !== 'carregando' && !this.reduzido) {
      // de uma parada à outra: a mesma jornada, sozinha, até a mais próxima
      const par = nome === 'contato' ? 1 : 0, perto = Math.round((this.t - par) / 2) * 2 + par;
      return this._ir(Math.abs(this.t - perto) < 1e-6 ? this.t : perto, duracao);
    }
    if (nome === 'carregando') { this._pular(nome); return Promise.resolve(); }
    if (this.nome === nome) return this.tr ? this.tr.promessa : Promise.resolve();
    if (this.tr) this.tr.ok();            // interrompida: quem esperava segue a vida
    const abre = this.nome === 'carregando', tr = { t: 0, vel: 1, pressa: 1, abre, caiu: false };
    tr.dur = duracao || (this.reduzido ? abre ? 0.9 : 0.3 : DURA);
    if (abre && !this.manual) this.gotaCss = ultimaGota(document.getElementById('gota'));
    this.nome = nome;
    tr.promessa = new Promise((ok) => { tr.ok = ok; });
    this.tr = tr; this.gota = null; this._zerar();
    this._cursorCss();
    if (nome === 'contato' && !this.reduzido) { this.nome = 'flor'; return this._ir(1); }
    return tr.promessa;
  }
  _ir(para, dur) {
    if (this.auto) this.auto.ok();
    const a = this.auto = { de: this.t, para, x: 0, dur: dur || Math.max(0.5, 1.6 * Math.abs(para - this.t)) };
    return new Promise((ok) => { a.ok = ok; });
  }

  /* A posição na jornada: 0 flor, 1 contato, 2 flor de novo, sem limite nos dois sentidos. Chame a cada quadro. */
  jornada(t) {
    if (!this.pronta || this.nome === 'carregando' || !Number.isFinite(t)) return;
    if (this.auto) { this.auto.ok(); this.auto = null; }
    if (t !== this.t) this._acordar();
    if (this.reduzido) { const n = Math.round(t) & 1 ? 'contato' : 'flor'; if (n !== this.nome) this.fase(n); return; }
    this.t = t;
  }
  // assentou numa parada
  repouso(nome) { if (this.reduzido) this.fase(nome); }
  // onde está dentro da volta, 0 a 2
  get u() { return volta(this.t); }

  foco(v) { v = lim(v, 0, 1); if (v !== this.alvoFoco) this._acordar(); this.alvoFoco = v; }

  /* A ida para o WhatsApp e a volta: recebe o estado da flor (cena/saida.js), ou null quando tudo voltou ao lugar.
     Devolve o miolo da flor, em px css, para a interface pôr ali a gota que era o botão. Em S.x e S.y, o centro da luz verde. */
  partida(S) {
    if (!this.pose) return null;
    if (!S && this.S) this.rolo += this.S.rolo;      // o giro fica na flor: nada muda de um quadro para o outro
    this.S = S; this._acordar();
    const c = this._ondeSaida();
    return { x: c.cx, y: c.cy, R: c.R };
  }
  // a gota entrou na flor
  impacto() {
    const c = this._ondeSaida();
    this.fila.push({ x: c.cx, y: c.cy, t: 0, f: 1.5, fim: 0, bateu: true });
    this.pet.forEach((p) => { p.faisca = 1; p.toque = 1; });
    for (let i = 0; i < 40; i++) { const a = Math.random() * 6.283, v = 120 + 300 * Math.random(); this._fagulha(c.cx + Math.cos(a) * 14, c.cy + Math.sin(a) * 14, Math.cos(a) * v, Math.sin(a) * v, 0.6 + 0.8 * Math.random(), 1.2 + 2.4 * Math.random()); }
  }
  _ondeSaida() {
    const p = this.pose, S = this.S; if (!S) return p;
    const q = pouso(this.W, this.H), R = mix(p.R, q.R, S.vai) * S.esc;
    return { cx: mix(p.cx, q.cx, S.vai), cy: mix(p.cy, q.cy, S.vai) - S.pulo * R, R };
  }

  // onda de luz a partir de um ponto: anel, dobra das estrias, poeira empurrada e a flor balança
  pulso(x, y, forca = 1) {
    this._acordar();
    if (this.reduzido) return;
    const u = this.ultPulso, agora = performance.now();
    if (u && !this.manual && agora - u.t < 90 && Math.hypot(x - u.x, y - u.y) < 14) return;   // a cena e a interface viram o mesmo toque
    this.ultPulso = { x, y, t: agora };
    this.fila.push({ x, y, t: 0, f: lim(forca, 0, 1.5), fim: 0, bateu: false });
    if (this.fila.length > ONDAS) this.fila.shift();
  }

  // pétala (0 a 7) sob um ponto da janela, ou -1. Tem folga para o dedo
  petalaEm(x, y) {
    if (!this.pose || this.P.enche < 0.85) return -1;
    const f = this.agora || this._foto(), m = this._matriz(f), D = f.D;
    let dx = (x - f.cx) / f.R, dy = (f.cy - y) / f.R, dz = -D;
    if (Math.hypot(dx, dy) > 1.3) return -1;
    const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
    const e = this._eixos(f, m), meia = f.meia;
    let menor = (this.toque ? 12 : 4) / f.R, perto = 99, qual = -1;
    for (let k = 0; k < 8; k++) {
      const j = k * 9, o = [e[j + 6] * D, e[j + 7] * D - (f.sep || 0), e[j + 8] * D], d = [0, 1, 2].map((l) => e[j + l] * dx + e[j + 3 + l] * dy + e[j + 6 + l] * dz);
      let t = D - 1.5, h = 9;
      for (let i = 0; i < 40 && t < D + 1.5; i++) {
        h = G.forma(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t, meia);
        if (h < 0.002) break;
        if (h < menor && t < perto + 0.3) { menor = h; qual = k; }
        t += Math.max(h, 0.006);
      }
      if (h < 0.002 && t < perto) { perto = t; menor = 0; qual = k; }
    }
    return qual;
  }
  // clarão numa pétala, que segue acesa um tempo. Tocar as oito dá o mesmo clarão de girar a flor inteira
  tocarPetala(i) {
    const p = this.pet[i];
    if (!p) return;
    this._acordar(); p.toque = 1; if (!this.reduzido) p.faisca = 1;
    this.jaTocou = true;
    if (this.nome !== 'flor') return;
    p.fica = 1;
    this.pet.filter((q) => q.fica > 0).forEach((q, n) => { q.fica = GUARDA + n * 0.18; });      // apagam uma a uma
  }

  /* Tamanho da tela, em px: l largura, a altura de referência (enquadra tudo), aMax altura pintada, com a sobra de baixo.
     A barra do navegador que encolhe e volta não muda nada aqui: no celular, só outra largura refaz o quadro. */
  tela({ l, a, aMax } = {}) {
    if (!(l > 0) || !(a > 0)) return;
    this.vista = { l, a, aMax: Math.max(a, aMax || a) };
    this.mudou = true;
  }

  // inclinação do aparelho, -1 a 1 em cada eixo
  inclinar(x, y) {
    const t = this.tilt; x = lim(x || 0, -1, 1); y = lim(y || 0, -1, 1);
    if (Math.hypot(x - t.ax, y - t.ay) > 0.12) this._acordar();
    t.ax = x; t.ay = y;
  }

  _zerar(luz) { this.soma = 0; this.acesas = 0; this.completou = false; this.festa = 0; this.parado = 0; this.wx = this.wy = 0; this.pend = 0; if (!luz) this.pet.forEach((p) => { p.fica = 0; }); this._avisar(); }

  // r: o disco do botão. teto: onde começa o texto; a flor do contato fica inteira acima dele
  ancora(r, teto) {
    if (!r) { this.anc = null; return; }
    this.anc = { x: r.left + r.width / 2, y: r.top + r.height / 2, topo: r.top, teto };
  }

  // retângulo do texto grande que está na tela, palavra ou nome: ali a cena nunca passa do que dá 7:1. null: nenhum
  faixa(r) {
    if (!r) return;                      // sem texto, a força já vem em zero da jornada; o último lugar fica guardado
    const n = { y: r.top + r.height / 2, h: r.height / 2, x0: r.left, x1: r.left + r.width }, f = this.faixaRect;
    if (!f || !(this.P.faixa > 0.01)) { this.faixaRect = n; this.faixaAlvo = null; } else { f.y = n.y; this.faixaAlvo = n; }
  }

  get estado() {
    const f = qFrente(this.Q);
    return {
      fps: Math.round(this.fps), escala: +this.gov.nivel[0].toFixed(2), nivel: this.gov.i, fase: this.nome, t: +this.t.toFixed(4),
      velocidade: Math.round(Math.hypot(this.wx, this.wy) + Math.abs(this.v) * 270),      // graus por segundo
      rotacao: { yaw: +(Math.atan2(f[0], f[2]) / GRAU).toFixed(1), inclinacao: +(Math.asin(lim(-f[1], -1, 1)) / GRAU).toFixed(1), rolo: +this.rolo.toFixed(1), soma: +this.soma.toFixed(1), acesas: this.acesas },
      gpu: +this.gov.gpu.toFixed(2), transicao: this.tr ? +this.tr.t.toFixed(2) : null,
      economia: this.toque && this.ocioso > 5, reduzido: this.reduzido,
    };
  }

  // teste: para o relógio, avança o tempo pedido em passos fixos e desenha
  simular(seg = 0) {
    this.manual = true; this._desligar();
    for (let n = Math.round(seg * 60); n > 0; n--) this._passo(PASSO);
    this._desenhar(1);
    return this.estado;
  }
  soltarRelogio() { this.manual = false; this._ligar(); }
  // teste: custo médio de um quadro em ms, forçando a GPU a terminar
  medir(n = 20) {
    const gl = this.gl, px = new Uint8Array(4), fim = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    this._desenhar(1); fim();
    const t = performance.now();
    for (let i = 0; i < n; i++) { this._desenhar(1); fim(); }
    return +((performance.now() - t) / n).toFixed(2);
  }

  // vai direto ao estado final da fase, sem transição
  _pular(nome) {
    const carregando = nome === 'carregando';
    if (this.auto) { this.auto.ok(); this.auto = null; }
    if (this.tr) this.tr.ok();
    this.nome = nome; this.tr = null; this.t = this.vt = nome === 'contato' ? 1 : 0; this.v = 0;
    this.E = quadro(this.t); this.P = { ...ALVOS[carregando ? nome : 'flor'] };
    if (!carregando) this._daJornada(true);
    this.S = null; this.nasc = null; this.tomba = null; this.veu = 0; this.clareia = 1; if (this.gotaCss) this.gotaCss.sumir(); this.gotaCss = null;
    this.rolo = nome === 'flor' ? 70 : 0; this.Q = [1, 0, 0, 0];
    this.wx = this.wy = this.incl = this.vincl = this.desv = this.vdesv = this.sopro = this.vsopro = this.pend = this.puxaX = this.puxaY = 0;
    this.dobra = this.vdobra = this.pirueta = this.onda = this.sepL = this.festa = 0;
    this.soma = this.acesas = this.parado = 0; this.completou = false; this.gota = null; this.pulsos = []; this.fila = []; this.fag = []; this.proxFag = 0; this.solte = 0; this.cauda.f = 0;
    this.pet.forEach((p, i) => { p.calor = this._apagada(); p.faisca = p.toque = 0; });
    this.bal = 1; this.antes = this.agora = null; this.assinatura = '';
    this._poses(true); this._avisar(); this._cursorCss();
  }
  // o quadro puro vira parâmetro da cena; enquanto a flor nasce da abertura, quem manda no vidro é ela
  _daJornada(tudo) {
    for (const n of DA_JORNADA) this.P[n] = this.E[n];
    if (tudo) for (const n of DO_NASCER) this.P[n] = this.E[n];
  }

  /* ================= física, 60 Hz ================= */

  _passo(dt) {
    this.tempo += dt;
    this._andar(dt);
    const m = this.reduzido ? 0 : Math.max(janela(Math.abs(this.v), 0.04, 0.35), janela(Math.hypot(this.wx, this.wy), 60, 260), this.tr || this.auto || this.S && this.S.mexe ? 1 : 0, this.pirueta > 0 ? 0.8 : 0, this.nome === 'carregando' ? 0 : 0.7 * (1 - calma(volta(this.t))));      // no meio do caminho, mesmo com o dedo parado
    this.mexe = chega(this.mexe, m, m > this.mexe ? 0.04 : 0.13, dt);
    if (this.faixaAlvo) for (const n of ['h', 'x0', 'x1']) this.faixaRect[n] = chega(this.faixaRect[n], this.faixaAlvo[n], 0.05, dt);     // de uma palavra à outra, desliza
    this._poses(false, dt);
    if (this.reduzido) this._transicaoReduzida(dt); else this._transicao(dt);
    if (this.nome !== 'carregando') this._daJornada(!this.tr);
    if (this.clareia < 1) { this.clareia = Math.min(1, this.clareia + dt / 0.75); const f = suave(this.clareia); this.P.fundo *= f; this.P.poeira *= f; }      // o fundo só chega com a flor pronta
    this._girar(dt);
    this._contar(dt);
    this._ondas(dt);
    this._calor(dt); this._recolherPintura(dt); this.numeros.passo(dt); if (this.numeros.andando) this.ocioso = Math.min(this.ocioso, 3);
    const c = this.cursor, t = this.tilt;
    c.fx = chega(c.fx, c.x, 0.09, dt); c.fy = chega(c.fy, c.y, 0.09, dt);   // cerca de 180 ms até assentar
    c.forca = chega(c.forca, c.alvo, 0.25, dt);
    t.x = chega(t.x, t.ax, 0.16, dt); t.y = chega(t.y, t.ay, 0.16, dt);
    this.vfoco = chega(this.vfoco, this.alvoFoco, 0.12, dt);
    if (!this.reduzido) { this._rastro(dt); this._soprar(dt); }
    this.ocioso = this.S || this.tr || this.auto || Math.abs(this.v) > 0.002 || this.arr || this.pulsos.length || this.nome === 'carregando' || Math.hypot(this.wx, this.wy) > 12 ? 0 : this.ocioso + dt;
    this.antes = this.agora || this._foto();
    this.agora = this._foto();
    this._gota();
  }

  _andar(dt) {
    const a = this.auto, t0 = this.vt;
    if (a) {
      a.x = Math.min(1, a.x + dt / a.dur); this.t = a.x >= 1 ? a.para : mix(a.de, a.para, suave(a.x));
      if (a.x >= 1) { this.auto = null; a.ok(); }
    }
    this.v = chega(this.v, (this.t - t0) / dt, 0.06, dt); if (Math.abs(this.v) < 1e-4) this.v = 0;
    this.vt = this.t;
    this.E = quadro(volta(this.t));
    if (this.reduzido || this.nome === 'carregando') return;
    this._parada();
  }
  _parada() {
    const nome = Math.round(this.t) & 1 ? 'contato' : 'flor';
    if (nome !== this.nome) { this.nome = nome; this._zerar(); this._cursorCss(); }
  }

  // posição, tamanho e orientação completa neste instante
  _foto() {
    const p = this._ondeSaida(), P = this.P, E = this.E, S = this.S, fica = S ? 1 - S.vai : 1, red = this.reduzido, n = this.nasc, so = n ? n.solto : this.nome === 'carregando' || this.tr ? 0 : fica, t = { x: this.tilt.x * so, y: this.tilt.y * so };     // o mouse só mexe nela depois de pronta
    const sb = n ? 1 : this.nome === 'carregando' || this.tr ? 0 : 1;      // o balanço não para nem a caminho do WhatsApp
    const bal = red ? -18 * P.pousa * (1 - P.k) : this.bal * this._ampBal() * Math.sin(this.faseBal) * sb, tb = n ? n.tombo : this.tomba !== null ? tombo(this.tomba) : NADA;
    const orb = red ? 0 : this.bal * this._ampBal() * ORBITA * Math.cos(this.faseBal) * sb;      // o balanço é uma órbita: num eixo ele vira quando no outro está no meio, e a flor nunca para
    const incl = orb - 14 * P.pousa * mix(1, 0.72, P.k) * (0.25 + 0.75 * fica) + this.incl + 6 * this.vfoco * P.k + (red ? 0 : t.y * 9) + tb.x;
    const yaw = bal + this.desv + (red ? 0 : t.x * 12) + tb.y;
    const o = qMul(qMul(qGiro(incl, 0, 0), qGiro(0, yaw, 0)), qMul(this.Q, qGiro(0, 0, -this.rolo - E.rolo - (S ? S.rolo : 0) - 90 * Math.floor(this.t / 2))));   // rolo positivo = sentido horário
    const R = p.R * E.zoom * (n ? n.zoom : 1) * (1 - this.sopro - 0.0016 * Math.max(0, this.dobra)), cy = p.cy - E.fy * R;
    // dobrar junta as bases: o vidro afina e cada pétala se afasta do eixo o bastante para a parede de dentro não entrar na vizinha
    const fecha = lim(this.dobra + (S ? S.fecha : 0), -40, 72), meia = mix(G.FINO, G.GROSSO, P.volume * (1 - 0.5 * Math.min(1, Math.abs(fecha) / 54))), vao = meia * (Math.hypot(Math.tan(fecha * GRAU), 0.12) - 0.12) * 1.08;
    return {      // lado e rola não têm limite: assim a volta seguinte emenda sem desandar
      cx: p.cx + (red ? 0 : t.x * 7), cy: cy + (red ? 0 : t.y * 6), R, o,
      D: 1 / mix(1 / this._dist(p.R), 1 / 2.45, E.perto), sep: Math.max(E.sep + (S ? S.sep : 0), vao) + this.sepL, meia, tt: this.t, casa: Math.round(this.rolo / 45), onda: this.onda, fecha, rola: this.t,
    };
  }
  _ampBal() { return mix(18, 8, this.P.k); }
  _apagada() { return this.W < 700 ? APAGADA_CEL : APAGADA; }

  // idade, fila e efeito das ondas na flor
  _ondas(dt) {
    const v = this.pulsos;
    for (const p of v) { p.t += dt; if (p.sai) p.fim += dt / 0.07; }
    if (this.fila.length) {
      if (v.length >= ONDAS && !v.some((p) => p.sai)) v[0].sai = true;        // a mais velha cede o lugar, sem sumir de um quadro para o outro
      if (v.length < ONDAS || v.some((p) => p.fim >= 1)) { const i = v.findIndex((p) => p.fim >= 1); if (i >= 0) v.splice(i, 1); v.push(this.fila.shift()); }
    }
    if (v.length) this.pulsos = v.filter((p) => p.t < 1.05 && p.fim < 1);
    const q = this.pose;
    for (const p of this.pulsos) {
      if (p.bateu || !q || this.P.enche < 0.85) continue;
      const x = (p.x - q.cx) / q.R, y = (q.cy - p.y) / q.R, d = Math.hypot(x, y);
      if (p.t < Math.min(0.3, Math.max(0, d - 0.9) * q.R / 1100)) continue;   // a flor só sente quando a frente chega
      p.bateu = true;
      const forca = p.f * Math.exp(-Math.pow(Math.max(0, d - 0.9) / 1.5, 2)) * mix(1, 0.75, this.P.k), n = Math.max(1, d);
      this.vincl = lim(this.vincl - y / n * 190 * forca, -300, 300); this.vdesv = lim(this.vdesv + x / n * 190 * forca, -300, 300);
      this.vsopro = lim(this.vsopro + 0.62 * forca * Math.exp(-d * d * 0.8), -1, 1);
    }
    this.vincl += (-52 * this.incl - 6.4 * this.vincl) * dt; this.incl += this.vincl * dt;
    this.vdesv += (-52 * this.desv - 6.4 * this.vdesv) * dt; this.desv += this.vdesv * dt;
    this.vsopro += (-150 * this.sopro - 11 * this.vsopro) * dt; this.sopro += this.vsopro * dt;
    // dedo encostado: as pétalas cedem um pouco já no primeiro quadro; parado, recolhem-se; solto, abrem e passam do ponto
    const a = this.arr, preso = a && a.segura;
    if (a && !a.girando && !a.rola && this._viva()) { a.dur += dt; if (!a.segura && a.dur > SEGURA && !this.reduzido) { a.segura = true; this.aoSegurar(true); } }
    const alvo = this.reduzido ? 0 : preso ? 54 : a && !a.rola && !a.girando ? 5 : 0, w = preso ? 8.5 : 11.5, z = preso ? 0.85 : a ? 1 : 0.30;
    this.vdobra += (w * w * (alvo - this.dobra) - 2 * z * w * this.vdobra) * dt; this.dobra += this.vdobra * dt;
    if (this.pirueta > 0) {
      this.pirueta = Math.max(0, this.pirueta - dt / 1.05);
      const x = 1 - this.pirueta; this.onda = this.pirueta ? x : 0; this.sepL = 0.22 * Math.pow(Math.sin(Math.PI * x), 1.4);
    }
  }

  // luz que segue o dedo e a poeira que ele solta
  _rastro(dt) {
    const c = this.cauda, a = this.arr, vivo = a && (a.girando || a.rola);
    if (c.f < 0.01 && vivo) { c.x = a.x; c.y = a.y; }
    c.f = chega(c.f, vivo ? (a.rola ? 0.32 : 1) : 0, vivo ? 0.10 : 0.26, dt);      // rolando, a luz do dedo só acompanha
    if (vivo) {
      const dx = a.x - c.x, dy = a.y - c.y;
      this.solte += Math.hypot(a.x - (a.fx ?? a.x), a.y - (a.fy ?? a.y)); a.fx = a.x; a.fy = a.y;
      c.x = chega(c.x, a.x, 0.13, dt); c.y = chega(c.y, a.y, 0.13, dt);
      for (let n = 0; this.solte > 16 && n < 3; n++) {
        this.solte -= 16;
        const s = Math.random, g = s() * 6.283, k = 14 + 34 * s();
        this._fagulha(a.x + (s() - 0.5) * 16, a.y + (s() - 0.5) * 16, dx * 1.5 + Math.cos(g) * k, dy * 1.5 + Math.sin(g) * k, 0.7 + 0.7 * s(), 1 + 2 * s());
        if (a.girando && Math.hypot(this.wx, this.wy) > 260) this._soltarFaisca(Math.floor(s() * 8), 170);      // giro forte: as pétalas também soltam
      }
      if (this.solte > 48) this.solte = 0;
    }
    const atr = Math.exp(-dt / 0.5);
    for (const g of this.fag) { if (!g || g.t >= g.d) continue; g.t += dt; g.vx *= atr; g.vy = g.vy * atr - 16 * dt; g.x += g.vx * dt; g.y += g.vy * dt; }
  }

  // a flor nasce da última gota: tudo é função do tempo desde o toque (cena/abertura.js)
  _transicao(dt) {
    const tr = this.tr;
    if (this.tomba !== null && (this.tomba += dt) > 6) this.tomba = null;      // o fim do tombo da entrada, já por cima do repouso
    if (!tr) return;
    if (!tr.caiu) {
      const ha = this.gotaCss ? this.gotaCss.passou() : 0;
      if (ha === null) return;
      tr.caiu = true; tr.t = ha;
    } else { tr.vel = chega(tr.vel, tr.t > DURA * 0.6 ? 1 : tr.pressa, 0.10, dt); tr.t += dt * tr.vel * DURA / tr.dur; }
    const n = this.nasc = nascimento(tr.t);
    Object.assign(this.P, { enche: n.malha ? 1 : 0, borda: n.malha ? 1 : 0, volume: n.volume, pousa: n.pousa, fundo: 0, poeira: 0 });
    this.rolo = n.giro;
    this.pet.forEach((p) => { p.calor = mix(p.calor, 0.80, n.calor); });      // o vidro aparece aceso e se acalma até o repouso
    if (tr.t >= DURA) { this.P = { ...ALVOS.flor }; this.tr = null; this.nasc = null; this.tomba = tr.t; this.gota = null; this.gotaCss = null; this.clareia = 0; tr.ok(); }
  }

  _transicaoReduzida(dt) {
    const tr = this.tr;
    if (!tr) { this.veu = 0; return; }
    if (tr.abre && !tr.t && this.gotaCss) this.gotaCss.dissolver();
    tr.t += dt;
    const abrindo = tr.abre, k = tr.t / tr.dur;        // da abertura para a flor é uma dissolução só: a gota se apaga enquanto a flor clareia
    this.veu = abrindo ? 1 - suave(lim(k, 0, 1)) : k < 0.5 ? suave(k * 2) : suave(lim(2 - k * 2, 0, 1));
    if ((abrindo || k >= 0.5) && !tr.virou) {
      tr.virou = true; this.P = { ...ALVOS.flor }; this.Q = [1, 0, 0, 0]; this.incl = 0;
      this.t = this.vt = this.nome === 'contato' ? 1 : 0; this.E = quadro(this.t); if (this.nome !== 'carregando') this._daJornada(true);
      this.rolo = this.nome === 'contato' ? 0 : 70; this.antes = this.agora = null;
      this.pet.forEach((p) => { p.calor = this._apagada(); });
    }
    if (k >= 1) { this.veu = 0; this.tr = null; tr.ok(); }
  }

  /* A água. Na ida, junta na ponta da pétala de baixo, pende, se solta e cai no lugar do botão.
     Na volta, é o botão recolhido: ganha peso, cai e respinga na borda de baixo. Tudo função de u, vai e volta. */
  _gota() {
    const u = volta(this.t); this.gota = null; this.pingos = [];
    if (this.reduzido || this.nome === 'carregando') return;
    if (u > 0.735 && u < TOCA + 0.012) this._pingar(u);
    else if (u > SOLTA - 0.016 && u < 1.8) this._escorrer(u);
  }
  _pingar(u) {
    const alvo = this._ancora(), p = this._ponta(this._petalaBaixo()), tam = this.W < 700 ? 1 : 1.2;
    const cresce = suave(janela(u, 0.735, 0.785)), q = janela(u, 0.78, TOCA), rb = 9.5 * cresce * tam;
    const dist = Math.hypot(alvo.x - p.x, alvo.y - p.y) || 1, nx = (alvo.x - p.x) / dist, ny = (alvo.y - p.y) / dist;
    const cab = Math.min(dist, 8 * cresce + q * q * dist), rabo = Math.max(0, cab - mix(36, 19, janela(q, 0.25, 0.8)) * tam);   // o pescoço estica, arrebenta e recolhe
    this.gota = {
      ax: p.x + nx * rabo, ay: p.y + ny * rabo, bx: p.x + nx * cab, by: p.y + ny * cab,
      ra: mix(4.2, 0.9, janela(cab, 8, 26)) * cresce * tam, rb, f: 1 - janela(u, TOCA, TOCA + 0.012),
    };
  }
  _escorrer(u) {
    const o = this._ancora(), y0 = o.y + 4, q = janela(u, SOLTA - 0.01, 1.55), y = y0 + q * q * (this.H + 14 - y0), L = mix(3, 20, janela(q, 0, 0.7));
    if (q < 1) this.gota = { ax: o.x, ay: y - L, bx: o.x, by: y, ra: mix(5.6, 0.9, janela(q, 0.05, 0.6)), rb: 7 + 3 * janela(q, 0, 0.45), f: janela(u, SOLTA - 0.016, SOLTA) };
    // respingo: para o lado, altura, raio, atraso, duração
    for (const [dx, h, r, a, d] of [[-34, 32, 3.4, 0, 0.17], [22, 46, 4.2, 0.006, 0.21], [48, 21, 2.4, 0.002, 0.14], [-13, 60, 2.7, 0.014, 0.23], [-58, 15, 2, 0.004, 0.12]]) {
      const s = janela(u, RESPINGA + a, RESPINGA + a + d); if (s <= 0 || s >= 1) continue;
      const em = (k) => [o.x + dx * (0.12 + 0.88 * k), this.H + r + 2 - 4 * h * k * (1 - k)], [x0, y1] = em(Math.max(0, s - 0.05)), [x, y2] = em(s);
      this.pingos.push({ ax: x0, ay: y1, bx: x, by: y2, ra: r * 0.5, rb: r, f: 1 });
    }
  }

  _ancora() { return this.anc || { x: this.W / 2, y: this.H * 0.846, topo: this.H * 0.8 }; }

  _matriz(f) {
    const [w, x, y, z] = f.o, m = this.uni.M;       // em colunas
    m[0] = 1 - 2 * (y * y + z * z); m[1] = 2 * (x * y + w * z); m[2] = 2 * (x * z - w * y);
    m[3] = 2 * (x * y - w * z); m[4] = 1 - 2 * (x * x + z * z); m[5] = 2 * (y * z + w * x);
    m[6] = 2 * (x * z + w * y); m[7] = 2 * (y * z - w * x); m[8] = 1 - 2 * (x * x + y * y);
    return m;
  }
  // dois toques: meia volta que corre de pétala em pétala. Todas juntas de lado, as bases se fechariam num tubo escuro
  _eixos(f, m) { return G.eixos(m, (i) => (f.fecha || 0) + leque(i, f.tt, f.casa), f.onda ? (i) => 180 * suave(janela(f.onda, i * 0.055, i * 0.055 + 0.6)) : 0, this.uni.eixos); }
  _dist(R) { return lim(this.H / (2 * R) / Math.tan(14 * GRAU) * 0.86, 4.6, 6.6); }
  _ponta(i) {
    const f = this.agora || this._foto(), e = this._eixos(f, this._matriz(f)), j = i * 9, r = ORBITA_PONTA + f.sep;
    const k = f.D / (f.D - e[j + 7] * r);
    return { x: f.cx + e[j + 1] * r * k * f.R, y: f.cy - e[j + 4] * r * k * f.R };
  }
  _petalaBaixo() {
    const m = this._matriz(this.agora || this._foto());
    let r = 0, v = 9;
    for (let i = 0; i < 8; i++) { const y = m[1] * Math.sin(i * Math.PI / 4) + m[4] * Math.cos(i * Math.PI / 4); if (y < v) { v = y; r = i; } }
    return r;
  }

  // mola que põe a flor de frente (tanto faz a face: ela é igual dos dois lados)
  _aprumar(w, amort, dt) {
    const f = qFrente(this.Q), s = f[2] < 0 ? -1 : 1, seno = Math.hypot(f[0], f[1]);
    const g = Math.atan2(seno, f[2] * s) / GRAU, ex = seno > 1e-6 ? f[1] * s / seno : 0, ey = seno > 1e-6 ? -f[0] * s / seno : 0;
    this.wx += (w * w * g * ex - amort * w * this.wx) * dt;
    this.wy += (w * w * g * ey - amort * w * this.wy) * dt;
  }

  _girar(dt) {
    const pronta = this.P.enche > 0.85 && this.nome !== 'carregando', u = volta(this.t), quieta = this.reduzido ? 1 : calma(u);
    const seg = !!(this.arr && this.arr.girando);
    let dx = 0, dy = 0, ativo = false;            // dx gira para o lado, dy para cima e para baixo

    // o que o dedo ou o mouse andou desde o último passo: vale igual em qualquer direção
    const px = this.puxaX, py = this.puxaY; this.puxaX = this.puxaY = 0;
    if (pronta && seg) {
      dx += px; dy += py; ativo = true;
      this.wy = chega(this.wy, px / dt, 0.045, dt); this.wx = chega(this.wx, py / dt, 0.045, dt);
      const v = Math.hypot(this.wx, this.wy); if (v > 540) { this.wx *= 540 / v; this.wy *= 540 / v; }
    }
    // roda e setas entram suaves, com destino exato
    if (pronta && Math.abs(this.pend) > 0.01) {
      const q = this.reduzido ? this.pend : this.pend * (1 - Math.exp(-dt / 0.09));
      this.pend -= q; dx += q; ativo = true;
    } else if (!pronta) this.pend = 0;

    if (!seg) {
      if (this.reduzido) this.wx = this.wy = 0;
      else {
        const m = Math.pow(0.5, dt / 0.6); this.wx *= m; this.wy *= m;
        const v = Math.hypot(this.wx, this.wy);
        dx += this.wy * dt; dy += this.wx * dt;
        if (v > 14) ativo = true;
        // já quase parada, volta de mansinho a ficar de frente; isso não conta como giro. Fora das paradas, volta logo
        const solta = (1 - janela(v, 8, 60)) * (Math.abs(this.pend) > 0.5 ? 0 : 1) * janela(this.parado, 0.1, 0.9);
        if (quieta < 1) this._aprumar(6.5 * (1 - quieta), 2, dt);
        if (solta * quieta > 0) this._aprumar(2.2, 1.3, dt * solta * quieta);
      }
    }
    const d = Math.hypot(dx, dy);
    if (d > 1e-6) this.Q = qNorma(qMul(qGiro(dy, dx, 0), this.Q));
    // o embalo depois de soltar conta menos: um empurrão só não pode acender a flor inteira
    this.dGiro = ativo && this.nome === 'flor' && !this.completou ? d * (seg || Math.abs(this.pend) > 0.01 ? 1 : EMBALO) : 0;
    if (ativo && d > 0.02) this.parado = 0; else this.parado += dt;

    // balanço próprio: some durante o arraste e volta devagar
    const livre = !seg && quieta > 0.5 && Math.hypot(this.wx, this.wy) < 40 && this.P.pousa > 0.98 ? 1 : 0;
    this.bal = chega(this.bal, livre, livre ? 1.1 : 0.22, dt);
    this.faseBal += dt * BALANCO;
    if (this.nasc) { this.bal = this.nasc.balanco.forca; this.faseBal = this.nasc.balanco.fase; }
    if (this.reduzido || this.nome === 'carregando' || this.tr) return;
    // parada, a flor pousa com uma pétala a prumo; no caminho quem gira é a jornada
    this.rolo += (Math.ceil(this.rolo / 45 - 0.15) * 45 - this.rolo) * (1 - Math.exp(-dt * mix(9, ASSENTA, quieta)));
  }

  _contar(dt) {
    if (this.completou) { if ((this.festa -= dt) <= 0) this._zerar(true); return; }        // depois do clarão, pode acender tudo de novo
    if (this.nome !== 'flor') return;
    const passo = VOLTA / 8;
    this.soma = Math.min(VOLTA, this.soma + this.dGiro);
    if (this.parado > 2.5 && this.soma > 0) {
      this.apaga += dt;
      if (this.apaga >= 0.8 || this.parado - dt <= 2.5) {
        this.apaga = 0; this.soma = Math.max(0, (Math.ceil(this.soma / passo - 1e-6) - 1) * passo);
      }
    } else this.apaga = 0;
    const n = Math.min(8, Math.floor(this.soma / passo + 1e-6));
    for (let i = this.acesas; i < n; i++) { this.pet[i].faisca = 1; this.aoPetala(i); }
    this.acesas = n;
    this._avisar();
    if (this.soma >= VOLTA - 1e-6 || (!this.cheia && this.pet.every((p, i) => p.fica > 0 || i < n))) { this.completou = this.cheia = true; this.festa = 1.6; this._clarao(); this.aoCompletar(); }
  }
  _clarao() {
    if (this.reduzido || !this.pose) return;
    this.pet.forEach((p) => { p.faisca = 1; p.toque = 1; });
    const f = this.agora || this._foto();
    this.fila.push({ x: f.cx, y: f.cy, t: 0, f: 1.4, fim: 0, bateu: false });
    for (let i = 0; i < 24; i++) this._soltarFaisca(i % 8, 150);
  }
  // uma faísca que se solta da ponta de uma pétala
  _soltarFaisca(i, forca, vy = 0) {
    const f = this.agora || this._foto(), p = this._ponta(i), s = Math.random, dx = p.x - f.cx, dy = p.y - f.cy, l = Math.hypot(dx, dy) || 1, k = forca * (0.4 + 0.8 * s());
    this._fagulha(p.x + (s() - 0.5) * 10, p.y + (s() - 0.5) * 10, (dx / l - dy / l * 0.6) * k, (dy / l + dx / l * 0.6) * k + vy, 0.7 + 0.8 * s(), 1 + 2 * s());
  }
  _fagulha(x, y, vx, vy, d, tam) { this.fag[this.proxFag] = { x, y, vx, vy, t: 0, d, tam }; this.proxFag = (this.proxFag + 1) % FAGULHAS; }
  _avisar() {
    const p = this.soma / VOLTA;
    if (Math.abs(p - this.ultimoP) > 1e-5) { this.ultimoP = p; this.aoGirar(p); }
  }

  // a pintura vive enquanto a luz da pétala dela viver: apagou, os números voltam ao repouso a partir da mesma ponta
  _recolherPintura(dt) {
    const quer = this.numeros.quer;      // tocada antes de a pintura chegar: se ela vier logo, ainda se forma
    if (quer && ((quer.t += dt) > ESPERA || this.nome !== 'flor')) this.numeros.quer = null;
    else if (quer && this.numeros.mapas[quer.i]) { this.numeros.ir(quer.i, quer.x, quer.y); if (quer.i === SEGREDO) this.segredo = FICA + dt; }
    const i = this.numeros.qual;
    this.segredo = i === SEGREDO ? Math.max(0, (this.segredo || 0) - dt) : 0;
    if (this.cheia && !this.completou && this.pet.every((p) => !(p.fica > 0))) this.cheia = false;
    if (i < 0 || !this.agora || (i === SEGREDO ? this.segredo : this.pet[i].fica) > 0) return;
    const p = i === SEGREDO ? { x: this.agora.cx, y: this.agora.cy } : this._ponta(i); this.numeros.ir(-1, p.x, p.y);
  }
  _calor(dt) {
    const contato = this.nome === 'contato', u = volta(this.t), quieta = calma(u), baixo = contato ? this._petalaBaixo() : -1;
    const seg = this.arr && this.arr.segura ? Math.min(1, (this.arr.dur - SEGURA) / 0.7) : this.segredo > 0 ? 1 : 0;
    this._sobMouse(quieta);
    // ninguém tocou ainda: de tempos em tempos uma luz fraca dá a volta, e mostra que são oito
    const chama = contato || this.jaTocou || this.reduzido || this.ocioso < CONVITE ? -1 : (this.ocioso - CONVITE) % 8;
    this.pet.forEach((p, i) => {
      let alvo = this._apagada();      // o vidro é o mesmo o caminho todo: quem ilumina é a luz que passa
      if ((i < this.acesas || p.fica > 0) && !contato) alvo = Math.max(alvo, ACESA);
      p.fica = Math.max(0, p.fica - dt);
      if (i === this.sob) alvo = Math.max(alvo, 0.6);
      if (chama >= 0) { const x = janela(chama, i * 0.15, i * 0.15 + 0.9); alvo = Math.max(alvo, mix(alvo, 0.62, Math.sin(Math.PI * x) ** 2)); }
      if (contato) alvo = mix(alvo, i === baixo ? ACESA : 0.55, this.vfoco * this.P.k);
      if (!this.reduzido) alvo += quieta * (contato ? 0.025 * Math.sin(this.tempo * 1.4 + i * 1.9) : 0.022 * Math.sin(this.tempo * 1.25 + i * 2.4));
      if (seg > 0) alvo = mix(alvo, 0.96, seg);
      if (this.S) alvo = mix(alvo, 0.86, this.S.cor);
      p.toque = p.toque < 0.01 ? 0 : p.toque * Math.exp(-dt / 0.75);
      alvo = mix(alvo, 0.98, suave(Math.min(1, p.toque * 1.25)));
      p.calor = chega(p.calor, alvo, alvo > p.calor ? (p.toque > 0.8 ? 0.045 : 0.085) : 0.26, dt);
      p.faisca = Math.max(0, p.faisca - dt / 0.55);
    });
  }

  // com o mouse, a pétala sob ele amorna antes do clique. No dedo não há o que antecipar
  _sobMouse(quieta) {
    const c = this.cursor;
    if (!c.mouse || c.alvo < 1 || this.arr || this.nome !== 'flor' || quieta < 0.9) { this.sob = -1; return; }
    if (this.proxSob-- > 0) return;
    this.proxSob = 5; this.sob = this.petalaEm(c.x, c.y);       // dez vezes por segundo bastam
  }

  /* ================= poeira ================= */

  _semear() {
    const n = this.reduzido ? 0 : this.W < 700 || this.toque ? 60 : 140;
    if (this.graos && this.graos.length === n) return;
    let s = 7;                                   // semente fixa: a poeira é a mesma a cada visita
    const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    this.graos = Array.from({ length: n }, (_, i) => {
      const z = (i % 3) / 2;
      return { x: r(), y: r(), vx: 0, vy: 0, z, tam: mix(1, 2.5, z * 0.7 + r() * 0.3), op: mix(0.10, 0.45, z * 0.55 + r() * 0.45), sobe: mix(6, 14, z * 0.6 + r() * 0.4), s: r() * 6.28 };
    });
    const extra = this.reduzido ? 0 : FAGULHAS;
    this.dadosP = new Float32Array((n + extra) * 4);
    this.zP = new Float32Array([...this.graos.map((g) => g.z), ...Array(extra).fill(1)]);
    if (this.vaoP) this._poeiraGpu();
  }
  _poeiraGpu() {
    const gl = this.gl;
    this._semear();
    if (this.vaoP) { gl.deleteVertexArray(this.vaoP); gl.deleteBuffer(this.bufP); gl.deleteBuffer(this.bufZ); }
    this.vaoP = gl.createVertexArray(); gl.bindVertexArray(this.vaoP);
    this.bufP = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.bufP); gl.bufferData(gl.ARRAY_BUFFER, Math.max(16, this.dadosP.byteLength), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    this.bufZ = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.bufZ); gl.bufferData(gl.ARRAY_BUFFER, this.zP.length ? this.zP : 16, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }
  // raio da frente da onda, em px: sai rápida e vai perdendo pressa
  _raio(p) { return 10 + Math.min(620, 0.62 * Math.max(this.W, this.H)) * entra(janela(p.t, 0, 1.3)); }
  _soprar(dt) {
    if (!this.graos || !this.pose || !this.W) return;
    const { cx, cy, R } = this.pose, w = this.wy, wv = this.wx, W = this.W, H = this.H, m = 20;
    const atr = Math.exp(-dt / 0.55), a = this.arr, chama = a && a.segura ? suave(Math.min(1, (a.dur - SEGURA) / 0.9)) : 0;
    for (const g of this.graos) {
      const px = g.x * W, py = g.y * H, dx = px - cx, dy = (py - cy) * 1.6, d = Math.hypot(dx, dy) + 1;
      // o giro empurra em círculo e um pouco para fora: espiral
      const f = w * 0.0042 * R * (0.4 + g.z) * Math.exp(-Math.pow(d / (R * 1.7), 2)) * dt * 3;
      g.vx = g.vx * atr + (-dy / d) * f + (dx / d) * Math.abs(f) * 0.35;
      g.vy = g.vy * atr + (dx / d) * f * 0.65 + (dy / d) * Math.abs(f) * 0.2;
      if (wv) g.vy += wv * 0.0030 * R * (0.4 + g.z) * Math.exp(-Math.pow(d / (R * 1.7), 2)) * dt * 3;   // giro vertical arrasta para cima ou para baixo
      if (chama) {                                // flor segurada: a poeira vem girando até ela, e a onda de soltar a espalha
        const ex = px - cx, ey = py - cy, l = Math.hypot(ex, ey) + 1, k = 430 * chama * (0.5 + g.z * 0.7) * Math.exp(-Math.pow(l / (R * 2.6), 2)) * dt * janela(l, R * 0.25, R * 0.9);
        g.vx += (-ex - ey * 0.55) / l * k; g.vy += (-ey + ex * 0.55) / l * k;
      }
      for (const o of this.pulsos) {              // a frente da onda empurra
        const ox = px - o.x, oy = py - o.y, l = Math.hypot(ox, oy) + 1, e = (l - this._raio(o)) / 42;
        if (e < 1.6 && e > -1.6) { const f2 = o.f * (1 - o.t) * 1500 * (0.5 + g.z) * Math.exp(-e * e) * dt; g.vx += ox / l * f2; g.vy += oy / l * f2; }
      }
      let x = px + (g.vx + Math.sin(this.tempo * 0.5 + g.s) * 3) * dt, y = py + (g.vy - g.sobe) * dt;
      if (y < -m) { y = H + m; g.vx = g.vy = 0; } else if (y > H + m) y = -m;
      if (x < -m) x = W + m; else if (x > W + m) x = -m;
      g.x = x / W; g.y = y / H;
    }
  }

  /* ================= tamanho e poses ================= */

  _medir(forcar) {
    const c = this.canvas, v = this.vista || (window.__medida && window.__medida.L ? { l: window.__medida.L, a: window.__medida.A, aMax: window.__medida.palco } : null);
    const r = v ? null : c.getBoundingClientRect();
    const W = Math.max(1, Math.round(v ? v.l : r.width || innerWidth));
    let H = Math.max(1, Math.round(v ? v.a : r.height || innerHeight)), HC = Math.max(H, Math.round((v && v.aMax) || H));
    const dpr = Math.min(window.devicePixelRatio || 1, DENSO);
    // celular: a barra do navegador muda a altura no meio do gesto. Só a largura refaz o quadro
    if (!forcar && this.toque && W === this.W) { H = this.H; HC = this.HC; }
    if (!forcar && W === this.W && H === this.H && HC === this.HC && dpr === this.dpr) return;
    this.W = W; this.H = H; this.HC = HC; this.dpr = dpr;
    if (v) { c.style.width = W + 'px'; c.style.height = HC + 'px'; }
    const lw = Math.round(W * dpr), lh = Math.round(HC * dpr);
    if (c.width !== lw || c.height !== lh) { c.width = lw; c.height = lh; this.trocas = (this.trocas || 0) + 1; }   // só aqui o buffer é refeito
    enquadrar(W, H);
    this._semear();
    this._poses(!this.pose);
    if (this.vidroPronto) this._alocar();
  }

  _alvosPose() {
    const { W, H } = this, flor = {}, ct = {};
    // fase flor: 56% da altura no computador, 90% da largura no celular, onde ela é a protagonista
    flor.R = (W < 600 ? Math.min(H * 0.48, W * 0.90) : Math.min(H * 0.56, W * 0.78)) / 2; flor.cx = W / 2; flor.cy = H * 0.47;
    // contato: tabela da seção 5, interpolada pela largura
    if (W >= 900 || (W >= 560 && H <= 520)) { ct.R = Math.min(H * 620 / 900, W * 0.62) / 2; ct.cy = H * 290 / 900; }
    else if (W >= 600) { ct.R = Math.min(W * 600 / 768, H * 600 / 1024) / 2; ct.cy = H * 300 / 1024; }
    else { ct.R = Math.min(W, H * 390 / 844) / 2; ct.cy = H * 210 / 844; }
    ct.cx = W / 2;
    if (W > H * 1.1) flor.R *= 1.24;      // tela larga: a flor é a protagonista, não um ícone no meio
    if (this.anc && this.anc.teto > 0) {
      // a flor e o texto não dividem espaço: ela ocupa o vão entre o alto da tela e o nome.
      // Sem altura para isso (celular deitado), mantém um tamanho digno e sai pela borda de cima
      const chao = this.anc.teto - Math.max(16, H * 0.03), alto = Math.max(20, H * 0.034), menor = Math.min(84, W * 0.2);
      ct.R = Math.max(menor, Math.min((chao - alto) / 2, W * 0.42));
      ct.cy = Math.min((alto + chao) / 2, chao - ct.R);
    } else if (this.anc) {
      // janela baixa: a flor encolhe antes do botão
      const chao = this.anc.topo - 36;
      if (ct.cy + ct.R > chao) { ct.R = Math.max(70, Math.min(ct.R, chao * 0.56)); ct.cy = Math.min(ct.cy, chao - ct.R); }
    }
    return { flor, ct };
  }
  _poses(ja, dt = PASSO) {
    const a = this._alvosPose(); this.casaF = { ...a.flor };      // onde a flor vai ficar, sem o caminho até lá
    if (ja || !this.pf) { this.pf = a.flor; this.pc = a.ct; }
    else for (const n of ['cx', 'cy', 'R']) {
      this.pf[n] = chega(this.pf[n], a.flor[n], 0.09, dt); this.pc[n] = chega(this.pc[n], a.ct[n], 0.09, dt);
    }
    const k = this.P.k;
    this.pose = { cx: mix(this.pf.cx, this.pc.cx, k), cy: mix(this.pf.cy, this.pc.cy, k), R: mix(this.pf.R, this.pc.R, k) };
  }

  _textura(nome, w, h, tipo = this.tipo.i) {
    const gl = this.gl, v = this.tex[nome];
    if (v && v.w === w && v.h === h) return v;
    if (v) { gl.deleteTexture(v.t); if (v.f) gl.deleteFramebuffer(v.f); }
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, tipo, w, h);
    for (const [p, x] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, x);
    return (this.tex[nome] = { t, w, h });
  }
  _alocar() {
    const w = this.canvas.width, h = this.canvas.height, e = Math.min(this.escMax, 4096 / Math.max(w, h));
    this.escMax = e;
    this._textura('flor', Math.round(w * e), Math.round(h * e), this.gl.SRGB8_ALPHA8);     // 4 bytes por ponto, com precisão no escuro
    // o fundo só varia devagar na vertical; na horizontal, um ponto e meio por px de tela basta para a quina das estrias
    this._textura('fundo', Math.min(w, Math.round(this.W * 1.5)), Math.max(1, Math.ceil(this.HC / 4)));
    this._textura('b1', 128, 128); this._textura('b2', 128, 128); this.brilhou = false;
    // miolo do vidro em movimento, com profundidade: o que está atrás de outra pétala nem é calculado
    const gl = this.gl, m = this._textura('miolo', Math.round(w * e * MIOLO), Math.round(h * e * MIOLO), gl.SRGB8_ALPHA8);
    if (!this.prof || this.prof.w !== m.w || this.prof.h !== m.h) {
      if (this.prof) gl.deleteRenderbuffer(this.prof.r);
      this.prof = { r: gl.createRenderbuffer(), w: m.w, h: m.h };
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.prof.r); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, m.w, m.h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboM);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, m.t, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.prof.r);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
  }

  /* ================= desenho ================= */

  _alvo(tex, w, h) {
    const gl = this.gl;
    if (tex && !tex.f) {      // um por textura: trocar o anexo a cada passe faria o navegador revalidar tudo várias vezes por quadro
      tex.f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, tex.f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex.t, 0);
    } else gl.bindFramebuffer(gl.FRAMEBUFFER, tex ? tex.f : null);
    gl.viewport(0, 0, w, h);
  }
  // o canvas é mais alto que a tela visível (a barra do navegador vai e volta): a parte escondida fica só na cor de base.
  // A altura visível chega pelo resize, antes do quadro, então o que a barra revela já vem pintado
  _recortar() {
    const gl = this.gl, v = this.visivel ? Math.min(this.HC, this.visivel + 40) : this.HC;
    if (!this.toque || v >= this.HC) return;
    gl.clearColor(0.0431, 0.0196, 0.0157, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    const h = Math.ceil(v * this.dpr);
    gl.enable(gl.SCISSOR_TEST); gl.scissor(0, this.canvas.height - h, this.canvas.width, h);
  }
  _usar(n) { const p = this.prog_[n]; this.gl.useProgram(p.p); return p.u; }
  _tex(un, tex, loc) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + un); gl.bindTexture(gl.TEXTURE_2D, tex.t); gl.uniform1i(loc, un); }

  _atualizarUniformes(a) {
    const A = this.antes || this._foto(), B = this.agora || A, q = {};
    for (const n in B) q[n] = n === 'o' ? qMix(A.o, B.o, a) : mix(A[n], n === 'onda' && B[n] < A[n] ? 1 : B[n], a);
    this.q = q; this._matriz(q);
    this.D = q.D;
    this.pet.forEach((p, i) => { this.uni.pet[i * 2] = p.calor; this.uni.pet[i * 2 + 1] = p.faisca; });
    const F = this.uni.pulsoF.fill(0), G = this.uni.pulsoB.fill(0);
    this.pulsos.forEach((p, i) => {
      const k = p.t / 0.7, some = suave(1 - janela(k, 0.55, 1.45)) * suave(janela(k, 0, 0.06)) * (1 - p.fim);
      const r = entra(janela(k, 0, 1.36)) * 1.0;
      // no vidro: atravessa a flor inteira em 0,7 s, venha de onde vier
      const x = (p.x - q.cx) / q.R, y = (q.cy - p.y) / q.R, alc = Math.hypot(x, y) + 1.15;
      F.set([x, y, alc * (0.35 * janela(k, 0, 1) + 0.65 * r) - 0.05, p.f * some], i * 4);
      G.set([p.x, p.y, this._raio(p), p.f * some], i * 4);
    });
  }

  _desenharFundo() {
    const gl = this.gl, u = this._usar('fundo'), t = this.tex.fundo, P = this.P, a = this._ancora(), q0 = this.q;
    this._alvo(t, t.w, t.h); gl.bindVertexArray(this.vazio);
    gl.uniform2f(u.uTela, this.W, this.HC); gl.uniform1f(u.uRef, this.H); gl.uniform1f(u.uEst, this.W < 700 ? 28 : 48);
    gl.uniform1f(u.uT, this.reduzido ? 3 : this.tempo); gl.uniform1f(u.uAbre, P.abre); gl.uniform1f(u.uForca, P.fundo);
    gl.uniform1f(u.uFoco, this.vfoco * P.k); gl.uniform1f(u.uAncLuz, P.anc);
    const c = this.cursor;
    gl.uniform2f(u.uCursor, this.reduzido ? 0 : (c.fx / this.W * 2 - 1) * c.forca - this.tilt.x * 1.6, this.reduzido ? 0 : (c.fy / this.H * 2 - 1) * c.forca - this.tilt.y * 1.2);
    gl.uniform1f(u.uRola, ((q0.rola % 2) + 2) % 2); gl.uniform1f(u.uVel, this.reduzido ? 0 : Math.min(1, Math.abs(this.v) * 0.7));
    const m = this._matriz(q0); gl.uniform4f(u.uFlorL, q0.cx, q0.cy, q0.R, Math.atan2(m[3], m[4]));
    gl.uniform2f(u.uFlorF, P.enche * LUZ_NO_FUNDO, 1 - this.E.junta);
    gl.uniform2f(u.uAnc, this.W / 2, a.y); gl.uniform4fv(u.uPulso, this.uni.pulsoB);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  _cascoGpu() {
    const gl = this.gl, d = G.casco();
    this.vaoC = gl.createVertexArray(); gl.bindVertexArray(this.vaoC);
    this.bufC = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.bufC); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null); this.nCasco = d.length / 4;
  }

  // o que os dois passes da flor têm em comum
  _uniFlor(u, px) {
    const gl = this.gl, P = this.P, q = this.q, D = this.D, c = this.cursor, g = (q.lado || 0) * GRAU;
    gl.uniform2f(u.uTela, this.W, this.HC); gl.uniform3f(u.uPose, q.cx, q.cy, q.R); gl.uniform1f(u.uD, D);
    gl.uniformMatrix3fv(u.uPl, false, this.uni.eixos); gl.uniform1iv(u.uOrdem, this.uni.ordem);
    gl.uniform1f(u.uSep, q.sep || 0); gl.uniform1f(u.uMeia, q.meia); gl.uniform1f(u.uFolga, 0.004 + px * 1.5);
    gl.uniform1f(u.uPx, px); gl.uniform1f(u.uFio, 0.62 * Math.sqrt(Math.max(1, this.E.zoom)) / q.R); gl.uniform4fv(u.uVarre, this.reduzido ? [1, 0, 9, 0] : this.E.varre); gl.uniform1f(u.uT, this.reduzido ? 2 : this.tempo);
    gl.uniform1f(u.uLuz, P.luz); gl.uniform2f(u.uGira, Math.cos(g), Math.sin(g));
    const n = this.nasc; gl.uniform3fv(u.uTinta, TINTA); gl.uniform3f(u.uSolido, n ? mix(-0.13, 1.02, n.vidro) : 9, 0.12, n ? n.relevo : 1);      // a peça opaca, até virar vidro
    gl.uniform4fv(u.uPulso, this.uni.pulsoF); gl.uniform1i(u.uOndas, this.pulsos.length);
    gl.uniform4f(u.uCursorLuz, (c.fx - q.cx) / q.R * (D - 1.1) / D, (q.cy - c.fy) / q.R * (D - 1.1) / D, 1.1, 0.35 * c.forca * mix(1, 0.7, P.k));
  }
  _uniMiolo(u, borda) {
    const gl = this.gl, P = this.P, q = this.q, m = this.mexe;
    gl.uniform1f(u.uBorda, borda); gl.uniform1f(u.uCorre, this.reduzido ? 0 : this.tempo * 0.11);
    gl.uniform1i(u.uEventos, this.eventos || Math.min(this.gov.nivel[1], m > 0.6 && this.toque ? 3 : 9));
    // procurar a pétala de trás é o mais caro: em movimento essa segunda refração se apaga, parada ela volta
    gl.uniform1f(u.uVizinhas, suave(janela(1 - Math.abs(this.uni.M[8]) + (Math.abs(q.fecha) + (this.E.junta || 0) * 54) * 0.006, 0.06, 0.22)) * (this.toque ? 1 - suave(janela(m, 0.2, 0.8)) : 1));
    gl.uniform2fv(u.uPet, this.uni.pet);
  }
  _ordenar(frente) {
    const ex = this.uni.eixos, s = frente ? -1 : 1;
    this.uni.ordem.set([0, 1, 2, 3, 4, 5, 6, 7].sort((a, b) => s * (ex[a * 9 + 7] - ex[b * 9 + 7])));   // altura do eixo de cada uma na direção da câmera
  }

  // só a refração, sem o fio, em e pontos por pixel; da frente para o fundo, e o que está coberto não é calculado
  _miolo(e) {
    const gl = this.gl, t = this.tex.miolo, w = Math.max(1, Math.min(t.w, Math.round(this.canvas.width * e))), h = Math.max(1, Math.min(t.h, Math.round(this.canvas.height * e)));
    this._eixos(this.q, this.uni.M); this._ordenar(true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboM); gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const u = this._usar('flor'); gl.bindVertexArray(this.vaoC);
    this._uniFlor(u, 1 / (this.q.R * this.dpr * e)); this._uniMiolo(u, 0); gl.uniform1f(u.uCamada, 1);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE_MINUS_DST_ALPHA, gl.ONE);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, this.nCasco, 8);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.DEPTH_ATTACHMENT]);
    this.mapaM = [w / t.w, h / t.h, 0.5 / t.w, 0.5 / t.h];
  }

  /* Uma pétala por vez, da mais funda para a mais próxima; o fragmento só existe onde há vidro.
     Parada: um passe, tudo no pixel do aparelho. Em movimento ou com a câmera colada no vidro: o miolo cede, borda e fio não. */
  _desenharFlor(forcar, forcarM) {
    const gl = this.gl, t = this.tex.flor, P = this.P, q = this.q, D = this.D, nivel = this.gov.nivel[0];
    const perto = Math.max(1, (q.R / this.pose.R) * (1 + 0.35 * this.E.perto)), pede = nivel * Math.pow(perto, -0.5) * (1 - (this.toque ? 0.42 : 0.2) * this.mexe);
    let e = forcar || (this.toque && P.enche >= 1 ? this.escMax : Math.min(this.escMax, P.enche >= 1 ? nivel : Math.max(0.6, pede)));
    const dois = forcarM || (!forcar && P.enche >= 1 && pede < e * 0.86), m = forcarM || Math.min(Math.max(0.45, pede), this.escMax * MIOLO);
    const w = Math.max(1, Math.round(this.canvas.width * e)), h = Math.max(1, Math.round(this.canvas.height * e)), sep = q.sep || 0, raio = 1.018 + sep;
    this.usada = e; this.usado = [w / t.w, h / t.h]; this.margem = Math.max(MARGEM, raio * D / Math.sqrt(D * D - raio * raio) + 0.01);
    this.emDois = !!dois; this.escM = dois ? m : e;
    const fora = q.cy + this.margem * q.R < 0 || q.cy - this.margem * q.R > this.HC;
    if (dois && !fora) this._miolo(m);
    this._alvo(t, w, h);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    if (fora) return;
    this._eixos(q, this.uni.M); this._ordenar(false);
    const px = 1 / (q.R * this.dpr * e), u = this._usar(dois ? 'borda' : 'flor');
    gl.bindVertexArray(this.vaoC); this._uniFlor(u, px); gl.uniform1f(u.uCamada, 0);
    if (dois) { const k = this.mapaM; this._tex(0, this.tex.miolo, u.uMiolo); gl.uniform2f(u.uMapa, k[0] / w, k[1] / h); gl.uniform2f(u.uTeto, k[0] - k[2], k[1] - k[3]); } else this._uniMiolo(u, P.borda);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, this.nCasco, 8);
    gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
  }

  // luz difusa em volta. No celular os dois passes se revezam, um por quadro: ela é larga e macia, o atraso não se vê
  _desenharBrilho(tudo) {
    const gl = this.gl, { b1, b2, flor } = this.tex, q = this.q, m = this.margem * q.R, [ux, uy] = this.usado;
    const vez = tudo || !this.brilhou || !this.toque || this.manual || this.reduzido ? 3 : (this.vezB = this.vezB === 1 ? 2 : 1);
    this.brilhou = !tudo;
    gl.bindVertexArray(this.vazio);
    let u;
    if (vez & 1) {
      u = this._usar('claro'); this._alvo(b1, 128, 128);
      this._tex(0, flor, u.uFlor); gl.uniform4f(u.uMapa, q.cx / this.W * ux, (1 - q.cy / this.HC) * uy, m / this.W * ux, m / this.HC * uy);
      gl.uniform2f(u.uUsado, ux, uy); gl.uniform1f(u.uRazao, RAZAO); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    if (!(vez & 2)) return;
    const e = 24 / (2 * RAZAO * m);
    u = this._usar('borra');
    this._alvo(b2, 128, 128); this._tex(0, b1, u.uTex); gl.uniform2f(u.uPasso, e, e); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  _desenhar(a) {
    const gl = this.gl;
    if (!gl || this.perdido || gl.isContextLost()) return;
    if (this.mudou) { this.mudou = false; this._medir(false); }
    if (this.reduzido && !this.manual && !this._precisa()) return;
    this._atualizarUniformes(a);
    const P = this.P, cron = this._cronometro(); let numeros = 0;
    if (this.vidroPronto && P.enche > 0) { this._desenharFundo(); this._desenharFlor(); this._desenharBrilho(); numeros = this._forcaNumeros(); if (numeros) this._celulas(); this._desenharFinal(); }
    else this._desenharAbertura(a);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);       // soma sem estourar
    if (numeros) this._desenharNumeros(numeros);
    if (this.vidroPronto && P.poeira > 0 && this.graos.length) this._desenharPoeira();
    if (this.gota) this._desenharGota(this.gota);
    for (const g of this.pingos) this._desenharGota(g);
    gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
    if (cron) gl.endQuery(this.cron.TIME_ELAPSED_EXT);
  }

  _desenharFinal() {
    const gl = this.gl, u = this._usar('final'), q = this.q, P = this.P, t = this.tex;
    this._alvo(null, this.canvas.width, this.canvas.height); this._recortar(); gl.bindVertexArray(this.vazio);
    this._tex(0, t.fundo, u.uFundo); this._tex(1, t.flor, u.uFlor); this._tex(2, t.b2, u.uBrilho);
    gl.uniform2f(u.uTela, this.W, this.HC); gl.uniform3f(u.uCentro, q.cx, q.cy, this.margem * q.R);
    gl.uniform2f(u.uUsado, ...this.usado); gl.uniform2f(u.uTexel, 1 / t.flor.w, 1 / t.flor.h);
    gl.uniform1f(u.uRazao, RAZAO); gl.uniform1f(u.uVeu, this.veu);
    gl.uniform1f(u.uGrao, this.reduzido ? 0 : Math.floor(this.tempo * 24) % 97 * 1.37);
    const f = this._faixa(), E = this.E;
    const S = this.S, fx = S ? S.texto : 1;
    gl.uniform4f(u.uVerde, S && S.x !== undefined ? S.x : q.cx, S && S.x !== undefined ? S.y : q.cy, S ? S.verde * Math.hypot(this.W, this.HC) * 1.02 : 0, S ? S.cor : 0);
    gl.uniform3f(u.uFaixa, f.y, f.h, P.faixa * fx); gl.uniform2f(u.uNome, E.nome * fx * (P.faixa > 0 ? 1 : 0), E.nome > 0 ? 1 : 0);
    gl.uniform2f(u.uFaixaX, f.x0, f.x1);
    gl.uniform2f(u.uLinha, f.y, Math.max(f.y + f.h + 40, this.anc ? this.anc.topo - 24 : f.y + f.h + 90));
    gl.uniform4fv(u.uPulso, this.uni.pulsoB); gl.uniform1f(u.uEst, this.W < 700 ? 28 : 48);
    const d = this.cauda, a = this.arr;
    if (a) { d.bx = a.x; d.by = a.y; }
    gl.uniform4f(u.uDedo, d.x, d.y, d.bx || d.x, d.by || d.y); gl.uniform1f(u.uDedoF, this.reduzido ? 0 : d.f);
    const x = volta(this.t); this.obra = mix(this.obra || 0, this.numeros.qual >= 0 && Math.min(x, 2 - x) < 0.2 ? 1 : 0, 0.04); gl.uniform1f(u.uObra, this.obra);
    gl.uniform1f(u.uHalo, P.enche * P.fundo * mix(1, 0.6, P.k) * (1 - janela(q.sep, 0, 0.2)));      // afastadas, o meio é ar
    // textura maior que a tela: cada amostra cobre um quarto do pixel; igual ou menor: quase não toca
    gl.uniform1f(u.uAmostra, this.usada > 1.02 ? lim(this.usada * 0.25, 0.12, 0.5) : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  _faixa() {
    if (this.faixaRect) return this.faixaRect;
    const { W, H } = this, uma = W >= 900, w = W * (uma ? 0.845 : 0.8);
    const y = H * (uma ? 545 / 900 : W >= 600 ? 600 / 1024 : 448 / 844), h = uma ? W * 0.055 : W * 0.2;
    return { y, h, x0: (W - w) / 2, x1: (W + w) / 2 };
  }

  // os números ficam atrás da flor e só existem na tela dela. Zero: nem se desenha
  _forcaNumeros() {
    const x = volta(this.t), k = (1 - lim((Math.min(x, 2 - x) - 0.03) / 0.22, 0, 1)) * this.P.fundo * lim((this.P.enche - 0.85) / 0.15, 0, 1);
    this.nasceu = lim((this.nasceu || 0) + (k > 0.5 ? 0.012 : 0), 0, 1);
    return k * this.nasceu < 0.01 || this.nome === 'carregando' ? 0 : k * this.nasceu * 0.48;
  }
  _celulas() {
    const c = this.casaF; this.numeros.medir(this.W, this.H, c.cx, c.cy, c.R);
    const u = this._usar('celulas'); this.gl.bindVertexArray(this.vazio);
    this.numeros.celulas(u, { HC: this.HC, dpr: this.dpr, tempo: this.tempo, pulsos: this.uni.pulsoB, reduzido: this.reduzido });
  }
  _desenharNumeros(forca) {
    const u = this._usar('numeros'); this.gl.bindVertexArray(this.vazio); this._tex(1, this.tex.flor, u.uFlor);
    this.numeros.desenhar(u, { W: this.W, HC: this.HC, dpr: this.dpr, forca, usado: this.usado, flor: this.pf });
  }
  _desenharPoeira() {
    const gl = this.gl, u = this._usar('poeira'), n = this.graos.length, d = this.dadosP, q = this.q, t = this.tilt;
    const f = this._faixa();
    this.graos.forEach((g, i) => {
      const x = g.x * this.W + t.x * 26 * g.z, y = g.y * this.H + t.y * 20 * g.z, atras = this.P.faixa * (1 - janela(Math.abs(y - f.y) - f.h, 0, 40));   // some atrás do nome
      d[i * 4] = x; d[i * 4 + 1] = y; d[i * 4 + 2] = g.tam; d[i * 4 + 3] = g.op * (0.8 + 0.2 * Math.sin(this.tempo * 1.7 + g.s)) * (1 - 0.85 * atras);
    });
    for (let i = 0; i < FAGULHAS; i++) {
      const g = this.fag[i], j = (n + i) * 4, vivo = g && g.t < g.d, k = vivo ? g.t / g.d : 1;
      const atras = vivo ? this.P.faixa * (1 - janela(Math.abs(g.y - f.y) - f.h, 0, 40)) : 0;
      d[j] = vivo ? g.x : -99; d[j + 1] = vivo ? g.y : -99; d[j + 2] = vivo ? g.tam : 1; d[j + 3] = 0.85 * (1 - k) * (1 - k) * janela(k, 0, 0.08) * (1 - 0.85 * atras);
    }
    gl.bindVertexArray(this.vaoP); gl.bindBuffer(gl.ARRAY_BUFFER, this.bufP); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d);
    gl.uniform2f(u.uTela, this.W, this.HC); gl.uniform1f(u.uDpr, this.dpr); this._tex(1, this.tex.flor, u.uFlor);
    gl.uniform2f(u.uUsado, ...this.usado);
    gl.uniform1f(u.uForca, this.P.poeira * mix(1, 0.6, this.P.k)); gl.uniform3fv(u.uTom, this.S && this.S.cor > 0.5 ? [0.30, 0.94, 0.55] : [0.941, 0.643, 0.533]);
    gl.drawArrays(gl.POINTS, 0, n + FAGULHAS);
  }

  // antes do vidro: a noite e, depois do toque da gota, a coroa que vira a logo
  _desenharAbertura(a) {
    const q = this.q, tr = this.tr, t = tr && tr.caiu ? tr.t + (a - 1) * PASSO * tr.vel : -1;
    this._alvo(null, this.canvas.width, this.canvas.height); this._recortar();
    this.gl.bindVertexArray(this.vazio);
    desenharAbertura(this.gl, this.prog_.abre, { W: this.W, H: this.HC, dpr: this.dpr, cx: q.cx, cy: q.cy, R: q.R, D: this.D, M: this.uni.M, grao: Math.floor(this.tempo * 24) % 97 * 1.37 }, tr && tr.caiu ? Math.max(0, t) : -1);
    // a gota do HTML sai um quadro depois, já coberta por esta
    if (tr && tr.caiu && this.gotaCss) { if (tr.vista) this.gotaCss.sumir(); tr.vista = true; }
  }

  _desenharGota(g) {
    const gl = this.gl, u = this._usar('gota');
    gl.bindVertexArray(this.vazio);
    gl.uniform4f(u.uAB, g.ax, g.ay, g.bx, g.by); gl.uniform2f(u.uRaios, g.ra, g.rb); gl.uniform2f(u.uTela, this.W, this.HC);
    this._tex(0, this.tex.fundo, u.uFundo); gl.uniform1f(u.uForca, g.f); gl.uniform1f(u.uDpr, this.dpr);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  // movimento reduzido: só redesenha quando algo mudou de verdade
  _precisa() {
    const c = this.cursor, P = this.P, f = this._foto();
    const s = [this.W, this.H, this.dpr, this.vidroPronto, this.veu, this.vfoco, ...f.o, f.cx, f.cy, f.R, c.fx * c.forca, c.fy * c.forca, P.k, P.enche, this.t, this.numeros.qual, this.nasceu || 0, this.obra || 0]
      .concat(this.pet.map((p) => p.calor)).map((x) => (+x).toFixed(3)).join();
    if (s === this.assinatura) return false;
    this.assinatura = s; return true;
  }

  /* ================= governador ================= */

  _cronometro() {
    const e = this.cron, gl = this.gl;
    if (!e || this.manual) return false;
    if (this.consultas.length && gl.getQueryParameter(this.consultas[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = this.consultas.shift();
      if (!gl.getParameter(e.GPU_DISJOINT_EXT)) { const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; this.gov.gpu = this.gov.gpu ? mix(this.gov.gpu, ms, 0.15) : ms; }
      gl.deleteQuery(q);
    }
    if (this.consultas.length > 2) return false;
    const q = gl.createQuery(); gl.beginQuery(e.TIME_ELAPSED_EXT, q); this.consultas.push(q);
    return true;
  }

  _governar(dt) {
    this.fps = mix(this.fps, 1 / Math.max(dt, 1e-3), 0.08);
    if (this.P.enche > 0) this.gov.passo(dt, { dedo: !!this.arr, movendo: Math.abs(this.v) > 0.02 || !!this.tr || !!this.auto });
  }

  /* ================= entrada ================= */

  _ouvir() {
    if (this.ouvintes) return;
    this.ouvintes = [];
    const c = this.canvas, on = (o, e, f, op) => { o.addEventListener(e, f, op); this.ouvintes.push(() => o.removeEventListener(e, f, op)); };
    c.style.touchAction = 'none'; c.style.userSelect = 'none'; c.style.webkitUserSelect = 'none';

    on(c, 'pointerdown', (e) => {
      if (this.tr && this.tr.abre) { this.tr.pressa = 1.6; if (this.gotaCss) this.gotaCss.apressar(); }      // com pressa: acelera, sem cortar
      if (this.arr || (e.pointerType === 'mouse' && e.button !== 0)) return;
      this._apontar(e);
      const passo = e.pointerType === 'mouse' ? 0.55 : 0.9;
      this._acordar();
      this.arr = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t: performance.now(), passo, longe: 0, dur: 0, girando: false, rola: false, segura: false, tipo: e.pointerType };
      try { c.setPointerCapture(e.pointerId); } catch (_) { /* ponteiro sintético */ }
      this._cursorCss();
    });
    on(c, 'pointermove', (e) => {
      const a = this.arr;
      if (!a || e.pointerId !== a.id) return;
      a.longe = Math.max(a.longe, Math.hypot(e.clientX - a.x0, e.clientY - a.y0));
      if (!a.girando && !a.rola && a.longe > (a.tipo === 'mouse' ? 4 : 7)) {
        // decide uma vez só: de lado a flor gira, na vertical é a jornada, que é da interface
        if (a.segura) { a.segura = false; this.aoSegurar(false); }
        if (Math.abs(e.clientX - a.x0) > Math.abs(e.clientY - a.y0) && this._viva()) { a.girando = true; this.wx = this.wy = this.pend = 0; } else a.rola = true;
        a.x = e.clientX; a.y = e.clientY; return;
      }
      if (a.girando) { this.puxaX += (e.clientX - a.x) * a.passo; this.puxaY += (e.clientY - a.y) * a.passo * 0.6; }
      a.x = e.clientX; a.y = e.clientY;
    });
    const solta = (e) => {
      const a = this.arr;
      if (!a || e.pointerId !== a.id) return;
      this.arr = null;
      if (a.segura) {
        const f = this.agora || this._foto();
        this.aoSegurar(false); this.pulso(f.cx, f.cy, 1.3); this.pet.forEach((p) => { p.faisca = 1; });
        for (let i = 0; i < 12; i++) this._soltarFaisca(i % 8, 130);
        if (this.nome === 'flor' && this.numeros.ir(SEGREDO, f.cx, f.cy)) this.segredo = FICA;      // é soltar que revela a pintura exclusiva: ela nasce do meio enquanto as pétalas abrem
      }
      if (e.type === 'pointerup' && a.longe < (a.tipo === 'mouse' ? 6 : 10) && !a.segura && performance.now() - a.t < 450 && this._viva()) {
        const b = this.toqueAntes, agora = performance.now(), dois = b && agora - b.t < 330 && Math.hypot(e.clientX - b.x, e.clientY - b.y) < 44;
        this.toqueAntes = dois ? null : { x: e.clientX, y: e.clientY, t: agora };
        if (dois && !this.reduzido && !this.pirueta) { this.pirueta = 1; for (let i = 0; i < 16; i++) this._soltarFaisca(i % 8, 110); this.aoDuplo(e.clientX, e.clientY); }
        const i = this.petalaEm(e.clientX, e.clientY);
        this.pulso(e.clientX, e.clientY, 1); if (i >= 0) this.tocarPetala(i);
        this.aoToque(e.clientX, e.clientY, i);
      }
      if (a.tipo !== 'mouse') this.cursor.alvo = 0;
      this._cursorCss();
    };
    on(c, 'pointerup', solta); on(c, 'pointercancel', solta); on(c, 'lostpointercapture', solta);
    on(window, 'pointermove', (e) => this._apontar(e), { passive: true });
    on(document.documentElement, 'pointerleave', () => { this.cursor.alvo = 0; });
    on(window, 'blur', () => { this.cursor.alvo = 0; });

    on(window, 'wheel', (e) => {
      if (e.ctrlKey || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;       // na vertical é a jornada, da interface
      e.preventDefault();
      if (!this._viva()) return;
      this._acordar();
      this.pend = lim(this.pend + e.deltaX * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? this.W : 1) * 0.25, -200, 200);
    }, { passive: false });
    on(window, 'keydown', (e) => {
      if (!this._viva() || e.altKey || e.ctrlKey || e.metaKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
      const el = e.target;
      if (el && el.matches && el.matches('input,textarea,select,[contenteditable]')) return;
      e.preventDefault(); this._acordar();
      this.pend = lim(this.pend + (e.key === 'ArrowRight' ? 24 : -24), -144, 144);
    });

    on(document, 'visibilitychange', () => { if (document.hidden) this._desligar(); else this._ligar(); });
    const muda = () => { this.mudou = true; };
    on(window, 'resize', muda);
    const ve = () => { const v = window.visualViewport; this.visivel = Math.max(innerHeight, v ? v.height * v.scale : 0); }; ve();
    on(window, 'resize', ve); if (window.visualViewport) on(window.visualViewport, 'resize', ve);
    if (window.ResizeObserver) { this.obs = new ResizeObserver(muda); this.obs.observe(c); }

    on(c, 'webglcontextlost', (e) => { e.preventDefault(); this.perdido = true; this.vidroPronto = false; this._desligar(); });
    on(c, 'webglcontextrestored', async () => {
      this.perdido = false; this.vaoP = null; this.assinatura = '';
      try { await this._montar(); this._ligar(); if (this.manual) this._desenhar(1); } catch (er) { console.error(er); }
    });
  }
  _viva() { return this.nome !== 'carregando' && this.P.enche > 0.85; }
  _apontar(e) {
    const c = this.cursor;
    if (e.pointerType !== 'mouse' && !this.arr && e.type === 'pointermove') return;
    if (c.forca < 0.02) { c.fx = e.clientX; c.fy = e.clientY; }
    c.x = e.clientX; c.y = e.clientY; c.alvo = 1; c.mouse = e.pointerType === 'mouse';
  }
  _cursorCss() { this.canvas.style.cursor = this.nome === 'carregando' ? 'default' : this.arr ? 'grabbing' : 'grab'; }
}
