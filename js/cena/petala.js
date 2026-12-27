// A flor como oito cascos, um por pétala, em vez de uma marcha de raios na tela inteira.
// Cada pétala é um corpo convexo. Em corpo convexo a distância ao longo do raio é uma função convexa, então Newton
// chega à entrada pela esquerda e à saída pela direita sem nunca passar do ponto: poucos passos, sem degrau e sem ruído.
// Só há conta onde há pétala, e por isso cabe a resolução nativa.
import { CABECA, COMUM } from './shaders.js';

export const ALT = 0.8302, RAIO = 0.1698, SENO = 0.204529, COSS = 0.978861, CH = 0.034, FINO = 0.05, GROSSO = 0.17;

// contorno do casco: centro (0 na base, 1 na ponta redonda) e direção, já com a folga do polígono
export function casco() {
  const al = Math.asin(SENO), v = [];
  const arco = (c, a0, a1, n) => { const p = (a1 - a0) / n, f = 1 / Math.cos(p / 2); v.push([c, Math.cos(a0), Math.sin(a0)]); for (let i = 0; i < n; i++) v.push([c, Math.cos(a0 + p * (i + 0.5)) * f, Math.sin(a0 + p * (i + 0.5)) * f]); v.push([c, Math.cos(a1), Math.sin(a1)]); };
  arco(1, -al, Math.PI + al, 9);                 // ponta, da direita para a esquerda
  arco(0, Math.PI + al, 2 * Math.PI - al, 3);    // base
  const n = v.length, d = [], p = (i, z) => d.push(...v[i % n], z);
  for (let i = 1; i < n - 1; i++) { p(0, 1); p(i, 1); p(i + 1, 1); p(0, -1); p(i + 1, -1); p(i, -1); }
  for (let i = 0; i < n; i++) { p(i, -1); p(i + 1, -1); p(i + 1, 1); p(i, -1); p(i + 1, 1); p(i, 1); }
  return new Float32Array(d);
}

/* Eixos de cada pétala no mundo. m: matriz da flor em colunas. fecha: graus que a pétala levanta na direção da frente, um valor ou uma função da pétala;
   torce: graus em torno do próprio eixo, um valor ou uma função da pétala. sai: 8 matrizes mundo > pétala, em colunas. */
export function eixos(m, fecha, torce, sai) {
  for (let i = 0; i < 8; i++) {
    const f = (typeof fecha === 'function' ? fecha(i) : fecha) * Math.PI / 180, cf = Math.cos(f), sf = Math.sin(f);
    const t = (typeof torce === 'function' ? torce(i) : torce) * Math.PI / 180, ct = Math.cos(t), st = Math.sin(t);
    const a = i * Math.PI / 4, s = Math.sin(a), c = Math.cos(a), o = i * 9;
    const by = [s * cf, c * cf, sf], z = [-s * sf, -c * sf, cf], ex = [c, -s, 0];
    const bx = [0, 1, 2].map((k) => ex[k] * ct + z[k] * st), bz = [0, 1, 2].map((k) => z[k] * ct - ex[k] * st);
    [bx, by, bz].forEach((e, l) => { for (let k = 0; k < 3; k++) sai[o + k * 3 + l] = m[k] * e[0] + m[3 + k] * e[1] + m[6 + k] * e[2]; });
  }
  return sai;
}

// a mesma forma, para o dedo saber que pétala tocou
export function forma(x, y, z, meia) {
  const a = Math.abs(x), t = a * SENO + y * COSS;
  const d = (t < 0 ? Math.hypot(a, y) : t > ALT * COSS ? Math.hypot(a, y - ALT) - RAIO : a * COSS - y * SENO) + CH, h = Math.abs(z) - meia + CH;
  return Math.min(Math.max(d, h), 0) + Math.hypot(Math.max(d, 0), Math.max(h, 0)) - CH;
}

