import { WHATSAPP, MENSAGEM } from './config.js';
import { Som } from './som.js';
import { medida, vigiar } from './medida.js';
import { Jornada } from './jornada.js';
import { trecho, ameno, entra, sai } from './texto.js';
import * as S from './cena/saida.js';

const $ = (s, r = document) => r.querySelector(s);
const raiz = document.documentElement;
const parametros = new URLSearchParams(location.search);
const reduzido = 'reduzido' in raiz.dataset;
const limita = (v, a, b) => Math.min(b, Math.max(a, v));
const mistura = (a, b, k) => a + (b - a) * k;
const guarda = {
  ler(onde, k) { try { return window[onde].getItem(k); } catch { return null; } },         // navegação privada
  por(onde, k, v) { try { v === null ? window[onde].removeItem(k) : window[onde].setItem(k, v); } catch { /* idem */ } },
};

const secao = $('#contato'), nome = $('#nome'), botao = $('#botao'), agua = $('.agua'), capsula = $('.capsula'), linha = $('.linha');
const atalho = $('#atalho'), rolar = $('#rolar'), botaoSom = $('#som'), tela = $('#cena');
const som = new Som();
// já esteve aqui em outro momento? A primeira chegada ao contato o cumprimenta, uma vez por visita
let reencontro = (() => { const antes = +guarda.ler('localStorage', 'veio'); guarda.por('localStorage', 'veio', Date.now()); return antes > 0 && Date.now() - antes > 36e5; })();
const vibra = (v) => { if (!reduzido) navigator.vibrate?.(v); };   // iPhone não tem: é sempre um extra
const comMouse = (e) => e.pointerType === 'mouse';

let cena = null;            // só existe depois de compilada
let fase = 'carregando';    // carregando | viva | fixa (sem a cena: só o contato, parado)
let ida = null;             // a caminho do WhatsApp: { s, r, de, foi, relogio, desde, antes }
let teclado = false;        // último comando veio do teclado?
let emCasa = false;         // parada no contato

/* ---------- roteiro da volta, o mesmo da tabela do CONTRATO.md.
   u vai de 0 (flor) a 1 (contato) a 2 (flor de novo) */
const ATO = {
  vistas: [.22, .54, .76],   // a flor se fecha, começa a desabrochar, assenta; cada momento com o seu sopro
  texto: [.88, 1.03],         // aqui os textos entram e saem; o tempo da entrada é do CSS, não do dedo
  gota: [.86, 1.22],         // toca e abre o botão; o botão termina de se recolher numa gota
};
const percurso = () => limita(medida.A * .95, 420, 860);   // px de dedo entre duas telas

const jornada = new Jornada({ percurso, seco: reduzido, aoMudar, aoAssentar });

/* um ponto da volta que avisa ao ser cruzado, uma vez por passagem: só rearma depois de se afastar */
function marco(ponto, avisar, folga = .06) {
  let antes = null, armado = true;
  return (t) => {
    if (antes === null || Math.abs(t - antes) > 1) { antes = t; return; }   // salto direto não conta
    const a = Math.floor((antes - ponto) / 2), b = Math.floor((t - ponto) / 2), x = (t - ponto) / 2;
    if (a !== b && armado) { armado = false; avisar(b > a ? 1 : -1); }
    if (Math.abs(x - Math.round(x)) * 2 > folga) armado = true;
    antes = t;
  };
}
const marcos = [
  marco(ATO.gota[0], (s) => gotejar(s > 0)),
  marco(ATO.gota[1], (s) => gotejar(s < 0)),
  marco(ATO.gota[0], (s) => som.gota?.(s > 0 ? 'entra' : 'sai')),
  marco(1.06, (s) => som.gota?.(s > 0 ? 'sai' : 'entra')),      // a água leva meio segundo sendo puxada: começa antes de a gota se soltar
  ...ATO.vistas.map((c, i) => marco(c - .06, () => som.palavra?.(i))),
];

function aoMudar(t, v) {
  if (fase !== 'viva') return;
  if (emCasa) sairDeCasa();
  rolou(t);
  if (reduzido) { pintar(t); return; }
  cena.jornada(t);
  som.jornada?.(t, v);
  for (const m of marcos) m(t);
  pintar(t);
}

function aoAssentar(t) {
  const onde = Math.abs(t) % 2 === 1 ? 'contato' : 'flor';
  if (fase === 'viva') {
    if (reduzido) { ancorar(); cena.fase(onde); }
    else { cena.jornada(t); cena.repouso(onde); }
  }
  som.fase?.(onde);
  raiz.dataset.tela = onde;
  emCasa = onde === 'contato';
  if (emCasa) { medir(); agendarPassagem(); porLink(); }      // a página pode ter ficado aberta da manhã até a noite
  else if (teclado && document.activeElement === botao) botao.blur();
  esperarOcio(assentos++ ? 4000 : 1200);
}

/* ---------- pintar a tela numa posição da volta. Nada aqui depende do que veio antes */
const sub = { a: -1 };
const lugares = { nome: null }, faixa = { left: 0, top: 0, width: 0, height: 0 };

// a cena escurece atrás do texto que estiver na tela
function avisarFaixa(lugar, y) {
  if (!cena) return;
  if (!lugar) return cena.faixa(null);
  faixa.left = lugar.x; faixa.top = lugar.y + y; faixa.width = lugar.l; faixa.height = lugar.a;
  cena.faixa(faixa);
}

function pintar(t) {
  const u = ((t % 2) + 2) % 2, px = percurso();
  if (reduzido) {
    const la = u === 1 ? 1 : 0;
    secao.style.opacity = la;
    botao.style.pointerEvents = la ? 'auto' : 'none';
    avisarFaixa(la ? lugares.nome : null, 0);
    return;
  }
  // Os textos entram e saem inteiros, numa transição do navegador: a cena pode pesar que eles não engasgam
  const [entrada, saida] = ATO.texto, onde = u < entrada ? 'antes' : u > saida ? 'depois' : 'dentro';
  if (!ida && secao.dataset.texto !== onde) mostrarTexto(onde);
  const dito = u > .9 && u < 1.015 ? 'sim' : 'nao';            // o texto do botão sai antes de o botão encolher
  if (!ida && botao.dataset.dito !== dito) botao.dataset.dito = dito;
  avisarFaixa(u > entrada - .04 && u < saida + .12 ? lugares.nome : null, 0);
  if (!ida) pintarBotao(u);      // a caminho do WhatsApp, quem cuida dele é quadroDaIda
}

/* o botão é água: a gota bate, espalha-se para os lados, ondula e assenta. Na saída, a água
   volta ao meio e se fecha numa gota de 14 px, esticada para baixo, que a cena solta e deixa cair */
