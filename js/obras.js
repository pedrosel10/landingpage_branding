// Pinturas famosas em domínio público, escritas com números na tela inteira.
// Celular e computador têm listas próprias: só carrega a que vai ser usada. Os arquivos em `pinturas/` são em tons de cinza (só a luz é usada),
// feitos a partir do Wikimedia Commons.
// Já estão no menor tamanho em que o desenho em números não muda. Trocou uma pintura? Use um nome de arquivo novo: o navegador guarda imagem por 30 dias.
// Em `adao.webp`, só as mãos e o alto do meio têm imagem; o resto é cinza liso, porque a página não usa.
//
// Enquadramento `em`: [u, v, l]. u, v: ponto da pintura que fica no meio da flor, de 0 a 1; l: largura da pintura, em larguras de tela
//   no celular e em alturas de tela no computador. Se faltar pintura em algum lado, ela cresce a partir da flor até cobrir a tela.
// `area`: o que vale da imagem, sem moldura. `inv` acende o que é escuro; `local` realça o contorno; `gama` acima de 1 escurece os meios-tons;
// `chao` apaga aos poucos o que fica abaixo da flor.
// `partes`: pedaços recortados da pintura, em raios da flor. `fundo`: [x0, y0, x1, y1, luz], o trecho dela que cobre a tela atrás deles.
const px = (lista) => lista.map(([x, y]) => [x / 2572, y / 1168]);
const FOTO = Object.fromEntries(['mona', 'noite', 'grito', 'onda', 'perola', 'auto', 'liberdade', 'atenas', 'caminhante', 'ceia', 'adao'].map((k) => [k, `pinturas/${k}.webp`]));
// as duas mãos do afresco, recortadas pelo contorno. `em`: onde fica a ponta do dedo [x, y], a largura e o giro
const MAO_ADAO = { dedo: [972 / 2572, 535 / 1168], recorte: px([[600, 548], [700, 520], [790, 484], [822, 470], [880, 480], [920, 492], [950, 512], [973, 537], [968, 546], [946, 530], [958, 556], [952, 564], [936, 548], [938, 562], [928, 566], [912, 545], [919, 560], [908, 562], [890, 534], [862, 532], [842, 520], [800, 560], [740, 596], [690, 612], [600, 628]]) };
const MAO_DEUS = { dedo: [984 / 2572, 529 / 1168], recorte: px([[983, 528], [1012, 517], [1040, 521], [1062, 510], [1100, 502], [1130, 490], [1200, 472], [1240, 462], [1300, 452], [1380, 408], [1440, 372], [1466, 440], [1400, 490], [1300, 545], [1235, 552], [1160, 548], [1128, 560], [1102, 568], [1086, 578], [1082, 600], [1070, 601], [1066, 578], [1058, 601], [1044, 602], [1036, 575], [1040, 562], [1030, 556], [1046, 542], [1032, 534], [1000, 537]]) };
const maos = (fundo, adao, deus) => ({ nome: 'A Criação de Adão', url: FOTO.adao, de: 0.02, ate: 0.97, gama: 0.8, fundo, partes: [{ ...MAO_ADAO, em: adao }, { ...MAO_DEUS, em: deus }] });
export const CELULAR = [
  { nome: 'Mona Lisa', url: FOTO.mona, local: 0.8, em: [0.47, 0.485, 1.3] },
  { nome: 'A Noite Estrelada', url: FOTO.noite, local: 0.8, em: [0.37, 0.455, 2.45] },
  { nome: 'O Grito', url: FOTO.grito, local: 1.2, area: [0.02, 0.02, 0.93, 0.98], em: [0.54, 0.31, 2.27] },
  { nome: 'A Grande Onda', url: FOTO.onda, inv: true, local: 0.4, em: [0.49, 0.455, 2.95] },
  { nome: 'Moça com Brinco de Pérola', url: FOTO.perola, local: 0.3, em: [0.50, 0.55, 1.75] },
  { nome: 'Autorretrato de Van Gogh', url: FOTO.auto, local: 0.9, em: [0.5, 0.52, 1.65] },
  { nome: 'A Liberdade Guiando o Povo', url: FOTO.liberdade, local: 0.7, em: [0.56, 0.44, 2.6] },
  { nome: 'Caminhante sobre o Mar de Névoa', url: FOTO.caminhante, inv: true, local: 1.1, chao: 0.6, em: [0.5, 0.63, 2.19] },
  // a nona não tem pétala: é de quem segura a flor e solta, e a flor fica entre os dois dedos
  maos([0.42, 0.01, 0.50, 0.30, 0.68], [0.66, 1.42, 34, -16], [-0.62, -1.36, 34, -16]),
];
export const COMPUTADOR = [
  { nome: 'Mona Lisa', url: FOTO.mona, local: 0.8, em: [0.683, 0.25, 2.86] },
  { nome: 'A Noite Estrelada', url: FOTO.noite, local: 0.8, em: [0.50, 0.46, 1.9] },
  { nome: 'O Grito', url: FOTO.grito, local: 1.2, area: [0.02, 0.02, 0.93, 0.98], em: [0.33, 0.5, 2.85] },
  { nome: 'A Grande Onda', url: FOTO.onda, inv: true, local: 0.4, em: [0.52, 0.5, 1.95] },
  { nome: 'A Última Ceia', url: FOTO.ceia, local: 0.9, em: [0.5, 0.5, 1.95] },
  { nome: 'Moça com Brinco de Pérola', url: FOTO.perola, local: 0.3, em: [0.655, 0.41, 2.65] },
  { nome: 'A Escola de Atenas', url: FOTO.atenas, local: 0.6, em: [0.5, 0.45, 1.85] },
  { nome: 'A Liberdade Guiando o Povo', url: FOTO.liberdade, local: 0.7, em: [0.5, 0.42, 1.85] },
  // a nona não tem pétala: é de quem segura a flor e solta, e a flor fica entre os dois dedos
  maos([0.30, 0.01, 0.50, 0.24, 0.68], [-1.02, 0.18, 20, 0], [1.02, -0.12, 20, 0]),
];
export const SEGREDO = 8;
