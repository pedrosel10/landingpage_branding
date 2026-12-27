// Abertura: uma gota de água pinga no centro da tela enquanto a página carrega; a última, em vez de quicar, se abre na flor.
//
// O laço de espera é HTML e CSS (index.html, #gota): só transform e opacity, para seguir vivo com a linha principal ocupada.
// Quando tudo está pronto, a gota seguinte para no instante em que está mais achatada, que é quando nada se move, e dali o
// canvas continua: a coroa do respingo, num contorno só, vira a logo chapada; o embalo a tomba, ela ganha volume e vira vidro.
// Os quadros-chave do CSS saem de aberturas/final/gera-gota.mjs, com estas mesmas medidas.

const lim = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const mix = (a, b, k) => a + (b - a) * k;
const janela = (t, a, b) => lim((t - a) / (b - a));
const suave = (x) => x * x * (3 - 2 * x);

// a gota do CSS, em px e ms: raio, ciclo, instante do achatamento máximo, quanto o laço já começa andado, e a forma naquele instante
export const GOTA = { raio: 7, ciclo: 1100, bate: 775, adianta: 170, larga: 1.72, baixa: 0.34 };
const ESPERA = 600, PRESSA = 1.75;      // do pronto ao toque, em ms, e quanto a última gota pode se apressar para caber nisso

/* Combina com o CSS qual é a última gota. Quem a para é a própria animação, fora da linha principal: ela acaba no toque e
   fica. passou() devolve há quantos segundos isso foi, ou null. */
export function ultimaGota(el) {
  // sem laço para acompanhar (movimento reduzido, navegador antigo): começa já
  const vazia = { passou: () => 0, apressar() {}, sumir() { if (el) el.style.display = 'none'; }, dissolver() { if (el) el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 450, fill: 'forwards' }); } };
  if (!el || !el.getAnimations || !el.offsetParent && getComputedStyle(el).display === 'none') return vazia;
  const an = el.getAnimations({ subtree: true }), guia = an.find((a) => a.animationName === 'gota-cai');
  if (!guia || guia.currentTime === null) return vazia;
  const { ciclo, bate, adianta } = GOTA, ja = guia.currentTime + adianta;
  const fim = (Math.max(0, Math.ceil((ja + 50 - bate) / ciclo)) * ciclo + bate), falta = fim - ja;
  const ritmo = (v) => an.forEach((a) => a.updatePlaybackRate(v));
  // o anel do último pingo não chega a nascer: o respingo é a flor
  an.forEach((a) => a.effect.updateTiming({ iterations: fim / ciclo, fill: 'forwards' }));
  let r = lim(falta / ESPERA, 1, PRESSA); if (r > 1) ritmo(r);
  return {
    passou() {
      if (guia.playState !== 'finished') return null;
      return guia.startTime === null ? 0 : lim((document.timeline.currentTime - guia.startTime - (fim - adianta) / r) / 1000, 0, 0.05);
    },
    apressar() { if (guia.playState === 'running' && r < 2.2) ritmo(r = 2.2); },
    sumir: vazia.sumir, dissolver: vazia.dissolver,
  };
}

const ABRE = 0.54;                 // s: do toque até as oito pétalas chegarem à forma exata da logo
const VIRA = 0.45, FIM = 1.66;     // começa a tombar antes de a coroa assentar; aqui a flor de vidro está em repouso
export const DURA = FIM;
const ALT = 0.8302, RAIO = 0.1698;
const corre = (x) => 1 - Math.pow(1 - x, 2.3), CHEGA = 0.80;      // a coroa abre de um golpe e chega ainda com embalo
const EMBALO = 2.3 * Math.pow(1 - CHEGA, 1.3) * CHEGA / corre(CHEGA) / ABRE;