function pintarBotao(u) {
  const [g0, g1] = ATO.gota, x = trecho(u, g0, 1), y = trecho(u, 1.02, g1);
  let ab, dx, dy, some = 0, pende = 0;
  if (u <= 1) {
    const nasce = ameno(Math.min(1, x / .14)), bate = x < 1 ? Math.exp(-x * 5.5) * Math.cos(x * 17) : 0;   // achata, estica, quase para
    ab = entra(limita((x - .06) / .66, 0, 1));
    dx = nasce * (1 + .13 * bate); dy = nasce * (1 - .3 * bate);
  } else {
    const fecha = ameno(trecho(y, .62, .95)), puxa = Math.sin(Math.PI * Math.min(1, y / .62)) * .1;
    ab = 1 - ameno(trecho(y, .32, .76));
    const menor = mistura(1, 14 / D.d, fecha);
    pende = ameno(trecho(y, .72, 1));                         // o peso: afina, estica e pende
    dx = (1 - puxa * .5) * menor * (1 - .14 * pende); dy = (1 + puxa) * menor * (1 + .3 * pende);
    some = trecho(y, .93, 1);
  }
  if (ab !== sub.a) { sub.a = ab; botao.style.setProperty('--a', ab.toFixed(4)); }
  agua.style.transform = `translate3d(0,${(pende * 4).toFixed(1)}px,0) scale(${dx.toFixed(4)},${dy.toFixed(4)})`;
  botao.style.setProperty('--zap', (u <= 1 ? 1 : 1 - trecho(y, .55, .8)).toFixed(3));   // a gota é só água
  agua.style.opacity = dx > .002 ? 1 - some : 0;             // opacity, não visibility: o leitor de tela precisa do texto
  const luz = u <= 1 ? ab : 1 - trecho(y, 0, .7);
  botao.style.setProperty('--luz', luz.toFixed(3));
  botao.style.pointerEvents = luz > .55 ? 'auto' : 'none';
}

// o instante em que a gota toca (entra) ou se solta do botão (sai)
const respingos = document.querySelectorAll('.respingo i');
function gotejar(entrou) {
  if (entrou && !reduzido) { const r = botao.getBoundingClientRect(); cena?.pulso(r.left + r.width / 2, r.top + r.height / 2, .55); }
  vibra(entrou ? 14 : 8);
  respingos.forEach((el, i) => {
    el.getAnimations().forEach((a) => a.cancel());
    const de = `scale(${entrou ? '.25,.2' : '1.5,1'})`, para = `scale(${entrou ? `${2.6 + i * .5},${1.5 + i * .25}` : '.3,.3'})`;
    el.animate([{ transform: de, opacity: 0 }, { opacity: entrou ? .8 - i * .25 : .5, offset: .16 }, { transform: para, opacity: 0 }],
      { duration: entrou ? 950 + i * 180 : 420, delay: i * (entrou ? 110 : 50), easing: 'cubic-bezier(.12,.7,.3,1)' });
  });
}

/* ---------- nome em letras. O leitor de tela continua lendo o nome inteiro */
function soletrar() {
  const texto = nome.textContent, falado = document.createElement('span');
  falado.className = 'palavras';
  falado.setAttribute('aria-hidden', 'true');
  for (const palavra of texto.split(' ')) {
    const p = document.createElement('span');
    p.className = 'palavra';
    for (const letra of palavra) {
      const s = document.createElement('span'), luz = document.createElement('i');
      s.className = 'letra'; s.textContent = luz.textContent = letra;
      s.append(luz); p.append(s);
    }
    falado.append(p);
  }
  nome.setAttribute('aria-label', texto);
  nome.replaceChildren(falado);
}

/* ---------- medidas. Só aqui se lê layout; o resto usa estes números */
let R = null, centros = [], D = { x: 0, y: 0, d: 44 };

function medir() {
  secao.classList.add('medindo');       // sem o deslocamento da entrada
  lerMedidas();
  secao.classList.remove('medindo');
}
function lerMedidas() {
  const r = botao.getBoundingClientRect();
  R = { x: r.left, y: r.top, l: r.width, a: r.height };
  const css = getComputedStyle(raiz), d = parseFloat(css.getPropertyValue('--bd')), br = parseFloat(css.getPropertyValue('--br'));
  D = { x: br + d / 2, y: r.height / 2, d };
  const nx = atual.nx, ny = atual.ny, n = nome.getBoundingClientRect();
  lugares.nome = { x: n.left - nx, y: n.top - ny, l: n.width, a: n.height };
  // o degradê do nome é um só por linha, cortado letra por letra
  const palavras = [...nome.querySelectorAll('.palavra')];
  if (!palavras.length) return;
  const umaLinha = getComputedStyle(palavras[0]).display === 'inline-block';
  const inicio = palavras[0].getBoundingClientRect().left, fim = palavras.at(-1).getBoundingClientRect().right;
  centros = palavras.flatMap((p) => {
    const q = p.getBoundingClientRect(), x0 = umaLinha ? inicio : q.left, x1 = umaLinha ? fim : q.right;
    return [...p.children].map((el) => {
      const c = el.getBoundingClientRect();
      el.style.setProperty('--gl', `${(x1 - x0).toFixed(1)}px`);
      el.style.setProperty('--gx', `${(x0 - c.left).toFixed(1)}px`);
      return { el, luz: el.lastElementChild, cx: c.left + c.width / 2 - nx, cy: c.top + c.height / 2 - ny, a: c.height, v: 0 };
    });
  });
}

// o disco nasce no centro da cápsula: é ali que a gota cai
function ancorar() {
  medir();
  cena?.ancora(new DOMRect(R.x + (R.l - D.d) / 2, R.y + (R.a - D.d) / 2, D.d, D.d), lugares.nome?.y);
}

/* ---------- botão: a brasa que se abre */
const disco = $('.disco'), acesa = $('.acesa'), fio = $('.fio'), quente = $('.quente'), anelLuz = $('.anel-luz i'), brasa = $('.brasa');
const FIO = 2;
const circulo = (r, x, y) => `circle(${Math.max(0, r).toFixed(1)}px at ${x.toFixed(1)}px ${y.toFixed(1)}px)`;

function lerCirculo() {
  const m = getComputedStyle(acesa).clipPath.match(/circle\(([\d.]+)(?:px|%)? at ([-\d.]+)(px|%) ([-\d.]+)(px|%)\)/);
  if (!m) return { r: 0, x: D.x, y: D.y };
  return { r: +m[1], x: m[3] === 'px' ? +m[2] : D.x, y: m[5] === 'px' ? +m[4] : D.y };
}
const alcance = (x, y) => Math.hypot(Math.max(x, R.l - x), Math.max(y, R.a - y)) + 2;

function abrir(de, para, ms) {
  const opcoes = { duration: ms, easing: 'cubic-bezier(.16,1,.3,1)' };
  for (const [el, sobra] of [[fio, FIO], [acesa, 0]]) {
    const raio = (r) => (r > 0 ? r + sobra : 0);
    el.getAnimations().forEach((a) => a.cancel());
    el.style.clipPath = circulo(raio(para.r), para.x, para.y);
    el.animate([{ clipPath: circulo(raio(de.r), de.x, de.y) }, { clipPath: el.style.clipPath }], opcoes);
  }
}

let aceso = false, porCima = false, comFoco = false;

function acender(x, y, ms = 520, parte = 1) {
  if (aceso) return;
  aceso = true;
  if (!R) medir();
  botao.classList.add('aceso');
  const agora = lerCirculo();
  abrir(agora.r > 1 ? agora : { r: 0, x, y }, { r: alcance(x, y) * parte, x, y }, ms);
  alvo.qx = x; alvo.qy = y;
  if (agora.r <= 1) { atual.qx = x; atual.qy = y; }   // o ponto quente nasce onde a luz entrou
  cena?.foco(1);
  if (parte === 1) som.hover?.();
  mover();
}