export const PETALA_VS = CABECA + `
layout(location=0) in vec4 aV;   // centro, direção, face
uniform mat3 uPl[8]; uniform int uOrdem[8];
uniform float uD, uSep, uMeia, uFolga; uniform vec3 uPose; uniform vec2 uTela;
uniform float uCamada;      // 1: cada pétala na sua profundidade, da frente para o fundo
out vec3 vL; flat out vec3 vO; flat out int vI;
void main(){
  vI=uOrdem[gl_InstanceID]; mat3 P=uPl[vI];
  vec3 l=vec3(aV.yz*(aV.x*${RAIO}+uFolga)+vec2(0.,aV.x*${ALT}),aV.w*(uMeia+uFolga));
  vL=l; vO=P*vec3(0.,0.,uD)-vec3(0.,uSep,0.);
  vec3 w=(l+vec3(0.,uSep,0.))*P;
  float k=(uD-w.z)/uD; vec2 s=uPose.xy*k+vec2(w.x,-w.y)*uPose.z;
  gl_Position=vec4(s.x/uTela.x*2.-k,k-s.y/uTela.y*2.,uCamada*k*(float(gl_InstanceID)*.2-.8),k);
}`;

const BASE_FS = CABECA + COMUM + `
in vec3 vL; flat in vec3 vO; flat in int vI; out vec4 cor;
uniform mat3 uPl[8];
uniform float uD, uSep, uMeia;
uniform float uPx;          // um pixel, em raios
uniform float uFio;         // meia largura do fio do chanfro, em raios
uniform float uT, uLuz, uBorda, uCorre;
uniform vec3 uTinta, uSolido;   // na abertura ela é uma peça opaca: cor; até onde já virou vidro (raio), largura da passagem, relevo
uniform vec2 uGira;         // de que lado vem a luz
uniform int uEventos;
uniform float uCamada;
uniform vec4 uVarre;        // a luz que passa: direção em que anda, onde está, força
uniform float uVizinhas;    // 0: nenhuma pétala fica atrás de outra nesta pose; 1: procura
uniform vec2 uPet[8];       // calor, faísca
uniform vec4 uCursorLuz;
uniform vec4 uPulso[4];
uniform int uOndas;

const vec3 FRIO=vec3(.80,.76,.70);
const float ALT=${ALT}, RAIO=${RAIO}, SENO=${SENO}, COSS=${COSS}, CH=${CH};
const vec3 PECHE=vec3(.873,.375,.250), ROSA=vec3(.701,.103,.0893), VINHO=vec3(.400,.0314,.0384);

// distância no plano da pétala
float plano(vec2 p){
  float a=abs(p.x), t=a*SENO+p.y*COSS;
  return t<0.?length(p):t>ALT*COSS?length(p-vec2(0.,ALT))-RAIO:a*COSS-p.y*SENO;
}
// distância até o vidro e a normal, juntas e exatas
float forma(vec3 p, out vec3 n){
  float a=abs(p.x), t=a*SENO+p.y*COSS, d; vec2 g;
  if(t<0.){ d=length(p.xy); g=p.xy/max(d,1e-5); }
  else if(t>ALT*COSS){ g=p.xy-vec2(0.,ALT); float l=length(g); g/=max(l,1e-5); d=l-RAIO; }
  else { d=a*COSS-p.y*SENO; g=vec2(p.x<0.?-COSS:COSS,-SENO); }
  d+=CH; float z=abs(p.z)-uMeia+CH, sz=p.z<0.?-1.:1.;
  if(d>0.&&z>0.){ float l=length(vec2(d,z)); n=vec3(g*d,sz*z)/l; return l-CH; }
  if(d>z){ n=vec3(g,0.); return d-CH; }
  n=vec3(0.,0.,sz); return z-CH;
}
// de dentro para fora: começa além da parede e volta
float saida(vec3 q, vec3 d, out vec3 n){
  float L=1.12;
  for(int i=0;i<6;i++){
    float f=forma(q+d*L,n); if(f<.0002) break;
    L-=f/max(dot(n,d),.03);
  }
  return max(L,0.);
}

// potência 2,2 aproximada: metade do custo, erro menor que um nível
vec3 linr(vec3 c){ return c*c*(.73+.27*c); }

// uma faixa larga e macia de luz, perto da flor. x: distância até ela, na direção em que anda
float faixaX(vec3 p){ return dot(p.xy,uVarre.xy)-uVarre.z; }
float faixa(vec3 p){ float x=faixaX(p); return uVarre.w*exp(-x*x*6.5); }
// longe dela a flor escurece: existe uma luz só
float acende(float g){ return 1.-.56*uVarre.w+.95*g; }
vec3 varreFio(vec3 pw, vec3 nw){
  float g=faixa(pw); if(g<.004) return vec3(0.);
  float nl=dot(nw,normalize(vec3(-uVarre.xy*faixaX(pw)*1.3,.8-pw.z*.5)))*.5+.5; nl*=nl;
  return mix(ROSA*.9,mix(PECHE,vec3(.957,.774,.624),.45)*1.7,g*nl)*g*(.12+1.35*nl);
}
vec3 vira(vec3 v){ return vec3(uGira.x*v.x-uGira.y*v.y,uGira.y*v.x+uGira.x*v.y,v.z); }

// Sala em volta da flor: o mesmo vidro canelado do fundo, com painéis de luz.
// cor > 0: três índices de refração, três cores da mesma família, com a mesma luz e estrias deslocadas
vec3 sala3(vec3 d, float nit, vec3 cor){
  d=vira(d); cor=vira(cor);
  float az=atan(d.x,abs(d.z)+.02), el=asin(clamp(d.y,-1.,1.));
  float c=az*17.+uCorre, id=floor(c), u=c-id;
  float azl=mix(az,(id+.5+(u-.5)*2.4-uCorre)/17.,nit);
  float h=0.;
  vec2 q;
  q=(vec2(azl,el)-vec2(-.86,-.52))/vec2(.52,.34); h+=1.05*exp(-dot(q,q));
  q=(vec2(azl,el)-vec2(1.02,.40))/vec2(.30,.42);  h+=.95*exp(-dot(q,q));
  if(d.z>0.){
    q=(vec2(azl+.22*el,el)-vec2(-.30,.52))/vec2(.34,.30); h+=.62*exp(-dot(q,q));
    q=(vec2(azl,el)-vec2(.66,.50))/vec2(.20,.46); h+=.50*exp(-dot(q,q));
    q=(vec2(azl,el)-vec2(.80,-.62))/vec2(.30,.24); h+=1.7*exp(-dot(q,q));
  }
  if(nit<=.01) return vec3(h*.60);
  float des=(cor.x*abs(d.z)-d.x*cor.z*sign(d.z))/(d.x*d.x+d.z*d.z+.001)*17.;
  vec3 v=fract(vec3(u-des,u,u+des)), g=(v-.76)/.06;
  vec3 perfil=smoothstep(.10,.78,v)*(1.-smoothstep(.84,.93,v))*1.05+.34*exp(-g*g);
  return h*mix(vec3(.60),perfil*1.45,nit);
}
float sala(vec3 d, float nit){ return sala3(d,nit,vec3(0.)).y; }
vec3 corSala(float h){ h=max(h-.03,0.); return mix(VINHO*1.1,ROSA*1.2,smoothstep(.15,1.1,h))*h*(.45+h)+PECHE*.9*pow(max(h-.72,0.),2.); }

// filamento de brasa no eixo da pétala
vec3 brasa(vec3 o, vec3 d, float L, int i, float px, out float difusa){
  float b=d.y, c=dot(o,d), f=o.y;
  float s=clamp((b*f-c)/max(1.-b*b,.002),0.,L);
  float r=f+s*b, uu=clamp(r,.20,.845);
  s=clamp(uu*b-c,0.,L);
  float dist=length(o+d*s-vec3(0.,uu,0.));
  float calor=uPet[i].x, fa=uPet[i].y;
  float fi=uVarre.x>0.?float(i&1):float(i), n=.5+.27*sin(uu*17.-uT*.9+fi*17.3)+.21*sin(uu*41.+uT*1.3+fi*5.1);
  float larg=mix(.0055,.0165,smoothstep(.2,.8,uu))*(.75+.5*n);
  float env=smoothstep(.10,.46,r);
  larg*=1.-.55*smoothstep(.72,.845,uu);
  // nunca mais fino que o pixel: alarga e perde força na mesma medida
  float l2=sqrt(larg*larg+px*px*.36);
  float nucleo=exp(-dist*dist/(l2*l2))*(larg/l2)*(1.-.8*smoothstep(.72,.86,r));
  float pos=uu-(1.05-fa*.95);
  float corre=fa*exp(-pos*pos/.012);
  float h=min(calor*(.90+.16*n)+corre*.25,1.);
  float aceso=smoothstep(.30,.86,calor);
  float kk=h*(.80*exp(-dist/mix(.034,.062,aceso))+.20*nucleo);
  vec3 col=linr(rampaS(kk))*smoothstep(.02,.34,kk)*1.05;
  if(nucleo>.003) col+=linr(rampaS(h))*nucleo*mix(1.15,1.75,aceso)*(1.+corre);
  float veu=exp(-dist*dist/.012);
  col+=VINHO*veu*(.012+.17*aceso);
  difusa=aceso*veu;
  return col*env;
}

float fio(float nz, float raspa, float g, float base, float px){
  float ds=CH*(acos(clamp(abs(nz),0.,1.))-PI*.25);
  float w=max(uFio,base*.62)*g, pe=px*.62*g/max(raspa,.05);
  float w2=sqrt(w*w+pe*pe);
  return exp(-ds*ds/(w2*w2))*w/w2;
}
vec3 luzFio(vec3 pw, vec3 nw){
  float an=atan(pw.x,pw.y), varia=ruido1(length(pw.xy)*5.5+an*2.3+uT*.16+40.);
  varia=.42+1.15*varia*varia+.25*varia;
  vec3 dc=uCursorLuz.xyz-pw; float d2=dot(dc,dc);
  vec3 perto=ROSA*2.4*uCursorLuz.w*max(dot(nw,dc/sqrt(d2)),0.)/(.35+d2);
  pw=vira(pw); nw=vira(nw);
  vec3 lp=normalize(vec3(1.6,-1.3,1.2)-pw);
  float p=smoothstep(.02,.98,dot(nw,lp));
  vec3 c=mix(ROSA*.85,mix(PECHE,vec3(.957,.774,.624),varia*.30)*1.55,p*p*clamp(.45+varia*.6,0.,1.))*p*1.45*varia;
  float v=max(dot(nw,normalize(vec3(-1.8,1.4,-1.6)-pw))+.35,0.);
  c+=VINHO*v*.50;
  c+=FRIO*pow(max(dot(nw,normalize(vec3(-1.3,1.9,.8)-pw)),0.),2.5)*.24*(.55+.6*varia);
  return c+perto+vec3(.052,.0135,.011);
}
// a mesma luz para o fio visto através do vidro: sem as variações que ali não se distinguem
vec3 luzTras(vec3 pw, vec3 nw){
  pw=vira(pw); nw=vira(nw);
  float p=smoothstep(.02,.98,dot(nw,normalize(vec3(1.6,-1.3,1.2)-pw)));
  float v=max(dot(nw,vec3(-.632,.491,-.561))+.35,0.), f=max(dot(nw,vec3(-.519,.759,.319)),0.);
  return mix(ROSA*.85,PECHE*1.5,p*p*.8)*p*1.25+VINHO*v*.50+FRIO*f*f*.20+vec3(.052,.0135,.011);
}
float pulsos(vec2 p){
  float s=0.;
  for(int i=0;i<uOndas;i++){ float d=length(p-uPulso[i].xy)-uPulso[i].z; s+=uPulso[i].w*exp(-d*d/(d>0.?.0022:.016)); }
  return s;
}
// a pétala mais próxima no caminho de um raio que saiu da pétala de
int outra(vec3 ow, vec3 dw, int de, out float L){
  int r=-1; L=2.4; vec3 n;
  for(int k=0;k<8;k++){
    if(k==de) continue;
    vec3 e=vec3(uPl[k][0].y,uPl[k][1].y,uPl[k][2].y), m=ow-e*(uSep+.52);
    float b=dot(m,dw), q=b*b-dot(m,m)+.30;         // esfera que contém a pétala
    if(q<0.) continue;
    q=sqrt(q); if(q-b<0.||-b-q>L) continue;
    // e a cápsula em volta do eixo dela: descarta quase todas as outras
    float c=dot(e,dw), g=dot(m,e), s0=clamp((c*g-b)/max(1.-c*c,.02),0.,L); vec3 z=m+dw*s0; z-=e*clamp(dot(z,e),-.52,.35);
    if(dot(z,z)>.062) continue;
    vec3 o=uPl[k]*ow-vec3(0.,uSep,0.), d=uPl[k]*dw;
    float t=max(-b-q,0.);
    for(int i=0;i<6;i++){
      float f=forma(o+d*t,n), s=dot(n,d);
      if(f<.0012){ if(t<L){ L=t; r=k; } break; }
      if(s>-.01) break;
      t-=f/s; if(t>L) break;
    }
  }
  return r;
}
// cor chapada; a sombra só entra quando a peça ganha espessura, e na passagem a cor desce pelo rubi, nunca pelo cinza
vec3 peca(vec3 nw, float solido){
  const vec3 LL=vec3(-.36,.50,.787);
  float ld=clamp(.16+.84*max(dot(nw,LL),0.)/LL.z,0.,1.12);
  return uTinta*mix(vec3(1.),mix(vec3(.62,.34,.40),vec3(1.),min(ld,1.))*ld,uSolido.z)*mix(vec3(.78,.30,.38),vec3(1.),solido);
}
`;

