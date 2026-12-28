// O fundo de números. A grade é fixa e cobre a tela inteira: nenhum número sai do lugar, cada um é um pixel.
// A pintura aparece porque os números trocam de valor: os que têm mais tinta (8, 0, 9) e mais luz fazem o claro; os magros e apagados, o escuro.
import { CABECA } from './shaders.js';

// Dois passos. Este decide o que vale para o número inteiro (valor, cor e força) e grava um ponto por número:
// são poucos milhares de contas por quadro, em vez de milhões. O alfa guarda o algarismo; a cor vai em raiz, para não perder os tons escuros.
export const CELULAS_FS = CABECA + `
out vec4 cor;
uniform sampler2D uDe, uPara;
uniform vec2 uCel, uToque; uniform float uK, uT; uniform vec4 uPulso[4];
float sorte(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
void main(){
  ivec2 q=ivec2(gl_FragCoord.xy); vec2 c=vec2(q), m=(c+.5)*uCel;
  float s=sorte(c), a=texelFetch(uDe,q,0).r, b=texelFetch(uPara,q,0).r;
  float espera=min(distance(m,uToque)/1500.,.42)+s*.22, e=clamp((uK-espera)/.46,0.,1.), v=mix(a,b,e*e*(3.-2.*e));
  float mexe=step(.001,e)*step(e,.999)*smoothstep(.02,.12,abs(a-b));
  float luz=0.;
  for(int i=0;i<4;i++){ vec4 o=uPulso[i]; if(o.w<=0.) continue; float k=(distance(m,o.xy)-o.z)/34.; luz+=exp(-k*k)*o.w; }
  v=min(1.,v+.10*min(luz,1.));
  // parado, de vez em quando um número troca com o vizinho de peso; na passagem, ele corre
  float n=v*9.4+(sorte(c+floor(uT*.45+s*20.)*3.7)-.5)*mix(6.,2.2,smoothstep(.05,.45,v))+mexe*(sorte(c+floor(uT*20.+s*9.)*1.3)-.5)*5.;
  n=clamp(floor(n+.5),0.,9.);
  float claro=.045+.70*pow(v,1.4)+.10*mexe;
  vec3 tom=mix(vec3(.62,.22,.20),vec3(.98,.72,.60),smoothstep(.12,.95,v));
  cor=vec4(sqrt(tom*claro),n/9.);
}`;
// E este desenha: a tela inteira, com o mínimo de contas por ponto
export const NUMEROS_FS = CABECA + `
out vec4 cor;
uniform sampler2D uAtlas, uCelulas, uFlor;
uniform vec2 uTela, uUsado, uCel; uniform float uDpr, uForca; uniform vec3 uFlorEm;
void main(){
  vec2 p=vec2(gl_FragCoord.x/uDpr,uTela.y-gl_FragCoord.y/uDpr), g=p/uCel, f=fract(g);
  vec4 k=texelFetch(uCelulas,ivec2(g),0);
  float tinta=textureLod(uAtlas,vec2((floor(k.a*9.+.5)+clamp(f.x,.02,.98))/10.,f.y),0.).r;
  float flor=textureLod(uFlor,vec2(p.x,uTela.y-p.y)/uTela*uUsado,0.).a;
  float perto=1.-.34*smoothstep(1.35,.55,distance(p,uFlorEm.xy)/uFlorEm.z);      // em volta do vidro, a pintura fala mais baixo
  cor=vec4(k.rgb*k.rgb*tinta*perto*(1.-ATRAS*flor)*uForca,0.);
}`;

const lim = (v, a, b) => Math.min(b, Math.max(a, v));
const DUR = 1.15;      // s até o último número assentar

export class Numeros {
  constructor(listas) { this.listas = listas; this.obras = listas[0]; this.img = {}; this.aoMudar = null; this.quer = null; this.mapas = []; this.qual = -1; this.k = 9; this.toque = [0, 0]; this.W = 0; }