function apagar(x, y) {
  if (!aceso || porCima || comFoco) return;
  aceso = false;
  botao.classList.remove('aceso');
  const agora = lerCirculo();
  // já cheia: o centro pode mudar para o ponto de saída sem ninguém ver
  const de = agora.r >= alcance(agora.x, agora.y) - 4 ? { r: alcance(x, y), x, y } : agora;
  abrir(de, { r: 0, x, y }, 420);
  cena?.foco(proximidade * .35);
}

function sairDeCasa() {
  emCasa = false;
  porCima = false;
  if (document.activeElement !== botao) comFoco = false;
  botao.classList.remove('pressionado', 'perto');
  pararPassagem();
  avisar('');
  apagar(D.x, D.y);
  Object.assign(alvo, { tx: 0, ty: 0, rx: 0, ry: 0, bx: 0, by: 0, nx: 0, ny: 0 });
  proximidade = 0; px = py = -1e4;
  cena?.foco(0);
  mover();
}

// posição do ponteiro na cápsula, já descontado o deslocamento dela
const local = (e) => [limita(e.clientX - R.x - atual.tx, 0, R.l), limita(e.clientY - R.y - atual.ty, 0, R.a)];

botao.addEventListener('pointerenter', (e) => {
  if (!comMouse(e)) return;
  medir();
  porCima = true;
  acender(...local(e));
});
botao.addEventListener('pointerleave', (e) => {
  if (!comMouse(e)) return;
  porCima = false;
  botao.classList.remove('pressionado');
  apagar(...local(e));
});
botao.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  botao.classList.add('pressionado');
  som.pressionar?.();
  prender(e);
  if (!comMouse(e)) apertar(e);
});
for (const tipo of ['pointerup', 'pointercancel']) addEventListener(tipo, () => botao.classList.remove('pressionado'));

// Dedo: a brasa nasce sob ele e o acompanha; soltar em cima completa a luz, sair desiste
const FOLGA = 14;
const SEGURAR = 900;         // ms com o botão preso até oferecer o número. Bem mais que um toque demorado
let toque = null, cliqueEm = -1e4, recuo = 0;

function apertar(e) {
  if (toque) return;
  medir();
  const [x, y] = local(e);
  toque = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t: e.timeStamp, longe: 0, saiu: false };
  porCima = true; aceso = false; clearTimeout(recuo);
  pararPassagem();
  acender(x, y, 420, .5);
  vibra(6);
}
botao.addEventListener('pointermove', (e) => {
  if (!toque || e.pointerId !== toque.id) return;
  const dx = e.clientX - toque.x0, dy = e.clientY - toque.y0;
  toque.longe = Math.max(toque.longe, Math.hypot(dx, dy));
  if (toque.saiu) return;
  const fora = e.clientX < R.x - FOLGA || e.clientX > R.x + R.l + FOLGA || e.clientY < R.y - FOLGA || e.clientY > R.y + R.a + FOLGA;
  if (fora) return desistir(e);
  [alvo.qx, alvo.qy] = local(e);
  if (!reduzido) { alvo.tx = limita(dx * .09, -8, 8); alvo.ty = limita(dy * .12, -5, 5); }
  mover();
}, { passive: true });

/* Segurar o botão copia o número: é a saída de quem não tem o WhatsApp neste aparelho. A cópia acontece ao soltar,
   porque o iPhone só a aceita dentro do gesto. */
let preso = null;            // { id, x, y, relogio, valeu }
function prender(e) {
  largar();
  if (ida || !configurado || !emCasa) return;
  preso = { id: e.pointerId, x: e.clientX, y: e.clientY, valeu: false, relogio: setTimeout(() => {
    if (!emCasa) return largar();
    preso.valeu = true;
    const [x, y] = [limita(preso.x - R.x, 0, R.l), limita(preso.y - R.y, 0, R.a)];
    if (aceso) abrir(lerCirculo(), { r: alcance(x, y), x, y }, 420);      // a luz acaba de encher: valeu
    vibra(18);
    avisar('Solte para copiar o número', 12000);
  }, SEGURAR) };
}
function largar() { if (preso) { clearTimeout(preso.relogio); if (preso.valeu) avisar(''); preso = null; } }
addEventListener('pointermove', (e) => { if (preso && e.pointerId === preso.id && !preso.valeu && Math.hypot(e.clientX - preso.x, e.clientY - preso.y) > 12) largar(); }, { passive: true });
addEventListener('pointercancel', largar);
addEventListener('pointerup', (e) => {
  if (!preso || e.pointerId !== preso.id) return;
  const p = preso, dentro = e.clientX > R.x - FOLGA && e.clientX < R.x + R.l + FOLGA && e.clientY > R.y - FOLGA && e.clientY < R.y + R.a + FOLGA;
  if (!p.valeu || !dentro) return largar();
  setTimeout(() => { if (preso === p) preso = null; }, 80);      // o clique ainda vem e precisa saber que era para copiar
  copiarNumero();
});
// no Android, segurar um link abre o menu dele e cancela o gesto
botao.addEventListener('contextmenu', (e) => { if (preso && toque) e.preventDefault(); });

async function copiarNumero() {
  const visto = numero.replace(/^55(\d\d)(\d{4,5})(\d{4})$/, '($1) $2-$3');
  let copiou = false;
  try { await navigator.clipboard.writeText(`+${numero}`); copiou = true; } catch { /* sem permissão: o número fica à vista */ }
  som.petala?.(copiou ? 5 : 1); vibra([8, 40, 8]);
  avisar(copiou ? `${visto} copiado` : visto, copiou ? 5000 : 12000);
}

function desistir(e) {
  toque.saiu = true;
  porCima = false;
  botao.classList.remove('pressionado');
  Object.assign(alvo, { tx: 0, ty: 0 });
  apagar(limita(e.clientX - R.x, 0, R.l), limita(e.clientY - R.y, 0, R.a));
  mover();
}
// um toque é um toque, mesmo com o dedo escorregando um pouco: isso não é rolagem
const foiToque = (t, quando) => t.longe <= 24 && quando - t.t < 400;

botao.addEventListener('pointerup', (e) => {
  if (!toque || e.pointerId !== toque.id) return;
  const t = toque;
  if (foiToque(t, e.timeStamp)) t.saiu = false;
  Object.assign(alvo, { tx: 0, ty: 0 }); mover();
  if (!t.saiu) {
    const [x, y] = local(e);
    porCima = aceso = true;
    abrir(lerCirculo(), { r: alcance(x, y), x, y }, 220);
    recuo = setTimeout(() => { porCima = false; apagar(x, y); }, 900);
    // o navegador desiste do clique quando o dedo escorrega; a pessoa não
    if (preso?.valeu) { /* copiou: não abre */ }
    else if (t.longe > 10 && t.longe <= 32 && !ida) return void botao.click();      // já, dentro do gesto: o iPhone só abre o aplicativo assim
    else if (t.longe <= 10) setTimeout(() => { if (cliqueEm < t.t) botao.click(); }, 50);
  }
  setTimeout(() => { if (toque === t) toque = null; }, 80);   // o clique ainda vem depois e precisa saber se saiu
});
botao.addEventListener('pointercancel', (e) => {
  if (!toque || e.pointerId !== toque.id) return;
  if (!toque.saiu) desistir(e);
  toque = null;
});
botao.addEventListener('dragstart', (e) => e.preventDefault());

