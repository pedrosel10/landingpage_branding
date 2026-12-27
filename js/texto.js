// curvas do movimento da interface
const lim = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const trecho = (u, a, b) => lim((u - a) / (b - a));
export const entra = (x) => 1 - (1 - x) ** 3.4;
export const sai = (x) => x ** 2.6;
export const ameno = (x) => x * x * (3 - 2 * x);