/* A coroa, em raios da flor. t: segundos desde o toque. px: raio da flor em px. */
function coroa(t, px) {
  const x = janela(t, 0, ABRE), s = (y) => suave(janela(x, 0, y));
  const l = Math.max(0, x - 0.045 * (1 - Math.exp(-x / 0.045))) / (1 - 0.045), h = corre(l * CHEGA) / corre(CHEGA);
  const r0 = GOTA.raio * GOTA.larga / px;
  // a gota se espalha, alimenta as oito pontas e se esgota nelas
  const bojo = mix(r0, 0.215, 1 - Math.pow(1 - janela(x, 0, 0.26), 2)) * (1 - suave(janela(x, 0.22, 0.86)));
  return {
    altura: ALT * h, raio: mix(r0 * 0.5, RAIO, Math.pow(s(0.78), 0.72)) * (1 + 0.10 * Math.sin(Math.PI * janela(x, 0.05, 0.85))), bojo,
    une: 0.062 * Math.pow(Math.sin(Math.PI * janela(x, -0.02, 1)), 0.8) * (1 - suave(janela(x, 0.55, 1))),       // tensão de superfície: some quando a forma assenta
    // de lado a poça é rasa; o respingo se ergue e passa a ser visto de cima
    raso: mix(GOTA.baixa / GOTA.larga, 1, 1 - Math.pow(1 - janela(x, 0, 0.42), 2.2)), desce: GOTA.raio * (1 - GOTA.baixa) / px * (1 - s(0.30)),
    vivo: 0.065 * Math.sin(Math.PI * janela(x, 0, 0.92)),       // água de verdade não sai igual para todo lado
    folga: 0.5 * (1 - s(0.2)),
  };
}

/* Entrada e repouso são um movimento só, sem emenda. O giro já nasce na mesma lei com que a flor assenta parada: ele freia
   por igual e passa por FIM sem parar. O tombo não termina em FIM, vai se apagando sozinho; e o balanço de sempre começa por
   baixo dele, no ponto do ciclo em que anda para o mesmo lado. */
export const ASSENTA = 1.6, BALANCO = Math.PI * 2 / 9;      // por segundo: o quanto do giro que falta se cumpre, e o ciclo do balanço
export function tombo(t) {
  const s = Math.max(0, t - VIRA) / 0.55, b = s * s * Math.exp(2 * (1 - s));
  return { x: -21 * b, y: 27 * b };
}

/* O estado da flor t segundos depois do toque; função pura. malha: a silhueta já é a das pétalas, daqui em diante é o vidro que
   desenha. volume vai para P.volume; vidro (0 a 1) é até onde a peça opaca já clareou, do centro para as pontas; relevo é a
   sombra da peça; giro, em graus, é o rolo; pousa leva à inclinação de repouso; tombo é a volta no espaço, que se apaga sozinha depois de FIM. */
export function nascimento(t) {
  const k = janela(t, VIRA, FIM), v = janela(k, 0.03, 0.80), d = Math.max(0, t - ABRE);
  return {
    malha: t >= ABRE,
    volume: k >= 1 ? 1 : 1 - Math.pow(1 - v, 3) * Math.cos(v * 4.2),
    vidro: janela(k, 0.24, 0.86), relevo: suave(janela(k, 0, 0.22)),
    giro: 90 - 178 * Math.exp(-ASSENTA * (t - 0.05 * (1 - Math.exp(-t / 0.05)))), pousa: 1 - Math.pow(1 - suave(k), 1.6),
    tombo: tombo(t), balanco: { forca: suave(janela(t, VIRA, FIM - 0.15)), fase: Math.PI + (t - VIRA - 2.2) * BALANCO },
    zoom: 1 + EMBALO / 13 * Math.exp(-0.42 * 13 * d) * Math.sin(13 * d),       // o embalo da coroa passa um nada do ponto e volta
    calor: suave(janela(k, 0.1, 0.3)) * (1 - suave(janela(k, 0.55, 1))), solto: suave(janela(k, 0.5, 1)),
  };
}