botao.addEventListener('focus', () => {
  if (!botao.matches(':focus-visible')) return;
  if (fase === 'viva') jornada.irPara(1);       // foco nunca fica numa coisa que não se vê
  medir();
  comFoco = true;
  acender(D.x, D.y);
});
botao.addEventListener('blur', () => { comFoco = false; botao.classList.remove('pressionado'); apagar(D.x, D.y); });
botao.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  if (e.repeat) return e.preventDefault();   // tecla presa não abre uma aba atrás da outra
  botao.classList.add('pressionado');
  if (!botao.href) botao.click();   // sem número não há link para o navegador acionar
});
botao.addEventListener('keyup', () => botao.classList.remove('pressionado'));

/* ---------- aproximação, inclinação e letras que cedem */
const ALCANCE = 180;
const zero = () => ({ tx: 0, ty: 0, rx: 0, ry: 0, bx: 0, by: 0, qx: 0, qy: 0, nx: 0, ny: 0 });
const alvo = zero(), atual = zero();
let proximidade = 0, andando = false, ultimo = 0, px = -1e4, py = -1e4;

addEventListener('pointermove', (e) => {
  if (!comMouse(e) || !emCasa || !R) return;
  px = e.clientX; py = e.clientY;
  const dx = px - (R.x + R.l / 2), dy = py - (R.y + R.a / 2);
  const fora = Math.hypot(Math.max(0, Math.abs(dx) - R.l / 2), Math.max(0, Math.abs(dy) - R.a / 2));
  const antes = proximidade;
  proximidade = limita(1 - fora / ALCANCE, 0, 1);
  const nx = limita(dx / (R.l / 2), -1, 1), ny = limita(dy / (R.a / 2), -1, 1), k = proximidade;
  botao.classList.toggle('perto', k > .15);
  if (!reduzido) {
    alvo.tx = nx * 8 * k; alvo.ty = ny * 4 * k;
    alvo.ry = nx * 6 * k; alvo.rx = -ny * 6 * k;
    alvo.bx = limita((px - R.x - D.x) * .16, -10, 30) * k; alvo.by = ny * 8 * k;
  }
  alvo.qx = limita(px - R.x, -40, R.l + 40); alvo.qy = limita(py - R.y, -40, R.a + 40);
  if (!aceso && Math.abs(proximidade - antes) > .004) cena?.foco(proximidade * .35);
  mover();
}, { passive: true });
raiz.addEventListener('pointerleave', () => {
  px = py = -1e4;
  if (porCima) return;
  proximidade = 0;
  botao.classList.remove('perto');
  Object.assign(alvo, { tx: 0, ty: 0, rx: 0, ry: 0, bx: 0, by: 0 });
  if (!aceso) cena?.foco(0);
  mover();
});

function mover() { if (!andando) { andando = true; ultimo = performance.now(); requestAnimationFrame(passo); } }
function passo(agora) {
  const dt = limita((agora - ultimo) / 1000, .001, .05); ultimo = agora;
  let resto = 0;
  const lento = 1 - Math.exp(-dt / .11), rapido = 1 - Math.exp(-dt / .06);
  for (const k in atual) {
    const d = alvo[k] - atual[k];
    atual[k] += d * (k[0] === 'q' ? rapido : lento);
    resto = Math.max(resto, Math.abs(d));
  }
  const a = atual;
  capsula.style.transform = `translate(${a.tx.toFixed(2)}px,${a.ty.toFixed(2)}px) rotateX(${a.rx.toFixed(2)}deg) rotateY(${a.ry.toFixed(2)}deg)`;
  brasa.style.transform = `translate(${a.bx.toFixed(1)}px,${a.by.toFixed(1)}px)`;
  nome.style.translate = `${a.nx.toFixed(2)}px ${a.ny.toFixed(2)}px`;
  quente.style.transform = anelLuz.style.transform = `translate(${a.qx.toFixed(1)}px,${a.qy.toFixed(1)}px)`;

  // as letras sobem e esquentam perto do ponteiro ou do dedo
  if (!reduzido) for (const c of centros) {
    const d = emCasa ? Math.hypot(px - c.cx, (py - c.cy) * .8) : 1e4, v = limita(1 - d / (c.a * 1.15), 0, 1) ** 2, f = v - c.v;
    if (Math.abs(f) < .002) continue;
    c.v += f * (f > 0 ? rapido : lento); resto = Math.max(resto, 1);
    if (c.v < .002) c.v = 0;
    c.el.style.transform = c.v ? `translateY(${(-c.v * c.a * .085).toFixed(2)}px)` : '';
    c.luz.style.opacity = (c.v * .85).toFixed(3);
  }
  if (resto > .02) requestAnimationFrame(passo); else andando = false;
}

// A gota caiu no lugar do botão: a onda dela sobe pelo texto e acende o nome letra por letra, da mais perto à mais longe
function mostrarTexto(onde) {
  const chegou = onde === 'dentro' && secao.dataset.texto === 'antes';
  if (chegou) {
    if (!R || !centros.length) medir();
    const x = R.x + R.l / 2, y = R.y + R.a / 2, longe = Math.max(345, ...centros.map((c) => Math.hypot(x - c.cx, y - c.cy) * 1.06));      // 345 px: até onde vai a onda da cena
    for (const c of centros) c.el.style.setProperty('--d', `${(.95 * (1 - (1 - Math.hypot(x - c.cx, y - c.cy) / longe) ** .28)).toFixed(3)}s`);
    ondaNasLetras(x, y, longe);
    if (reencontro && !ida) { reencontro = false; avisar(DE_NOVO, 4200); }
  }
  secao.dataset.texto = onde;
}

// a onda do toque passa por cada letra, que acende e balança quando ela chega
function ondaNasLetras(x, y, alcanca = 345) {
  if (reduzido) return;
  for (const c of centros) {
    const d = Math.hypot(x - c.cx, y - c.cy), r = d / alcanca;
    if (r >= .97) continue;
    const forca = 1 - r * .55, op = { duration: 760, delay: 950 * (1 - (1 - r) ** .28), easing: 'ease-out' };
    c.luz.animate([{ opacity: 0 }, { opacity: forca, offset: .16 }, { opacity: 0 }], op);
    c.el.animate([{ translate: '0 0' }, { translate: `${((c.cx - x) / (d + 1) * 5 * forca).toFixed(1)}px ${((c.cy - y) / (d + 1) * 7 * forca).toFixed(1)}px`, offset: .22 }, { translate: '0 0' }], op);
  }
}

/* ---------- parado, uma luz atravessa o botão a cada 6 a 8 s */
const passagens = document.querySelectorAll('.passagem i');
let proxima = 0;
function agendarPassagem() {
  clearTimeout(proxima);
  if (reduzido) return;
  proxima = setTimeout(() => {
    if (!emCasa) return;
    if (!aceso && !document.hidden) for (const el of passagens) {
      el.animate([
        { transform: 'translateX(0)', opacity: 0 }, { opacity: 1, offset: .18 }, { opacity: 1, offset: .7 },
        { transform: `translateX(${R.l + 140}px)`, opacity: 0 },
      ], { duration: 1500, easing: 'cubic-bezier(.45,.05,.35,1)' });
    }
    agendarPassagem();
  }, 6000 + Math.random() * 2000);
}
function pararPassagem() {
  clearTimeout(proxima);
  for (const el of passagens) el.getAnimations().forEach((a) => a.cancel());
}

