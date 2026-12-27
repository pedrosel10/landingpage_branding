/* Quem decide a qualidade. Começa nítido, desce só com prova sustentada e volta logo que assenta.
   Olha a mediana do ritmo, nunca o pior quadro: um tranco (rede, coleta de memória, aplicativo ao fundo) não custa resolução.
   Nada muda com o dedo na tela. Cada nível: [resolução em relação à nativa, reflexos por raio]. */
export class Governador {
  constructor(niveis, i = 0) { this.niveis = niveis; this.i = i; this.gpu = 0; this.zerar(); this.bom = 0; this.paga = 2; this.sonda = 0; this.teima = 0; this.antes = 0; this.preso = 0; this.espera = 0.6; }
  get nivel() { return this.niveis[this.i]; }
  zerar() { this.q = []; this.soma = 0; }
  passo(dt, { dedo = false, movendo = false } = {}) {
    if (dt > 0.12) { this.zerar(); return; }               // aba que dormiu
    if (this.preso > 0) this.preso -= dt;
    if (this.espera > 0) { this.espera -= dt; return; }
    this.q.push(dt); this.soma += dt;
    if (this.soma < 0.5 || this.q.length < 8) return;
    const o = this.q.sort((a, b) => a - b), ms = o[o.length >> 1] * 1000, rapido = o[o.length >> 3] * 1000, dur = this.soma;
    this.zerar();
    const pesado = this.gpu ? this.gpu > 13 : ms > 19.5;
    if (pesado) {
      this.bom = 0;
      if (dedo || this.preso > 0) return;
      if (this.sonda > 0) { this.i++; this.sonda = 0; this.paga = Math.min(60, this.paga * 2.5); this.espera = 0.4; return; }     // subiu e não aguentou
      if (++this.teima < 2) return;                        // um segundo inteiro pesado, não um susto
      // baixou e o ritmo é o mesmo, sem um só quadro rápido: quem segura é o aparelho (economia de energia), não a flor
      if (!this.gpu && this.antes && ms > this.antes * 0.92 && rapido > 27) { this.i = this.de; this.preso = 45; this.antes = 0; this.teima = 0; return; }
      if (this.i < this.niveis.length - 1) { if (!this.antes) this.de = this.i; this.antes = ms; this.i++; this.espera = 0.4; }
      return;
    }
    this.teima = 0; this.antes = 0;
    if (this.sonda > 0 && (this.sonda -= dur) <= 0) this.paga = 2;     // subiu e ficou
    if (this.i === 0) return;
    this.bom += dur;
    if (dedo || movendo || this.bom < this.paga || (this.gpu && this.gpu > 8.5)) return;
    this.i--; this.sonda = 1.6; this.bom = 0; this.espera = 0.3;
  }
}
