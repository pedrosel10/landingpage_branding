// Shaders da cena. WebGL2, highp declarado, ruído sem seno (seno grande quebra em GPU de celular).
// Toda a luz é calculada em espaço linear; só o acabamento converte para sRGB.

export const CABECA = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`;

export const COMUM = `
#define PI 3.14159265359
float aleat(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float aleat1(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float ruido1(float x){ float i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(aleat1(i),aleat1(i+1.),f); }
vec3 lin(vec3 c){ return pow(c,vec3(2.2)); }
// rampa "calor" da direção, em sRGB
vec3 rampaS(float t){
  vec3 c=vec3(.1647,.0627,.0667);
  c=mix(c,vec3(.2902,.0902,.1059),clamp(t/.24,0.,1.));
  c=mix(c,vec3(.5882,.1882,.2275),clamp((t-.24)/.26,0.,1.));
  c=mix(c,vec3(.8510,.3569,.3333),clamp((t-.50)/.22,0.,1.));
  c=mix(c,vec3(.9412,.6431,.5333),clamp((t-.72)/.16,0.,1.));
  c=mix(c,vec3(.9804,.8902,.8078),clamp((t-.88)/.12,0.,1.));
  return c;
}
vec3 rampa(float t){ return lin(rampaS(t)); }
`;

export const TELA_VS = CABECA + `
out vec2 vUv;
void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); vUv=p; gl_Position=vec4(p*2.-1.,0.,1.); }`;

/* ---------- fundo: vidro canelado ---------- */
export const FUNDO_FS = CABECA + COMUM + `
in vec2 vUv; out vec4 cor;
uniform vec2 uTela;      // px css, com a sobra de baixo
uniform float uRef;      // altura que enquadra
uniform float uEst;      // largura da estria
uniform float uT, uAbre, uForca, uFoco, uAncLuz;
uniform float uRola;     // quanto o fundo já correu, em alturas de tela, de 0 a 2
uniform float uVel;      // pressa da jornada: as manchas esticam e a lente dobra mais
uniform vec2 uCursor;    // -1..1
uniform vec2 uAnc;       // px css, y para baixo
uniform vec4 uPulso[4];  // x, y, raio, força
uniform vec4 uFlorL;     // a flor como fonte de luz: centro e raio em px, e para onde aponta a pétala de cima
uniform vec2 uFlorF;     // força da luz e o quanto a flor está aberta
// x: queda longa, que desce até vinho e noite; y: núcleo pequeno e quente
vec2 mancha(vec2 p, vec2 c, vec2 s){
  c.y=mod(c.y-uRola+.5,2.)-.5; s.y*=1.+.7*uVel; p=(p-c)/s; float d=dot(p,p); return vec2(exp(-pow(d,.80)*1.25),exp(-d*2.9)); }