export const PETALA_FS = BASE_FS + `
void main(){
  int j=vI; mat3 P=uPl[j];
  vec3 o=vO, d=normalize(vL-vO), n;
  float t=length(vL-vO), ta=t, sa=-1., menor=1.; bool bateu=false;
  // entrada: Newton pela esquerda. Se a inclinação vira antes de tocar, o raio passou ao lado
  for(int i=0;i<9;i++){
    float f=forma(o+d*t,n), s=dot(n,d);
    if(f<.0003){ bateu=true; break; }
    if(s>-.012){ float tm=mix(ta,t,clamp(-sa/max(s-sa,1e-4),0.,1.)); menor=min(f,forma(o+d*tm,n)); t=tm; break; }
    menor=f; ta=t; sa=s; t-=f/s;
  }
  vec3 p=o+d*t, pw=(p+vec3(0.,uSep,0.))*P;
  float px=uPx*(uD-pw.z)/uD;               // mais perto da câmera, o pixel cobre menos vidro
  float cob=bateu?1.:clamp(1.-menor/(px*1.1),0.,1.);
  cor=vec4(0.);
  if(cob<=0.) discard;
  if(uCamada>.5) cob=1.;                   // à parte, sem borda suave: quem recorta é o passe nativo
  p-=n*forma(p,n);
  float raspa=abs(dot(n,d));
  if(dot(n,d)>0.) n=normalize(n-d*(dot(n,d)+.02));
  vec3 nw=n*P, rw=d*P;
  float r=length(p.xy);
  float miolo=smoothstep(.03,.30,r+uSep);
  float pul=uOndas>0?pulsos(pw.xy*uD/(uD-pw.z)):0.;

  float solido=smoothstep(uSolido.x,uSolido.x+uSolido.y,r);
  if(solido>=1.){ cor=vec4(min(peca(nw,1.)*cob*.5,1.),cob); return; }

  vec3 C=vec3(0.);
  float nz=abs(n.z);
  float ch=fio(nz,raspa,1.,px,px);
  float quina=smoothstep(.02,.20,nz)*(1.-smoothstep(.97,.999,nz));
  vec3 fioCor=(luzFio(pw,nw)*(1.-.45*uVarre.w)+varreFio(pw,nw))*mix(.25,1.,miolo);
  fioCor=fioCor*(1.+pul*1.8)+PECHE*pul*.55;

  // vidro soprado: ondulação larga e muito leve nas faces, dobra as estrias refletidas
  float face=smoothstep(.98,.999,nz)*smoothstep(px*.6,px*2.6,-plano(p.xy)-CH);
  float fase=(uVarre.x>0.?float(j&1):float(j))*1.7;
  vec2 ond=vec2(sin(p.y*7.3+p.x*3.1+1.7+fase),sin(p.x*6.1-p.y*4.3+fase))*.009+vec2(sin(p.x*15.+p.y*4.),sin(p.y*13.7-1.+fase))*.003;
  vec3 no=normalize(n+vec3(ond*face,0.)), now=no*P;
  float cosi=clamp(-dot(rw,now),0.,1.), fosco=min(sqrt(px/CH),.6);
  cosi=mix(cosi,sqrt(cosi*cosi+fosco*fosco*(1.-cosi)),mix(quina,1.,.55));
  float F=min(.055+.60*pow(1.-cosi,4.),.55);
  vec3 refl=reflect(rw,now);
  float ac=acende(faixa(pw));
  C+=corSala(sala(refl,face))*F*2.1*uLuz*ac*mix(.35,1.,miolo);
  if(uVarre.w>.004&&refl.z>.05){            // a mesma luz refletida na face: um véu que desliza pelo vidro
    vec3 hp=pw+refl*((1.1-pw.z)/refl.z); float y=faixaX(hp)-.30;
    C+=(ROSA*.80+PECHE*.16)*uVarre.w*exp(-y*y*(y>0.?26.:11.))*smoothstep(.05,.45,refl.z)*min(F,.12)*1.45*mix(.35,1.,miolo);
  }
  vec3 lp=normalize(vec3(1.6,-1.3,1.2)-vira(pw));
  C+=PECHE*pow(max(dot(vira(refl),lp),0.),22.)*.55*(1.-face)*uLuz;

  // dentro do vidro
  {
    vec3 T=vec3(1.-F);
    vec3 dir=refract(d,no,1./1.46), q=p-n*.0022;
    // Nitidez do caminho: cada passagem por parte curva espalha o raio, e o detalhe menor que o pixel cede a uma cor média
    float arco=smoothstep(.76,.84,p.y)*(1.-smoothstep(.2,.9,nz));
    float nitido=(1.-.80*max(quina*smoothstep(.95,.35,raspa),0.))*(1.-.15*arco);
    float pg=px/max(raspa,.15), ab=quina*pg/CH*.45;
    bool cruzou=false;
    const vec3 SIG=vec3(2.7,5.3,4.7);
    for(int ev=0;ev<uEventos;ev++){
      vec3 n2; float L=saida(q,dir,n2);
      float dif; vec3 B=brasa(q,dir,L,j,pg,dif);
      vec3 mw=(q+dir*L*.5+vec3(0.,uSep,0.))*P;
      float lado=clamp(dot(vira(mw).xy,vec2(.776,-.630))*.55+.45,0.,1.);
      vec3 corpo=mix(vec3(.0040,.0011,.0009),vec3(.030,.0032,.0042),lado*lado);
      corpo+=VINHO*dif*.07;
      float gv=uVarre.w>.004?faixa(mw):0., av=acende(gv); corpo=corpo*av+(ROSA*.022+VINHO*.05)*gv*gv;      // e por dentro: o vidro acende em rubi quando ela passa
      vec3 dc=uCursorLuz.xyz-mw;
      corpo+=ROSA*uCursorLuz.w*.30*exp(-dot(dc.xy,dc.xy)*5.5);
      corpo+=ROSA*pul*.13;
      if(uSep>.02){ vec2 bm=q.xy+dir.xy*L*.5; corpo+=(ROSA*.42+PECHE*.10)*exp(-dot(bm,bm)/.022)*min(uSep*4.,1.); }      // solta das outras, a base também é vidro aceso
      float grosso=1.-exp(-L*6.5);
      C+=T*(B*av*(1.-.30*uVarre.w)*mix(1.,uLuz,.35)*(1.+pul*2.2)*mix(.45,1.,nitido)+corpo*grosso*mix(1.,uLuz,.5));
      T*=exp(-SIG*L);
      vec3 s=q+dir*L; float nz2=abs(n2.z), bate=dot(n2,dir);
      float m2=smoothstep(.05,.34,length(s.xy)+uSep);
      pg+=ab*L;
      float q2=smoothstep(.02,.20,nz2)*(1.-smoothstep(.97,.999,nz2));
      float ftras=fio(nz2,abs(bate),1.9,px,pg)*m2*nitido;
      if(ftras>.012) C+=T*(ftras-.012)*luzTras((s+vec3(0.,uSep,0.))*P,n2*P)*(.85*av+gv*.9)*uLuz;
      // perto do ângulo crítico a luz some dos dois lados: sem salto seco entre refletir e sair
      float crit=1.-1.46*1.46*(1.-bate*bate);
      vec3 fora=refract(dir,-n2,1.46);
      if(dot(fora,fora)<.01){
        dir=reflect(dir,-n2); q=s-n2*.0022; nitido*=mix(.62,.30,arco);
        T*=mix(1.,smoothstep(0.,.35,-crit),.75); ab+=q2*2.*pg/CH;
      } else {
        float c2=clamp(bate,0.,1.), F2=min(.05+.60*pow(1.-c2,4.),.55);
        float nit=.55*face*smoothstep(.55,.95,nitido)*smoothstep(.98,.999,nz2)*smoothstep(px,px*4.,-plano(s.xy)-CH);
        vec3 fw=fora*P, e=sala3(fw,nit,(dir+n2*(-bate))*.018*P); e*=e;
        vec3 disp=VINHO*.80*e.x+ROSA*.95*e.y+PECHE*.80*e.z;
        float passa=(1.-F2)*smoothstep(0.,.22,crit);
        C+=T*passa*mix(VINHO*.10,disp*1.5,nitido*exp(-q2*pg/CH*2.))*uLuz*av*m2;
        T*=passa; ab+=q2*pg/CH*.7;
        if(uVizinhas<=0.||max(T.r,T.g)<.16||cruzou) break;
        cruzou=true; T*=uVizinhas;
        // do lado de fora outra vez: pode haver outra pétala atrás
        vec3 qw=(s+n2*.003+vec3(0.,uSep,0.))*P; float Lf; int k=outra(qw,fw,j,Lf);
        if(k<0) break;
        j=k; P=uPl[k]; pg+=ab*Lf;
        q=P*(qw+fw*Lf)-vec3(0.,uSep,0.); dir=P*fw; forma(q,n2);
        C+=T*fio(abs(n2.z),abs(dot(n2,dir)),1.9,px,pg)*luzTras(qw+fw*Lf,n2*P)*.8*uLuz*nitido;
        T*=.88; nitido*=.8;
        dir=refract(dir,n2,1./1.46); q-=n2*.0022;
      }
      if(max(T.r,max(T.g,T.b))<.045) break;
    }
  }

  float poco=mix(smoothstep(px*2.+.004,px*7.+.075,r),1.,smoothstep(0.,.14,uSep));
  C=mix(vec3(.0042,.0013,.0011),C,poco);
  if(solido>0.){ C=mix(C,peca(nw,solido),solido); ch*=1.-solido; }
  // metade da luz: a textura guarda até 2, com a precisão no escuro
  cor=vec4(min((C*cob+ch*fioCor*mix(uLuz,1.,.22)*poco*cob*uBorda)*.5,1.),cob);
}`;