// t em segundos desde o toque; negativo pinta só a noite
export function desenharAbertura(gl, { p, u }, v, t) {
  gl.useProgram(p);
  gl.uniform2f(u.uTela, v.W, v.H); gl.uniform1f(u.uDpr, v.dpr); gl.uniform1f(u.uGrao, v.grao); gl.uniform3fv(u.uTinta, TINTA);
  gl.uniform3f(u.uPose, v.cx, v.cy, v.R); gl.uniform1f(u.uD, v.D); gl.uniformMatrix3fv(u.uM, false, v.M);
  const c = coroa(Math.max(0, t), v.R);
  gl.uniform4f(u.uForma, c.altura, c.raio, c.bojo, c.une); gl.uniform4f(u.uPoca, c.raso, c.desce, c.vivo, t < 0 ? -1 : c.folga);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

// #D95B55 em luz linear. Depois do ombro do acabamento ela sai na tela como --gota, no index.html
export const TINTA = [217, 91, 85].map((c) => Math.pow(c / 255, 2.2));

export const ABRE_VS = `#version 300 es
void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); gl_Position=vec4(p*2.-1.,0.,1.); }`;

export const ABRE_FS = `#version 300 es
precision highp float;
uniform vec2 uTela; uniform vec3 uPose, uTinta; uniform mat3 uM;
uniform float uDpr, uGrao, uD;
uniform vec4 uForma;      // altura e raio das pontas, bojo no meio, tensão
uniform vec4 uPoca;       // achatamento, descida, irregularidade, folga da borda
out vec4 cor;
float aleat(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
// a pétala da logo: ponta redonda de raio b à altura h, afinando até o centro
float gota(vec2 p, float b, float h){
  p.x=abs(p.x); if(h<=b) return length(p-vec2(0.,h))-b;
  float s=-b/h, c=sqrt(1.-s*s), k=dot(p,vec2(-s,c));
  return k<0.?length(p):k>c*h?length(p-vec2(0.,h))-b:dot(p,vec2(c,s));
}
void main(){
  vec2 px=vec2(gl_FragCoord.x/uDpr,uTela.y-gl_FragCoord.y/uDpr), p=vec2(px.x-uPose.x,uPose.y-px.y)/uPose.z;
  p.y=(p.y+uPoca.y)/uPoca.x;
  vec3 o=vec3(0.,0.,uD)*uM, r=vec3(p,-uD)*uM; vec2 q=o.xy+r.xy*((.016-o.z)/r.z);      // plano da chapa, que gira com a flor
  float k=uForma.w, bojo=length(q)-uForma.z, menor=bojo, soma=k>.0025?exp(-bojo/k):0.;
  for(int i=0;i<8;i++){
    float a=float(i)*.78539816, s=sin(a), c=cos(a), n=float(i)*2.4;
    float g=gota(vec2(q.x*c-q.y*s,q.x*s+q.y*c),uForma.y*(1.+uPoca.z*1.6*cos(n*1.7+.6)),uForma.x*(1.+uPoca.z*sin(n)));
    menor=min(menor,g); if(k>.0025) soma+=exp(-g/k);
  }
  float d=k>.0025?-k*log(soma):menor, pe=max(length(vec2(dFdx(d),dFdy(d))),1e-5);
  float cob=uPoca.w<0.?0.:clamp(1.-uPoca.w-d/(pe*1.1),0.,1.);
  // o mesmo acabamento da cena: noite, vinheta, ombro e grão
  vec2 v=(px-uTela*.5)/(uTela*.5);
  vec3 c=mix(pow(vec3(.0431,.0196,.0157),vec3(2.2)),uTinta,cob)*(1.-.25*smoothstep(.55,1.45,length(v)));
  const vec3 CR=vec3(.957,.774,.624), K=vec3(.62); vec3 x=c/CR;
  x=mix(x,K+(1.-K)*(1.-exp(-(x-K)/(1.-K))),step(K,x)); c=pow(max(x*CR,0.),vec3(1./2.2));
  c+=(aleat(gl_FragCoord.xy+uGrao)-aleat(gl_FragCoord.yx+uGrao+71.7))*.0175*(.55+.9*sqrt(max(c.r,0.)));
  cor=vec4(c,1.);
}`;