void main(){
  vec2 px=vec2(vUv.x,1.-vUv.y)*uTela;
  float meio=uTela.x*.5;
  float x=px.x-meio;
  // abertura: uma frente sai do centro e empurra as estrias para os lados
  float larg=uTela.x*.62;
  float fr=uAbre*larg*1.35, dx=abs(x)-fr;
  float onda=exp(-dx*dx/(larg*larg*.045))*sin(PI*clamp(uAbre,0.,1.));
  float vao=uAbre*exp(-x*x/(larg*larg*.30));
  float xs=x-sign(x)*(onda*uEst*2.2)-x*vao*.42;
  float cel=xs/uEst, id=floor(cel), u=cel-id;
  // cada estria é uma lente: amplia e desloca o que está atrás
  float xl=(id+.5+(u-.5)*(2.7+1.1*uVel))*uEst+meio;
  vec2 q=vec2(xl,px.y)/vec2(uTela.x,uRef);
  q-=uCursor*.015;
  float f=uT*6.2831853/14.;
  // cada estria vê a luz numa altura um pouco diferente: a mancha quebra em degraus nas quinas
  q.y+=(u-.5)*.050+sin(id*.83+f*.5)*.017+(aleat1(id+91.)-.5)*.024;
  vec2 d1=vec2(sin(f),cos(f*.83))*.03, d2=vec2(cos(f*.91),sin(f*1.07))*.03;
  float ret=uTela.x/uRef;
  float larguraA=ret>1.?.31:.33, larguraB=ret>1.?.17:.19, alta=ret>1.?1.:.74;
  vec2 a=mancha(q,vec2(.12,.91)+d1,vec2(larguraA,.20*alta));
  a+=.40*(1.-.75*uAbre)*mancha(q,vec2(.44,1.07)+d1*.7,vec2(.26,.15*alta));
  vec2 b=mancha(q,vec2(.95,.20)+d2,vec2(larguraB,.22*alta));
  // perfil da lente: escuro de um lado, claro do outro, quina seca
  float perfil=smoothstep(-.04,.60,u)*(1.-.70*smoothstep(.66,1.,u));
  float gomo=exp(-pow((u-.52)/.23,2.));       // o núcleo só aparece no miolo da estria
  float h=(a.x*.40+b.x*.37)*mix(1.,perfil*1.2,.92)+(a.y*.30+b.y*.27)*gomo;
  // luz que cai sobre a âncora: reflexo no chão, 220 px
  vec2 pa=(vec2(xl,px.y)-uAnc-vec2(0.,44.))/vec2(min(220.,uTela.x*.40),74.);
  h+=uAncLuz*.23*exp(-dot(pa,pa)*1.5)*perfil*1.18;
  for(int i=0;i<4;i++){
    float dd=distance(vec2(xl,px.y),uPulso[i].xy)-uPulso[i].z;
    h+=uPulso[i].w*.12*exp(-dd*dd/900.)*perfil*1.18;
  }
  // a luz que atravessa a flor cai no canelado: um clarão por trás dela e um facho largo por pétala. Gira, abre e fecha com ela
  if(uFlorF.x>.001){
    vec2 v=(vec2(xl,px.y)-uFlorL.xy)/uFlorL.z; float r=length(v), g=atan(v.x,-v.y)-uFlorL.w, abre=mix(.55,1.,uFlorF.y);
    float facho=.5+.5*cos(8.*g+.5*sin(r*1.8-f*2.)); facho=mix(facho,.42,ret>1.?.72:.0)*smoothstep(.15,.95,r);      // na tela larga sobra fundo em volta: ali os fachos se fundem num clarão só
    float vivo=.86+.14*sin(f*3.+g*2.);
    h+=uFlorF.x*vivo*(exp(-pow(r/(1.05*abre),2.))*.55+facho*exp(-pow(r/((ret>1.?2.1:1.62)*abre),ret>1.?2.:3.))*.75)*mix(.30,1.18,perfil);
  }
  h*=1.-.15*uFoco;
  vec3 noite=lin(vec3(.0431,.0196,.0157));
  // metade da força da referência: a cor vai até 0,50 na rampa, a luz fica na metade
  vec3 c=noite+rampa(h)*smoothstep(.03,.54,h)*.50;
  // o canelado mal aparece no escuro, só para o vidro existir na tela toda
  c+=noite*.42*(perfil-.45)*(1.-.7*vao);
  cor=vec4(mix(noite,c,uForca),1.);
}`;

/* A flor está em petala.js. */

/* ---------- brilho difuso contido ---------- */
export const CLARO_FS = CABECA + `
in vec2 vUv; out vec4 cor;
uniform sampler2D uFlor; uniform vec4 uMapa; uniform vec2 uUsado; uniform float uRazao; // região do brilho / região da flor
void main(){
  vec2 p=uMapa.xy+(vUv*2.-1.)*uRazao*uMapa.zw;          // da região em volta da flor para a tela
  if(any(lessThan(p,vec2(0.)))||any(greaterThan(p,uUsado))){ cor=vec4(0.); return; }
  vec3 s=vec3(0.); vec2 e=uRazao*uMapa.zw/128.*.5;
  for(int i=0;i<16;i++){
    vec2 o=vec2(float(i&3)-1.5,float(i>>2)-1.5)*e;
    vec3 c=texture(uFlor,clamp(p+o,vec2(0.),uUsado)).rgb*2.;
    float l=dot(c,vec3(.2126,.7152,.0722));
    s+=c*smoothstep(.34,.62,l);
  }
  cor=vec4(dot(s,vec3(.2126,.7152,.0722))/16.*vec3(1.75,.62,.42),1.);   // o brilho é sempre pêssego: creme espalhado sobre vinho puxa para o verde
}`;
export const BORRA_FS = CABECA + `
in vec2 vUv; out vec4 cor;
uniform sampler2D uTex; uniform vec2 uPasso;
void main(){
  // disco em espiral, num passe só
  vec3 s=texture(uTex,vUv).rgb; float w=1.;
  for(int i=1;i<20;i++){ float r=sqrt(float(i)/19.), a=float(i)*2.39996; float g=exp(-r*r*2.6); s+=texture(uTex,vUv+uPasso*r*vec2(cos(a),sin(a))).rgb*g; w+=g; }
  cor=vec4(s/w,1.);
}`;

/* ---------- acabamento ---------- */
export const FINAL_FS = CABECA + COMUM + `
in vec2 vUv; out vec4 cor;
uniform sampler2D uFundo, uFlor, uBrilho;
uniform vec2 uTela;          // px css
uniform vec3 uCentro;        // cx, cy, meio lado da região da flor (px css)
uniform vec2 uUsado;         // fração usada da textura
uniform vec2 uTexel;
uniform float uAmostra, uRazao, uGrao, uVeu;
uniform vec3 uFaixa;         // nome: centro y, meia altura, força
uniform vec2 uFaixaX;        // nome: esquerda, direita
uniform vec2 uLinha;         // do meio do nome até o botão: ali só passa texto pequeno
uniform vec2 uNome;          // força da proteção da linha de apoio; 1 se o texto é o nome, com degradê
uniform float uHalo, uObra;
uniform vec4 uPulso[4];      // ondas: x, y, raio (px css), força
uniform float uEst;          // largura da estria
uniform vec4 uDedo;          // cauda e ponta do rastro
uniform float uDedoF;
uniform vec4 uVerde;         // a saída: miolo da flor, raio que o verde já tomou (px css), força
const vec3 LUM=vec3(.2126,.7152,.0722);
// segura a luminância abaixo do teto; k = 0 não faz nada. Creme escurecido vira cinza,
// então quanto mais aperta, mais a cor desce para o vinho, como a rampa faria
vec3 segura(vec3 c, float teto, float k){
  float l=max(dot(c,LUM),1e-5), f=teto*(1.-exp(-l/teto)), a=1.-f/l;
  return mix(c,mix(c*f/l,vec3(.560,.0560,.0590)*(f/.1634),a*.85),k);
}
void main(){
  vec2 px=vec2(vUv.x,1.-vUv.y)*uTela;
  // ondas: a frente é uma lente que passa pelo vidro. Dobra as estrias e acende uma crista fina
  vec2 dob=vec2(0.), dof=vec2(0.); float crista=0., clarao=0.;
  // vista através da estria, a frente quebra em degraus como tudo que está atrás do canelado
  float ce=(px.x-uTela.x*.5)/uEst, ie=floor(ce); vec2 pe=vec2((ie+.5+(ce-ie-.5)*1.9)*uEst+uTela.x*.5,px.y);
  for(int i=0;i<4;i++){
    vec4 o=uPulso[i];
    if(o.w<=0.) continue;
    vec2 dv=pe-o.xy; float dl=length(dv), larg=mix(12.,40.,clamp(o.z/420.,0.,1.)), d=(dl-o.z)/larg;
    // a flor está na frente do canelado: nela a onda passa lisa e mais fraca
    vec2 df=px-o.xy; float lf=length(df), ef=(lf-o.z)/(larg*1.7);
    if(abs(ef)<3.) dof+=df/max(lf,1.)*exp(-ef*ef)*ef*o.w*9.*smoothstep(0.,60.,lf);
    if(d>3.||d<-5.) continue;
    float g=exp(-d*d);
    dob+=dv/max(dl,1.)*g*d*o.w*22.;
    float fina=(dl-o.z)/mix(1.6,4.2,clamp(o.z/420.,0.,1.));
    crista+=o.w*exp(-fina*fina)*mix(1.,.45,clamp(o.z/420.,0.,1.));
    clarao+=o.w*(d<0.?exp(d*1.1)*smoothstep(-5.,-1.5,d):exp(-d*d*1.6));      // atrás da frente a luz demora mais a sumir
  }
  vec2 pd=px+dob;
  vec3 c=texture(uFundo,vUv+vec2(dob.x,-dob.y)/uTela).rgb*(1.-.62*uObra);      // com pintura na tela, as estrias baixam a luz
  if(clarao+crista>.002||uDedoF>.004){
    float u=fract((pd.x-uTela.x*.5)/uEst), perfil=smoothstep(-.04,.60,u)*(1.-.70*smoothstep(.66,1.,u));
    c+=vec3(.701,.103,.0893)*clarao*.105*perfil+vec3(.873,.375,.250)*crista*(.035+.52*perfil);
    // rastro do dedo: brasa por trás do canelado
    vec2 pa=pd-uDedo.xy, ba=uDedo.zw-uDedo.xy; float h=clamp(dot(pa,ba)/max(dot(ba,ba),1.),0.,1.), dd=length(pa-ba*h);
    c+=uDedoF*(vec3(.701,.103,.0893)*exp(-dd*dd/2600.)*.26*perfil+vec3(.873,.375,.250)*exp(-dd*dd/260.)*.20*(.4+perfil))*mix(mix(1.,.25,smoothstep(0.,46.,length(ba))),1.,h);
  }
  vec2 pf=px+dof, q=vec2(pf.x-uCentro.x,uCentro.y-pf.y)/uCentro.z;
  {
    // halo vinho muito leve atrás da flor, para soltá-la do fundo
    float rh=length(q*vec2(1.,1.08));
    c+=vec3(.400,.0314,.0384)*uHalo*(exp(-rh*rh*2.6)*.030+exp(-rh*rh*9.)*.018);
    if(max(abs(q.x),abs(q.y))<1.){
      // quatro amostras: reduz a textura maior que a tela sem deixar degrau
      vec2 uv=vec2(pf.x,uTela.y-pf.y)/uTela*uUsado, e=uTexel*uAmostra; vec2 lo=uTexel*.5, hi=uUsado-uTexel*.5;
      vec4 f=uAmostra<=0.?texture(uFlor,clamp(uv,lo,hi)):.25*(texture(uFlor,clamp(uv+e,lo,hi))+texture(uFlor,clamp(uv-e,lo,hi))
                 +texture(uFlor,clamp(uv+vec2(e.x,-e.y),lo,hi))+texture(uFlor,clamp(uv+vec2(-e.x,e.y),lo,hi)));
      c=c*(1.-f.a)+f.rgb*2.;                // a textura guarda metade da luz
    }
    vec2 b=q/uRazao;
    if(max(abs(b.x),abs(b.y))<1.) c+=texture(uBrilho,b*.5+.5).rgb*.35;
  }
  // Leitura: atrás do nome a cena nunca passa do que dá 7:1 com a cor da letra naquele ponto.
  // O degradê do nome é o da interface: #F6F1E9 até 45%, depois desce a #A99C93.
  float dy=abs(px.y-uFaixa.x);
  float kn=uFaixa.z*(1.-smoothstep(uFaixa.y,uFaixa.y+uFaixa.y*.45+26.,dy));
  if(kn>0.){
    c=segura(c,.040,kn);                                       // em volta do nome: branda e igual para todos os lados
    kn=uFaixa.z*(1.-smoothstep(uFaixa.y-2.,uFaixa.y+16.,dy));   // na altura das letras: o que a cor de cada uma exige
    float larg=uFaixaX.y-uFaixaX.x;                            // um degradê só, também quando o nome quebra em duas linhas
    float t=clamp(((px.x-(uFaixaX.x+uFaixaX.y)*.5)/larg+.5+.05-.45)/.55,0.,1.);
    vec3 letra=lin(mix(vec3(.965,.945,.914),vec3(.663,.612,.576),t*uNome.y));
    // só onde há letra: para os lados a proteção se desfaz devagar
    kn*=1.-smoothstep(larg*.5+16.,larg*.5+60.,abs(px.x-(uFaixaX.x+uFaixaX.y)*.5));
    float te=(dot(letra,LUM)+.05)/7.9-.05;
    c=segura(c,.003*log(1.+exp(te/.003)),kn);                 // na ponta escura o teto chega a zero em curva, sem quina
  }
  float kl=uNome.x*smoothstep(uLinha.x,uLinha.x+uFaixa.y+4.,px.y)*(1.-smoothstep(uLinha.y-14.,uLinha.y+14.,px.y));
  if(kl>0.) c=segura(c,.0235,kl);
  // a ida para o WhatsApp: do miolo para fora, a mesma luz troca de cor. O brilho de cada ponto fica; brasa vira verde, creme vira menta
  if(uVerde.w>0.){
    float dv=length(px-uVerde.xy), dg=mix(dv,length(pe-uVerde.xy),.6), k=uVerde.w*(1.-smoothstep(uVerde.z*.72,uVerde.z+30.,dg)), m=min(c.g,c.b); m*=m;
    c=mix(c,vec3(.10*c.r+1.2*m,.86*c.r+.10*c.g,.21*c.r+.95*m),k);
    float ue=fract((pd.x-uTela.x*.5)/uEst), pe2=smoothstep(-.04,.60,ue)*(1.-.70*smoothstep(.66,1.,ue)), fr=(dg-uVerde.z)/(5.+uVerde.z*.022), fl=min(0.,dg-uVerde.z)/(30.+uVerde.z*.25);
    c+=vec3(.05,.52,.19)*uVerde.w*(exp(-fr*fr)*.55+step(dg,uVerde.z)*exp(fl*2.)*.10)*(.12+.88*pe2)*(1.-smoothstep(length(uTela)*.25,length(uTela)*.7,uVerde.z));
    c+=vec3(.012,.20,.055)*uVerde.w*exp(-dv*dv/(uCentro.z*uCentro.z*.55))*.22*smoothstep(0.,uCentro.z,uVerde.z);
  }
  vec2 v=(px-uTela*.5)/(uTela*.5);
  c*=1.-.25*smoothstep(.55,1.45,length(v))*1.0;
  // ombro suave: o ponto mais quente possível é o creme de luz, nunca branco
  const vec3 CR=vec3(.957,.774,.624);
  vec3 x=c/CR; vec3 k=vec3(.62);
  x=mix(x,k+(1.-k)*(1.-exp(-(x-k)/(1.-k))),step(k,x));
  c=pow(max(x*CR,0.),vec3(1./2.2));
  vec3 noite=vec3(.0431,.0196,.0157);
  c=mix(c,noite,uVeu);
  float g=aleat(gl_FragCoord.xy+uGrao)-aleat(gl_FragCoord.yx+uGrao+71.7);
  c+=g*.0175*(.55+.9*sqrt(max(c.r,0.)));
  cor=vec4(c,1.);
}`;

/* ---------- poeira ---------- */
export const POEIRA_VS = CABECA + `
layout(location=0) in vec4 aP;   // x, y (px css), tamanho, opacidade
layout(location=1) in float aZ;  // profundidade
uniform vec2 uTela; uniform float uDpr;
out float vA; out vec2 vPx; flat out float vZ;
void main(){ vA=aP.w; vPx=aP.xy; vZ=aZ; gl_Position=vec4(aP.x/uTela.x*2.-1.,1.-aP.y/uTela.y*2.,0.,1.); gl_PointSize=(aP.z+1.)*uDpr; }`;
export const POEIRA_FS = CABECA + `
in float vA; in vec2 vPx; flat in float vZ; out vec4 cor;
uniform sampler2D uFlor; uniform vec2 uTela, uUsado; uniform float uForca; uniform vec3 uTom;
void main(){
  float r=length(gl_PointCoord-.5)*2.;
  float m=smoothstep(1.,.35,r);
  float oc=1.;
  if(vZ<.67) oc=1.-.94*texture(uFlor,vec2(vPx.x,uTela.y-vPx.y)/uTela*uUsado).a;
  cor=vec4(uTom*m*vA*oc*uForca,0.);
}`;

/* ---------- gota de brasa ---------- */
export const GOTA_VS = CABECA + `
uniform vec4 uAB; uniform vec2 uRaios, uTela; out vec2 vPx;
void main(){
  float m=max(uRaios.x,uRaios.y)+46.;
  vec2 a=min(uAB.xy,uAB.zw)-m, b=max(uAB.xy,uAB.zw)+m;
  vPx=mix(a,b,vec2(float(gl_VertexID&1),float(gl_VertexID>>1)));
  gl_Position=vec4(vPx.x/uTela.x*2.-1.,1.-vPx.y/uTela.y*2.,0.,1.);
}`;
export const GOTA_FS = CABECA + COMUM + `
in vec2 vPx; out vec4 cor;
uniform sampler2D uFundo;
uniform vec4 uAB; uniform vec2 uRaios, uTela; uniform float uForca, uDpr;
// água: quase invisível no meio, onde se vê o fundo de cabeça para baixo; o que a desenha é a borda, um brilho e a luz que ela junta embaixo
void main(){
  vec2 pa=vPx-uAB.xy, ba=uAB.zw-uAB.xy;                    // A = cauda, B = cabeça
  float h=clamp(dot(pa,ba)/max(dot(ba,ba),1e-3),0.,1.);
  float r=max(mix(uRaios.x,uRaios.y,h*h*(3.-2.*h)),.01);
  vec2 e=pa-ba*h; float d=length(e)-r;
  float cob=smoothstep(.6/uDpr,-.6/uDpr,d);
  if(cob<=0.) discard;
  vec2 n=e/r; float l=min(length(n),1.), z=sqrt(1.-l*l), grande=smoothstep(1.2,4.5,r);
  vec2 lente=vPx-n*(26.+r*3.);
  vec3 c=pow(max(texture(uFundo,vec2(lente.x/uTela.x,1.-lente.y/uTela.y)).rgb*2.2,0.),vec3(1./2.2))*(.35+.65*z)+vec3(.17,.060,.060)*(1.-.55*z)*(.7+.6*n.y);
  float borda=pow(1.-z,2.2), cima=max(dot(n,vec2(-.50,-.866)),0.), baixo=max(dot(n,vec2(.42,.907)),0.);
  c+=vec3(.905,.865,.825)*borda*(.38+.62*cima*cima);
  c+=vec3(.93,.60,.50)*pow(baixo,3.)*smoothstep(.35,.80,l)*(1.-.6*smoothstep(.90,1.,l))*.95*grande;
  vec2 b=(vPx-uAB.zw)/max(uRaios.y,.01)-vec2(-.36,-.38); c+=vec3(.965,.945,.914)*exp(-dot(b,b)/.045)*1.1*grande;
  c+=vec3(.80,.74,.70)*(1.-grande)*.40;                    // cauda e respingo miúdo: só um fio claro
  cor=vec4(min(c,1.)*cob*uForca,0.);
}`;
