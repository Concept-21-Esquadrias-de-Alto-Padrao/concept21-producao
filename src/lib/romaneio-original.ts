import type { ExpeditionRomaneioRow } from "./expedition";
export type DesenhoDaObra = {
  piece_id: string;
  piece_code: string;
  location: string | null;
  dimensions: string;
  image: string;
};
function texto(s: string | undefined | null) {
  return (s || "").trim().normalize("NFD").replace(/\p{M}/gu, "").toUpperCase().replace(/\s+/g, " ");
}
export function comDesenhoOriginal(linha: ExpeditionRomaneioRow, originais: DesenhoDaObra[]): ExpeditionRomaneioRow {
  if (linha.drawingDataUrl) return linha;
  const encontrados = originais.filter(d => (!linha.pieceId || linha.pieceId === d.piece_id) && texto(linha.pieceCode) === texto(d.piece_code) && texto(linha.dimensions) === texto(d.dimensions) && texto(linha.location || "Não informado") === texto(d.location || "Não informado"));
  return encontrados.length === 1 ? {
    ...linha,
    drawingDataUrl: encontrados[0].image
  } : linha;
}