/* ---------- gestos. Na vertical, a jornada, comece onde começar. De lado, a flor gira (é da cena).
   Só diferenças de clientY: a barra do navegador pode mexer na altura que o gesto não percebe */
const PE = 22;               // faixa do sistema embaixo
const LADO = 18;             // e dos lados, só para o gesto de voltar
let gesto = null, cedo = window.__cedo || false;

addEventListener('pointerdown', (e) => {
  if (gesto || !e.isPrimary || e.button > 0 || e.target.closest?.('#som')) return;
  const mouse = comMouse(e);
  gesto = { id: e.pointerId, alvo: e.target, x0: e.clientX, y0: e.clientY, y: e.clientY, rastro: [[e.timeStamp, e.clientY]], longe: 0, tipo: null, ancora: 0,
    preso: mouse ? botao.contains(e.target) : e.clientY > medida.pe - PE };
  if (!mouse && !botao.contains(e.target)) seguirNome(e);
  if (e.target === tela) ouvirGiro();
}, { passive: true });

addEventListener('pointermove', (e) => {
  const g = gesto;
  if (!g || e.pointerId !== g.id) return;
  const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
  g.rastro.push([e.timeStamp, e.clientY]);
  while (g.rastro.length > 2 && e.timeStamp - g.rastro[1][0] > 120) g.rastro.shift();
  g.y = e.clientY;
  g.longe = Math.max(g.longe, Math.hypot(dx, dy));
  // decide uma vez só, com a mesma regra da cena
  if (!g.tipo && g.longe > (comMouse(e) ? 4 : 7)) {
    g.tipo = Math.abs(dx) > Math.abs(dy) ? 'giro' : g.preso ? 'nada' : 'jornada';
    if (g.tipo === 'jornada') {
      if (toque && !toque.saiu) desistir(e);
      g.ancora = e.clientY;
      if (fase === 'viva' && !ida) jornada.pegar();
    }
  }
  if (g.tipo === 'jornada') { if (fase === 'viva' && !ida) jornada.puxar(g.ancora - e.clientY); }
  else if (!comMouse(e) && !botao.contains(g.alvo)) seguirNome(e, dx, dy);
}, { passive: true });

function soltarGesto(e) {
  const g = gesto;
  if (!g || e.pointerId !== g.id) return;
  gesto = null;
  if (!comMouse(e)) px = py = -1e4;
  Object.assign(alvo, { tx: 0, ty: 0, nx: 0, ny: 0 }); mover();
  if (g.tipo !== 'jornada') return;
  if (fase === 'carregando') { cedo = g.y < g.y0 - 30; return; }
  if (fase !== 'viva') return;
  if (toque && e.type === 'pointerup' && foiToque(toque, e.timeStamp)) return jornada.voltar();
  // velocidade dos últimos 120 ms, contados até o dedo sair: segurar parado a leva a zero, e um
  // aparelho lento, com poucos eventos, ainda reconhece o deslize
  const desde = g.rastro.find(([q]) => e.timeStamp - q <= 120) ?? g.rastro.at(-1), i = g.rastro.indexOf(desde), [q, y] = g.rastro[Math.max(0, i - 1)];
  jornada.soltar(e.type === 'pointerup' ? (y - g.y) / Math.max(16, e.timeStamp - q) : 0);
}
for (const tipo of ['pointerup', 'pointercancel']) addEventListener(tipo, soltarGesto);

// a barra do navegador nem deve se mexer: o arrasto é nosso, menos nas bordas laterais
let naBorda = false;
document.addEventListener('touchstart', (e) => { const x = e.touches[0].clientX; naBorda = x < LADO || x > medida.L - LADO; }, { passive: true });
document.addEventListener('touchmove', (e) => { if (e.cancelable && e.touches.length === 1 && (!naBorda || gesto?.tipo === 'jornada')) e.preventDefault(); }, { passive: false });
document.addEventListener('gesturestart', (e) => e.preventDefault());

addEventListener('wheel', (e) => {
  if (e.ctrlKey) return;
  if (e.cancelable) e.preventDefault();
  if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;       // de lado, a flor gira: é da cena
  const d = e.deltaY * (e.deltaMode === 1 ? 20 : e.deltaMode === 2 ? medida.A : 1);
  if (fase === 'carregando') { if (d > 0) cedo = true; return; }
  if (fase === 'viva' && !ida) jornada.roda(d, e.timeStamp);
}, { passive: false });

const PASSOS = { ArrowDown: 1, PageDown: 1, ' ': 1, ArrowUp: -1, PageUp: -1 };
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  teclado = true;
  if (fase !== 'viva' || ida) return;
  let s = PASSOS[e.key];
  if (e.key === ' ' && e.target.closest?.('button,#atalho')) return;
  if (e.key === ' ' && e.shiftKey) s = -1;
  if (e.key === 'Escape' && jornada.destino % 2) s = -1;
  if (e.key === 'Home') { e.preventDefault(); return jornada.irPara(0); }
  if (e.key === 'End') { e.preventDefault(); return jornada.irPara(1); }
  if (!s) return;
  e.preventDefault();
  if (!e.repeat) jornada.andar(s);
}, true);
addEventListener('pointerdown', () => { teclado = false; }, true);

atalho.addEventListener('click', (e) => {
  e.preventDefault();
  if (fase === 'carregando') cedo = true; else if (fase === 'viva') jornada.irPara(1);
  botao.focus({ preventScroll: true });
});

// a cena faz a onda e acende a pétala tocada; aqui, a nota, a vibração e as letras
function aoToque(x, y, i) {
  if (i >= 0) { som.petala?.(i); vibra(10); if (!emCasa && cena?.numeros.ir(i, x, y) === false) buscarObras(); }
  else { som.onda?.(x / medida.L, y / medida.A); vibra(6); }
  if (emCasa) ondaNasLetras(x, y);
}
/* ---------- o fundo de números: cada pétala forma uma pintura */
// as pinturas chegam com a página já viva, todas pedidas juntas e sem pressa; a conta de cada desenho espera a tela parar
const folga = () => new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(r, { timeout: 600 }) : setTimeout(r, 60)));
const baixar = (url) => new Promise((ok) => {
  const img = new Image(); img.fetchPriority = 'low';
  img.onload = () => ok(img); img.onerror = () => { console.warn('pintura não veio:', url); ok(null); }; img.src = url;
});
let busca = 0, buscando = false, rebusca = 0;
async function buscarObras() {
  if (buscando || navigator.connection?.saveData || !cena?.numeros) return;
  const n = cena.numeros, vez = ++busca, { obras } = n, fila = obras.map((_, i) => i).filter((i) => !n.mapas[i]);
  // outra tela (girou ou mudou de tamanho): refaz as contas e, se for o caso, busca a outra lista
  n.aoMudar = () => { busca++; buscando = false; clearTimeout(rebusca); rebusca = setTimeout(buscarObras, 400); };
  buscando = true;
  const vem = obras.map(({ url }, i) => (fila.includes(i) ? n.img[url] || baixar(url) : null));
  while (fila.length) {
    const [i] = fila.splice(Math.max(0, fila.indexOf(n.quer?.i)), 1), img = await vem[i];      // a que foi tocada passa na frente
    try { await img?.decode(); } catch { continue; }
    do await folga(); while (vez === busca && n.quer?.i !== i && (gesto || jornada.andando));
    if (vez !== busca) return;
    if (!img) continue;
    n.porImagem(obras[i].url, img); await n.preparar(i, folga);
    if (vez !== busca) return;
    if (medida.toque) n.porImagem(obras[i].url, null);      // no celular a imagem aberta sai da memória: fica só o mapa
  }
  buscando = false;
}
function aoPetala(i) { som.petala?.(i); vibra(8); }
function aoCompletar() { som.completar?.(); vibra([10, 50, 18]); }   // só um clarão: quem navega é o scroll