  gpu(gl) {
    this.gl = gl; this.tAtlas = gl.createTexture(); this.tDe = gl.createTexture(); this.tPara = gl.createTexture(); this.tCel = gl.createTexture(); this.fCel = gl.createFramebuffer(); this.velho = true; this.feito = 0; this.lCel = 0;
    for (const [t, f] of [[this.tAtlas, gl.LINEAR], [this.tDe, gl.NEAREST], [this.tPara, gl.NEAREST], [this.tCel, gl.NEAREST]]) {
      gl.bindTexture(gl.TEXTURE_2D, t);
      for (const [n, v] of [[gl.TEXTURE_MIN_FILTER, f], [gl.TEXTURE_MAG_FILTER, f], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, n, v);
    }
  }
  soltar() { const gl = this.gl; if (gl) { for (const t of [this.tAtlas, this.tDe, this.tPara, this.tCel]) gl.deleteTexture(t); gl.deleteFramebuffer(this.fCel); } }
  // os dez algarismos numa tira, do que tem menos tinta para o que tem mais
  _atlas(dpr) {
    if (this.feito === dpr + this.cw * 100) return; this.feito = dpr + this.cw * 100;
    const gl = this.gl, w = Math.round(this.cw * dpr), h = Math.round(this.ch * dpr), c = document.createElement('canvas'); c.width = w * 10; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.font = `500 ${h * 0.98}px ui-monospace, "SF Mono", Menlo, "Roboto Mono", Consolas, monospace`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = '#fff';
    const escreve = (ordem) => { g.clearRect(0, 0, c.width, h); ordem.forEach((d, i) => { g.save(); g.beginPath(); g.rect(i * w, 0, w, h); g.clip(); g.fillText(d, (i + 0.5) * w, h * 0.86, w * 0.94); g.restore(); }); };
    escreve([...'0123456789']);
    const peso = [...'0123456789'].map((d, i) => { const q = g.getImageData(i * w, 0, w, h).data; let s = 0; for (let j = 3; j < q.length; j += 4) s += q[j]; return [d, s]; });
    escreve(peso.sort((a, b) => a[1] - b[1]).map((x) => x[0]));
    gl.bindTexture(gl.TEXTURE_2D, this.tAtlas); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
  }
  // tela e lugar de repouso da flor. Só refaz a conta se algo mudou de verdade
  medir(W, H, cx, cy, R) {
    if (this.W === W && this.H === H && Math.abs(this.cx - cx) < 1 && Math.abs(this.cy - cy) < 1 && Math.abs(this.R - R) < 1) return;
    Object.assign(this, { W, H, cx, cy, R });
    const larga = W > H, virou = this.larga !== undefined && this.larga !== larga; this.larga = larga; this.obras = this.listas[larga ? 1 : 0]; this.cw = larga ? 7.5 : 5.5; this.ch = larga ? 11 : 8;
    this.cols = Math.ceil(W / this.cw); this.lins = Math.ceil(H / this.ch) + 1; this.N = this.cols * this.lins;
    this.mapas = []; this.solto = this._repouso(); if (virou) this.qual = -1;
    this.para = this.qual >= 0 && this._mapa(this.qual); if (!this.para) { this.para = this.solto; this.qual = -1; }
    this.de = this.para.slice(); this.k = 9; this.velho = true; this.quer = null; this.aoMudar?.();      // as outras pinturas precisam de conta nova
  }
  _repouso() {           // sem pintura: o campo inteiro de números quase invisível, com um relevo de leve
    const m = new Uint8Array(this.N), { cols } = this;
    for (let i = 0; i < this.N; i++) { const x = i % cols * this.cw / 60, y = Math.floor(i / cols) * this.ch / 60; m[i] = 140 * lim(0.21 + 0.09 * Math.sin(x * 1.1 + Math.sin(y * 0.8) * 1.6) + 0.07 * Math.sin(y * 1.3 - x * 0.5), 0.05, 0.4); }
    return m;
  }
  porImagem(url, img) { this.img[url] = img; }
  // a conta em duas partes, com um respiro no meio: nenhum quadro paga as duas
  async preparar(i, folga) {
    const { mapas } = this; if (!this.W || mapas[i]) return;
    const luz = this._luz(i); await folga();
    if (luz && mapas === this.mapas) this._mapa(i, luz);
  }
  // quanta luz a pintura tem em cada número, e quanto dela cobre o lugar
  _luz(i) {
    const o = this.obras[i], img = this.img[o.url], { cols, lins, cw, ch, cx, cy, R, W, H, larga } = this;
    if (!img) return null;
    const S = 3, c = document.createElement('canvas'); c.width = cols * S; c.height = lins * S;
    const g = c.getContext('2d', { willReadFrequently: true }), razao = img.naturalHeight / img.naturalWidth;
    g.imageSmoothingQuality = 'high'; g.setTransform(S / cw, 0, 0, S / ch, 0, 0);
    if (o.fundo) {
      const [a, b, x, y, luz] = o.fundo, lw = img.naturalWidth, lh = img.naturalHeight, s = Math.max(W / ((x - a) * lw), H / ((y - b) * lh));
      g.fillRect(0, 0, W, H + ch); g.globalAlpha = luz; g.drawImage(img, a * lw, b * lh, W / s, H / s, 0, 0, W, H + ch); g.globalAlpha = 1;
    }
    if (o.partes) for (const p of o.partes) {
      const [x, y, l, giro] = p.em, w = l * R, h = w * razao;
      g.save(); g.translate(cx + x * R, cy + y * R); g.rotate(giro * Math.PI / 180); g.translate(-p.dedo[0] * w, -p.dedo[1] * h);
      g.beginPath(); p.recorte.forEach(([u, v], n) => (n ? g.lineTo(u * w, v * h) : g.moveTo(u * w, v * h))); g.closePath(); g.clip();
      g.drawImage(img, 0, 0, w, h); g.restore();
    } else {
      const [u, v, l] = o.em, a = o.area || [0, 0, 1, 1], w = l * (larga ? H : W), h = w * razao;
      // falta pintura em algum lado? cresce a partir da flor até cobrir a tela
      const s = Math.min(2.2, Math.max(1, cx / ((u - a[0]) * w), (W - cx) / ((a[2] - u) * w), cy / ((v - a[1]) * h), (H - cy) / ((a[3] - v) * h)));
      g.drawImage(img, cx - u * w * s, cy - v * h * s, w * s, h * s);
    }
    const d = g.getImageData(0, 0, c.width, c.height).data, N = this.N, L = new Float32Array(N), A = new Float32Array(N);
    for (let y = 0; y < lins; y++) for (let x = 0; x < cols; x++) {
      let s = 0, a = 0;
      for (let q = 0; q < S; q++) for (let p = 0; p < S; p++) { const j = ((y * S + q) * c.width + x * S + p) * 4; s += (d[j] * 0.3 + d[j + 1] * 0.55 + d[j + 2] * 0.15) / 255; a += d[j + 3] / 255; }
      A[y * cols + x] = a / (S * S); L[y * cols + x] = a > 0.5 ? s / a : 0;
    }
    c.width = c.height = 0;      // o Safari demora a soltar telas de rascunho
    return { L, A };
  }
  _mapa(i, luz) {
    if (this.mapas[i] || !(luz ||= this._luz(i))) return this.mapas[i] || null;
    const o = this.obras[i], { L, A } = luz, { cols, lins, cw, ch, cy, R, N, solto } = this;
    if (o.local) { const B = this._borrar(L, A, cols, lins, Math.round(70 / cw), Math.round(70 / ch)); for (let j = 0; j < N; j++) L[j] += (L[j] - B[j]) * o.local; }
    // preto e branco tirados do próprio recorte: toda pintura usa a escala inteira dos números
    const vistos = L.filter((v, j) => A[j] > 0.5).sort();
    const de = vistos[Math.floor(vistos.length * (o.de ?? 0.06))] ?? 0, ate = Math.max(de + 0.05, vistos[Math.floor(vistos.length * (o.ate ?? 0.97))] ?? 1), gama = o.gama || 1, m = new Uint8Array(N);
    for (let j = 0; j < N; j++) {
      let v = lim((L[j] - de) / (ate - de), 0, 1); if (o.inv) v = 1 - v; v = Math.pow(v, gama);
      const k = A[j];
      if (o.chao) v *= 1 - o.chao * lim((Math.floor(j / cols) * ch - cy) / (R * 1.5), 0, 1);      // embaixo da flor, a mancha grande se recolhe
      m[j] = Math.max(255 * v * k, solto[j] * (1 - k));
    }
    return (this.mapas[i] = m);
  }
  _borrar(L, A, c, l, rx, ry) {
    const passe = (E, n, m, r, i) => { const S = new Float32Array(E.length); for (let a = 0; a < n; a++) { let s = 0; for (let b = -r; b < m; b++) { if (b + r < m) s += E[i(a, b + r)]; if (b - r - 1 >= 0) s -= E[i(a, b - r - 1)]; if (b >= 0) S[i(a, b)] = s; } } return S; };
    const dois = (E) => passe(passe(E, l, c, rx, (a, b) => a * c + b), c, l, ry, (a, b) => b * c + a), a = dois(L.map((v, i) => (A[i] > 0.5 ? v : 0))), b = dois(A.map((v) => (v > 0.5 ? 1 : 0)));
    return a.map((v, i) => (b[i] > 0 ? v / b[i] : 0));
  }

  ir(i, x, y) {
    const m = i < 0 ? this.solto : this._mapa(i);
    this.quer = m ? null : { i, x, y, t: 0 };      // a pintura ainda não chegou: a cena tenta de novo por um instante
    if (!m) return false;
    if (i === this.qual) return true;
    // no meio de outra troca, cada número parte do valor em que está
    const { de, para, N, k, toque, cols, cw, ch } = this;
    if (k >= DUR) de.set(para);
    else for (let n = 0; n < N; n++) {
      const espera = Math.min(Math.hypot((n % cols + 0.5) * cw - toque[0], (Math.floor(n / cols) + 0.5) * ch - toque[1]) / 1500, 0.42) + 0.11, e = lim((k - espera) / 0.46, 0, 1);
      de[n] += (para[n] - de[n]) * e * e * (3 - 2 * e);
    }
    this.para = m; this.qual = i; this.k = 0; this.toque = [x, y]; this.velho = true;
    return true;
  }
  passo(dt) { if (this.k < DUR) this.k += dt; }
  get andando() { return this.k < DUR; }

  // antes de abrir a tela: um ponto por número, na textura pequena
  celulas(u, { HC, dpr, tempo, pulsos, reduzido }) {
    const gl = this.gl, altas = Math.ceil(HC / this.ch) + 1;
    gl.activeTexture(gl.TEXTURE3); this._atlas(dpr);
    if (this.lCel !== altas || this.cCel !== this.cols) {
      this.lCel = altas; this.cCel = this.cols; gl.bindTexture(gl.TEXTURE_2D, this.tCel);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, this.cols, altas, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fCel); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tCel, 0);
    }
    if (this.velho) gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    for (const [un, t, dado, loc] of [[4, this.tDe, this.de, u.uDe], [5, this.tPara, this.para, u.uPara]]) {
      gl.activeTexture(gl.TEXTURE0 + un); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc, un);
      if (this.velho) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, this.cols, this.lins, 0, gl.RED, gl.UNSIGNED_BYTE, dado);
    }
    if (this.velho) { this.velho = false; gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fCel); gl.viewport(0, 0, this.cols, altas);
    gl.uniform2f(u.uCel, this.cw, this.ch); gl.uniform1f(u.uK, reduzido ? 9 : this.k); gl.uniform1f(u.uT, reduzido ? 0 : tempo % 600);
    gl.uniform2f(u.uToque, ...this.toque); gl.uniform4fv(u.uPulso, pulsos);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  desenhar(u, { W, HC, dpr, forca, usado, flor }) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.tAtlas); gl.uniform1i(u.uAtlas, 3);
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.tCel); gl.uniform1i(u.uCelulas, 4);
    gl.uniform2f(u.uTela, W, HC); gl.uniform1f(u.uDpr, dpr); gl.uniform2f(u.uCel, this.cw, this.ch);
    gl.uniform2f(u.uUsado, ...usado); gl.uniform1f(u.uForca, forca); gl.uniform3f(u.uFlorEm, flor.cx, flor.cy, flor.R);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
