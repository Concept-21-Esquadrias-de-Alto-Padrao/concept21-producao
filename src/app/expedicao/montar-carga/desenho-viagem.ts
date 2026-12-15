// Ilustração da partida, em uma grade de 140 × 56, compartilhada pela tela e pela via A4.
export const corVeiculo = { tinta: "#293437", sombra: "#CBD2CD", vidro: "#CEE4DF", laranja: "#E77C40", papel: "#FFFFFF" };
type Painel = { cor: string; pontos: [number, number][] };
const { papel, tinta, vidro, laranja } = corVeiculo;
export const carroceria: Painel[] = [
  { cor: papel, pontos: [[9, 8], [80, 8], [80, 37], [9, 37]] },
  { cor: laranja, pontos: [[9, 30], [80, 30], [80, 35], [9, 35]] },
  { cor: tinta, pontos: [[7, 37], [90, 37], [90, 42], [7, 42]] },
  { cor: laranja, pontos: [[84, 16], [103, 16], [115, 27], [124, 30], [126, 34], [126, 42], [118, 42], [114, 37], [105, 37], [101, 42], [84, 42]] },
  { cor: vidro, pontos: [[89, 19], [102, 19], [110, 27], [89, 27]] },
  { cor: papel, pontos: [[118, 31], [124, 32], [124, 34], [118, 34]] },
  { cor: tinta, pontos: [[121, 40], [128, 40], [128, 43], [121, 43]] }
];
export const vincos: [number, number, number, number][] = [
  [14, 12, 14, 26], [18, 12, 18, 26], [27, 12, 27, 26], [36, 12, 36, 26],
  [45, 12, 45, 26], [54, 12, 54, 26], [63, 12, 63, 26], [72, 12, 72, 26],
  [89, 29, 89, 36], [93, 30, 97, 30], [119, 37, 125, 37], [3, 49, 134, 49]
];
export const rodas = [25, 70, 110];