// nome e botão cedem na direção do dedo, com resistência
function seguirNome(e, dx = 0, dy = 0) {
  if (!emCasa || reduzido || !R) return;
  px = e.clientX; py = e.clientY;
  const mola = (d, teto) => teto * Math.tanh(d / 160);
  alvo.nx = mola(dx, 14); alvo.ny = mola(dy, 12);
  alvo.tx = mola(dx, 8); alvo.ty = mola(dy, 6);
  mover();
}

/* ---------- inclinar o aparelho: só onde não pede permissão */
if (medida.toque && !reduzido && typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission !== 'function') {
  let meio = null;
  addEventListener('deviceorientation', (e) => {
    if (e.gamma === null || !cena || document.hidden) return;
    // o repouso é como a pessoa segura; ele escorrega devagar até a posição nova
    meio ??= { g: e.gamma, b: e.beta };
    meio.g += (e.gamma - meio.g) * .01; meio.b += (e.beta - meio.b) * .01;
    const x = limita((e.gamma - meio.g) / 22, -1, 1), y = limita((e.beta - meio.b) / 22, -1, 1);
    cena.inclinar?.(x, y);
    if (emCasa && !gesto && !toque) { alvo.nx = x * 7; alvo.ny = y * 5; alvo.tx = x * 4; alvo.ty = y * 3; mover(); }
  });
}

/* ---------- ícone de scroll: a pétala segue o dedo, some no caminho e volta se a pessoa ficar parada */
let assentos = 0, ocioso = 0;
const verRolar = (sim) => rolar.classList.toggle('visivel', sim);
function rolou(t) {
  clearTimeout(ocioso);
  rolar.style.setProperty('--t', (t - Math.floor(t)).toFixed(3));
  if (Math.abs(t - Math.round(t)) > .2) verRolar(false);
}
function esperarOcio(ms = 4000) {
  clearTimeout(ocioso);
  ocioso = setTimeout(() => { if (fase === 'viva' && !jornada.andando && !gesto) verRolar(true); else if (fase === 'viva') esperarOcio(); }, ms);
}

/* ---------- clique: o link abre sozinho, na hora. Aqui só se comemora */
const numero = String(WHATSAPP).replace(/\D/g, '');
const configurado = numero.length >= 10 && numero.length <= 15;
const saudacao = (h = new Date().getHours()) => (h >= 5 && h < 12 ? 'Bom dia' : h >= 12 && h < 18 ? 'Boa tarde' : 'Boa noite');
const porLink = () => { if (configurado) botao.href = `https://wa.me/${numero}?text=${encodeURIComponent(MENSAGEM.replace('{oi}', saudacao()))}`; };
if (configurado) porLink();
else { botao.removeAttribute('href'); botao.tabIndex = 0; botao.setAttribute('role', 'link'); }
// Navegador de dentro de aplicativo pode ignorar abas novas: lá o link troca de página, que sempre funciona
if (/Instagram|FBAN|FBAV|FB_IAB|Barcelona|Line\/|musical_ly|BytedanceWebview|Snapchat|Pinterest|LinkedInApp|; wv\)/i.test(navigator.userAgent)) botao.removeAttribute('target');

/* ---------- a ida: o botão vira uma gota verde, salta para dentro da flor e ela desabrocha à volta do símbolo.
   O iPhone só abre o aplicativo direto se a página sair até 1 s depois do toque: lá ela sai no meio do desabrochar,
   e o resto acontece por baixo do aplicativo abrindo. Nos outros, espera a flor inteira. */
const safari = /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Android/.test(navigator.userAgent);
const SAIR = safari ? .88 : 1.4;

const FORA = 5000;           // ms longe da página que já contam como conversa aberta
const DE_VOLTA = 'Que bom te ver de volta', DE_NOVO = 'Que bom te ver de novo', NAO_ABRIU = 'Não abriu? Segure e copie o número';

function irAoWhatsApp() {
  if (!ida) return;
  clearTimeout(ida.relogio);
  ida.foi = performance.now();
  const aqui = medida.toque || !botao.target, aba = aqui ? null : window.open(botao.href, '_blank');
  if (aba) aba.opener = null; else location.href = botao.href;
  ida.aba = !!aba; ida.saiu = 0;
  ida.relogio = setTimeout(voltarDaIda, 6000);      // nada abriu: o botão volta sozinho
}
/* A gota com o símbolo é uma peça só, desenhada uma vez no tamanho em que vai pousar na flor: dali em diante o navegador só a
   move e a escala. Nada de recorte ou cor animados dentro dela, que o Safari pinta pela metade. */
const nave = document.createElement('span');
nave.className = 'nave'; nave.setAttribute('aria-hidden', 'true'); nave.append($('.zap').cloneNode(true));
document.body.append(nave);