/* Em movimento a refração é calculada em menos pontos, numa textura à parte, e este passe barato a recompõe:
   contorno, fio do chanfro e recorte entre pétalas continuam no pixel do aparelho. */
export const BORDA_FS = BASE_FS + `
uniform sampler2D uMiolo; uniform vec2 uMapa, uTeto;      // pixel daqui > textura do miolo
void main(){
  int j=vI; mat3 P=uPl[j];
  vec3 o=vO, d=normalize(vL-vO), n;
  float t=length(vL-vO), ta=t, sa=-1., menor=1.; bool bateu=false;
  // entrada: Newton pela esquerda. Se a inclinação vira antes de tocar, o raio passou ao lado
  for(int i=0;i<9;i++){
    float f=forma(o+d*t,n), s=dot(n,d);
    if(f<.0003){ bateu=true; break; }
    if(s>-.012){ float tm=mix(ta,t,clamp(-sa/max(s-sa,1e-4),0.,1.)); menor=min(f,forma(o+d*tm,n)); t=tm; break; }
    menor=f; ta=t; sa=s; t-=f/s;
  }
  vec3 p=o+d*t, pw=(p+vec3(0.,uSep,0.))*P;
  float px=uPx*(uD-pw.z)/uD;               // mais perto da câmera, o pixel cobre menos vidro
  float cob=bateu?1.:clamp(1.-menor/(px*1.1),0.,1.);
  cor=vec4(0.);
  if(cob<=0.) discard;
  p-=n*forma(p,n);
  float raspa=abs(dot(n,d));
  if(dot(n,d)>0.) n=normalize(n-d*(dot(n,d)+.02));
  vec3 nw=n*P, rw=d*P;
  float r=length(p.xy);
  float miolo=smoothstep(.03,.30,r+uSep);
  float pul=uOndas>0?pulsos(pw.xy*uD/(uD-pw.z)):0.;

  float solido=smoothstep(uSolido.x,uSolido.x+uSolido.y,r);
  if(solido>=1.){ cor=vec4(min(peca(nw,1.)*cob*.5,1.),cob); return; }
  float ch=fio(abs(n.z),raspa,1.,px,px)*(1.-solido);
  vec3 F=ch>.004?(luzFio(pw,nw)*(1.-.45*uVarre.w)+varreFio(pw,nw))*mix(.25,1.,miolo):vec3(0.); F=F*(1.+pul*1.8)+PECHE*pul*.55*ch;
  float poco=mix(smoothstep(px*2.+.004,px*7.+.075,r),1.,smoothstep(0.,.14,uSep));
  vec4 m=texture(uMiolo,min(gl_FragCoord.xy*uMapa,uTeto));
  cor=vec4(min(m.rgb/max(m.a,.03)*cob+ch*F*mix(uLuz,1.,.22)*poco*cob*.5,1.),cob);
}`;