function partir() {
  const agora = performance.now(), pousa = S.pouso(medida.L, medida.A);
  ida = { s: 0, r: 0, de: null, foi: 0, desde: agora, antes: agora, d: Math.round(pousa.R * S.MIOLO * 2), relogio: setTimeout(irAoWhatsApp, SAIR * 1000) };
  nave.style.width = nave.style.height = `${ida.d}px`; nave.style.fontSize = `${ida.d / 100}px`; nave.style.visibility = 'visible';
  clearTimeout(recuo); pararPassagem(); verRolar(false);
  if (jornada.andando) jornada.irPara(1);
  porCima = comFoco = false; apagar(D.x, D.y);
  Object.assign(alvo, { tx: 0, ty: 0, rx: 0, ry: 0, bx: 0, by: 0, nx: 0, ny: 0 }); mover();
  som.partida?.(S.BATE);
  requestAnimationFrame(quadroDaIda);
}
function voltarDaIda() {
  if (!ida || ida.de || ida.s < S.BATE) return;
  clearTimeout(ida.relogio);
  ida.de = S.ida(ida.s); ida.r = 0;
}
// ficou fora tempo de conversar, ou voltou logo porque nada abriu? Com a conversa em outra janela ao lado, silêncio.
// Só se decide no fim da volta: o relógio de voltarDaIda pode vencer com a página ainda escondida
function fraseDaVolta() {
  const fora = ida.saiu ? (ida.voltou ?? Date.now()) - ida.saiu : 0;
  return fora > FORA ? DE_VOLTA : ida.foi && (fora || !ida.aba) ? NAO_ABRIU : '';
}
function quadroDaIda(agora) {
  if (!ida) return;
  const dt = limita((agora - ida.antes) / 1000, 0, .034), indo = !ida.de; ida.antes = agora;
  const era = indo ? ida.s : ida.r, t = era + dt; if (indo) ida.s = t; else ida.r = t;
  if (!indo && t >= S.VOLTA) {
    cena.partida(S.volta(S.VOLTA, ida.de)); cena.partida(null);
    const dizer = fraseDaVolta();
    ida = null; nave.style.visibility = 'hidden'; nave.style.opacity = 0;
    pintar(jornada.t);
    if (emCasa) { agendarPassagem(); if (dizer) avisar(dizer, 6000); }
    return;
  }
  const flor = indo ? S.ida(t) : S.volta(t, ida.de), g = indo ? S.gotaIda(t) : S.gotaVolta(t), c = cena.partida(flor);
  const passou = (q) => era < q && t >= q;
  if (indo) {
    if (passou(S.BATE)) { cena.impacto(); vibra([18, 30, 10]); }
    secao.dataset.texto = t > .03 ? 'depois' : 'dentro';
    botao.dataset.dito = 'nao';
    botao.style.setProperty('--a', g.a.toFixed(4)); botao.style.setProperty('--luz', (1 - trecho(t, 0, .25)).toFixed(3));
    agua.style.opacity = g.botao; disco.style.opacity = 1 - g.alfa;
  } else {
    if (passou(S.CAI)) { gotejar(true); som.gota?.('entra', { forca: .7 }); }
    disco.style.opacity = 1;
    if (passou(S.CAI + .04)) { secao.dataset.texto = 'antes'; mostrarTexto('dentro'); }
    if (t > S.CAI + .34) botao.dataset.dito = 'sim';
    pintarBotao(ATO.gota[0] + (1 - ATO.gota[0]) * trecho(t, S.CAI, S.VOLTA - .15));      // o mesmo desabrochar de quando a gota da flor cai aqui
  }
  if (c && R) {
    // do disco do botão ao meio dele, e dali ao miolo da flor
    const bx = R.x + mistura(D.x, R.l / 2, g.lado), by = R.y + R.a / 2, x = mistura(bx, c.x, g.sobe), y = mistura(by, c.y, g.sobe);
    const d = g.tam < 1 ? mistura(D.d, R.a, g.tam) : mistura(R.a, c.R * S.MIOLO * 2, g.tam - 1), e = d / ida.d;
    nave.style.transform = `translate3d(${(x - ida.d / 2).toFixed(2)}px,${(y - ida.d / 2).toFixed(2)}px,0) scale(${(e * g.sx).toFixed(4)},${(e * g.sy).toFixed(4)})`;
    nave.style.opacity = g.alfa.toFixed(3);
    flor.x = x; flor.y = y;      // a luz verde sai da gota, e volta para ela
  }
  requestAnimationFrame(quadroDaIda);
}
// de volta à página: um respiro, e tudo se desfaz até ser botão outra vez
const voltou = () => {
  if (!ida?.foi) return;
  if (document.hidden) { ida.saiu ||= Date.now(); return; }      // Date.now: performance.now() para com o iPhone dormindo
  ida.voltou = Date.now();
  setTimeout(voltarDaIda, 500);
};
document.addEventListener('visibilitychange', voltou);
addEventListener('pageshow', (e) => { if (e.persisted) voltou(); });
// o símbolo no meio da flor também é botão: quem toca de novo não espera
addEventListener('click', (e) => { if (ida && !botao.contains(e.target) && !botaoSom.contains(e.target) && performance.now() - (ida.foi || ida.desde) > 450) irAoWhatsApp(); });

botao.addEventListener('click', (e) => {
  if (toque?.saiu || preso?.valeu) return e.preventDefault();   // arrastou para fora: desistiu; segurou: copiou o número
  if (ida) { e.preventDefault(); if (performance.now() - (ida.foi || ida.desde) > 450) irAoWhatsApp(); return; }      // com pressa: vai já
  // o segundo clique de um duplo não abre outra aba
  if (e.timeStamp - cliqueEm < 600) return e.preventDefault();
  cliqueEm = e.timeStamp;
  if (!configurado) return avisar('Falta configurar o número do WhatsApp');
  // sem internet a troca de página daria num erro. Avisa uma vez; se a pessoa insistir, vai
  if (navigator.onLine === false && !semRede) { semRede = true; e.preventDefault(); return avisar('Você está sem internet agora', 6000); }
  guarda.por('sessionStorage', 'foi', Date.now());     // se a página for trocada e recarregada na volta, abre no contato
  if (!R) medir();
  som.clique?.();
  vibra(12);
  // outra aba de propósito, movimento reduzido ou sem a cena: o link abre sozinho, na hora
  if (reduzido || !cena || fase !== 'viva' || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  partir();
});

let semRede = false;
addEventListener('online', () => { if (semRede && emCasa && !ida) avisar('A internet voltou'); semRede = false; });

let fimDoAviso = 0;
function avisar(texto, ms = 4000) {
  clearTimeout(fimDoAviso);
  linha.classList.toggle('avisando', !!texto);
  if (!texto) return;
  const aviso = $('#aviso');
  aviso.textContent = '';                       // repetir o clique repete o anúncio
  requestAnimationFrame(() => { aviso.textContent = texto; });
  fimDoAviso = setTimeout(() => avisar(''), ms);
}

/* ---------- som
   Só pode nascer num gesto. Nasce ao soltar o primeiro toque, menos se ele for no WhatsApp ou
   no próprio botão de som. Quem desligou não ouve de novo na próxima visita. */
const mostrarSom = () => botaoSom.setAttribute('aria-pressed', som.ligado);
let mexeuNoSom = guarda.ler('localStorage', 'som') === 'nao';

botaoSom.addEventListener('click', () => {
  mexeuNoSom = true;
  querSom = false;
  som.ligado ? som.desligar() : som.ligar();
  guarda.por('localStorage', 'som', som.ligado ? 'sim' : 'nao');
  mostrarSom();
});
function primeiroGesto(e) {
  if (mexeuNoSom) return;
  if (e.type === 'click' && !e.detail) return;                    // teclado e leitor de tela não ligam som sem querer
  if (e.target.closest?.('#botao,#som')) return;
  mexeuNoSom = true;
  if (somPronto) ligarSom(); else { querSom = true; som.destravar?.(); }   // montar o áudio agora travaria o gesto; liberar, não
}
let somPronto = false, querSom = false;
function ligarSom() {
  if (som.ligado) return;
  som.ligar();
  if (fase !== 'carregando') som.fase?.(jornada.destino % 2 ? 'contato' : 'flor');
  mostrarSom();
}
/* criar o áudio ocupa uns 0,13 s: só com a tela parada há 0,8 s, sem dedo nem jornada andando */
let mexeuEm = 0;
for (const tipo of ['pointerdown', 'pointermove', 'wheel', 'keydown']) addEventListener(tipo, () => { mexeuEm = performance.now(); }, { capture: true, passive: true });
function prepararSom() {
  if (guarda.ler('localStorage', 'som') === 'nao') return;
  if (navigator.connection?.saveData && !querSom) return void setTimeout(prepararSom, 1000);   // sem gastar os dados de quem pediu economia
  const girando = Math.abs(cena?.estado?.velocidade ?? 0) > 8, parada = !gesto && !jornada.andando && !girando && !document.hidden;
  if (fase === 'carregando' || !parada || performance.now() - mexeuEm < 800) return void setTimeout(prepararSom, 250);
  Promise.resolve(som.preparar?.()).then(() => { somPronto = true; if (querSom) ligarSom(); });
}
for (const tipo of ['touchend', 'click']) addEventListener(tipo, primeiroGesto, { capture: true, passive: true });

// o som acompanha a velocidade da flor enquanto ela gira
let ouvindoGiro = false;
function ouvirGiro() {
  if (ouvindoGiro || !som.girar) return;
  ouvindoGiro = true;
  const segue = () => {
    const v = Math.abs(cena?.estado?.velocidade ?? 0), vivo = som.ligado && !jornada.andando && (gesto || v > 4);
    som.girar(vivo ? v : 0);
    vivo ? requestAnimationFrame(segue) : (ouvindoGiro = false);
  };
  segue();
}

/* ---------- janela */
document.addEventListener('visibilitychange', () => { som.dormir(document.hidden); });   // a cena cuida de si

function avisarCena(c = cena) {
  c?.tela({ l: medida.L, a: medida.A, aMax: medida.palco });
}
// largura nova: outra tela. É o único caso em que tudo é medido e cortado de novo
function refazer() {
  avisarCena();
  if (!R) return;
  ancorar();
  if (aceso) for (const [el, sobra] of [[fio, FIO], [acesa, 0]]) {
    el.getAnimations().forEach((a) => a.cancel());
    el.style.clipPath = circulo(alcance(D.x, D.y) + sobra, D.x, D.y);
  }
}
// só o pé sobe, com o dedo fora da tela, e só o bastante para o botão e o ícone caberem; a âncora
// acompanha quando ele para
function subirPe() {
  const vao = raiz.dataset.forma === 'deitada' ? 24 : 100, fundo = secao.offsetTop + botao.offsetTop + botao.offsetHeight;
  raiz.style.setProperty('--pe', `${medida.pe}px`);
  raiz.style.setProperty('--sobe', `${Math.max(0, fundo + vao - medida.pe)}px`);
  setTimeout(() => { ancorar(); if (fase === 'viva') pintar(jornada.t); }, 560);
}
vigiar({ aoMudar: refazer, aoPe: subirPe, dedoNaTela: () => !!gesto || !!toque || jornada.andando });

// volta pelo histórico: a página reaparece como foi congelada, talvez no meio de um toque
addEventListener('pageshow', (e) => {
  if (!e.persisted) return;
  gesto = toque = null; porCima = false;
  if (jornada.modo === 'dedo') jornada.voltar();
  botao.classList.remove('pressionado');
  apagar(D.x, D.y);
});

/* ---------- carregamento
   Quem espera é a gota do index.html: ela pinga até a cena e as fontes ficarem prontas, e a seguinte se abre na flor. */
function semCena(erro) {
  if (fase === 'fixa') return;
  dissolverGota();
  console.info('Página sem a cena 3D:', erro?.message ?? erro);
  fase = raiz.dataset.fase = 'fixa';
  raiz.dataset.semCena = '';
  cena = null;
  jornada.ir(1, { ja: true });
  try { window.__cena?.destruir(); } catch { /* nem chegou a montar */ }
  largarEstilos();
  secao.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 700, delay: 150, fill: 'backwards', easing: 'ease-out' });
  clearTimeout(ocioso); verRolar(false);
  medir();
}
// o CSS sozinho já é o contato em repouso
function largarEstilos() {
  for (const el of [secao, nome, linha, agua, botao]) for (const p of ['opacity', 'transform', 'translate', 'pointer-events', '--a', '--tx', '--luz', '--zap']) el.style.removeProperty(p);
  delete secao.dataset.texto; delete botao.dataset.dito;
}

// espera contada só com a página à vista
function prazo(ms, acao) {
  let falta = ms, antes = performance.now();
  const id = setInterval(() => {
    const agora = performance.now();
    if (!document.hidden) falta -= Math.min(agora - antes, 500);
    antes = agora;
    if (falta <= 0) { clearInterval(id); acao(); }
  }, 250);
  return () => clearInterval(id);
}
const gota = document.getElementById('gota');
// quando ela não vira a flor: volta do WhatsApp, página sem cena
function dissolverGota() {
  if (!gota) return;
  gota.style.display = 'block';
  gota.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, fill: 'forwards' }).finished.then(() => gota.remove());
}
const LIMITE = 12000;   // sem a cena até aqui, a pessoa segue para o contato
let guardaContexto = () => {};
tela.addEventListener('webglcontextlost', () => {
  guardaContexto();
  guardaContexto = prazo(4000, () => semCena('o aparelho não devolveu o contexto gráfico'));
});
tela.addEventListener('webglcontextrestored', () => guardaContexto());

async function carregar() {
  const atrasado = 'simples' in raiz.dataset;   // o módulo demorou e o contato pronto já está na tela
  delete raiz.dataset.simples;
  soletrar();
  medir();
  if (atrasado) { fase = 'fixa'; emCasa = true; agendarPassagem(); document.fonts.ready.then(medir); return; }
  pintar(0);

  let nova = null;
  const fontes = Promise.race([
    Promise.all(['300 100px', '450 29px'].map((f) => document.fonts.load(`${f} "Inter Tight"`, 'Pedro Selestrim'))),
    new Promise((r) => setTimeout(r, 3000)),
  ]).catch(() => {});

  const chegou = prazo(LIMITE, () => semCena('a cena demorou demais'));
  try {
    const { Cena } = await import('./cena.js');
    if (fase === 'fixa') return;
    nova = new Cena(tela, { reduzido, aoGirar() {}, aoPetala, aoCompletar, aoToque, aoSegurar: (sim) => { if (sim) vibra(12); } });
    avisarCena(nova);
    window.__cena = nova;
    await nova.iniciar();
    // criar o áudio trava a tela por um instante: melhor agora, atrás da gota, do que com a flor viva
    if (guarda.ler('localStorage', 'som') !== 'nao') await Promise.race([som.adiantar?.(), new Promise((r) => setTimeout(r, 900))]).catch(() => {});
  } catch (erro) {
    chegou();
    return semCena(erro);
  }
  chegou();
  if (fase === 'fixa') return;

  // voltou do WhatsApp e a página foi recarregada: direto onde estava
  const voltou = performance.getEntriesByType('navigation')[0]?.type === 'back_forward' && +guarda.ler('sessionStorage', 'foi');
  guarda.por('sessionStorage', 'foi', null);
  const salto = parametros.get('fase') || (voltou ? 'contato' : null);
  await fontes;
  if (fase === 'fixa') return;
  cena = nova;
  ancorar();
  if (salto === 'contato' || salto === 'flor') {
    cena.fase(salto, { duracao: 0 });
    tela.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, easing: 'ease-out' });
    dissolverGota();
    comecar(salto === 'contato' ? 1 : 0);
    if (voltou && salto === 'contato') avisar(Date.now() - voltou > FORA + 3000 ? DE_VOLTA : NAO_ABRIU, 6000);
    return;
  }
  await cena.fase('flor');
  gota?.remove();
  if (fase === 'fixa') return;
  comecar(0);
  if (cedo) jornada.ir(1);
}
function comecar(t) {
  fase = raiz.dataset.fase = 'viva';
  jornada.ir(t, { ja: true });
  pintar(t);
}
// também avisa ao script do <head> que a página assumiu o comando
window.__ui = { jornada, medida, ATO, get som() { return som.estado; }, get fase() { return fase; }, get t() { return jornada.t; }, get s() { return ida?.s; }, get r() { return ida?.r; }, voltarDaIda };
carregar().then(() => { setTimeout(prepararSom, 900); setTimeout(buscarObras, 500); });
