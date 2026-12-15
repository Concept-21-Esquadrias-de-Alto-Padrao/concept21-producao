import { expect, it } from "vitest";
import { comDesenhoOriginal, type DesenhoDaObra } from "./romaneio-original";
import type { ExpeditionRomaneioRow } from "./expedition";
it("usa o desenho do próprio item e preserva a imagem congelada da emissão", () => {
  const linha: ExpeditionRomaneioRow = {
    pieceId: "p1",
    pieceCode: "J1",
    dimensions: "100 x 200 mm",
    location: "Suíte",
    index: 1,
    quantity: 1,
    description: "Janela",
    observations: "",
    volumes: 1
  };
  const proprio: DesenhoDaObra = {
    piece_id: "p1",
    piece_code: "J1",
    location: "SUITE",
    dimensions: "100 x 200 mm",
    image: "data:image/png;base64,teste"
  };
  const outro = {
    ...proprio,
    piece_id: "p2",
    image: "incorreto"
  };
  expect(comDesenhoOriginal(linha, [outro, proprio]).drawingDataUrl).toBe(proprio.image);
  expect(comDesenhoOriginal(linha, [outro]).drawingDataUrl).toBeUndefined();
  expect(comDesenhoOriginal({
    ...linha,
    pieceId: undefined
  }, [outro, proprio]).drawingDataUrl).toBeUndefined();
  expect(comDesenhoOriginal({
    ...linha,
    drawingDataUrl: "imagem da emissão"
  }, [proprio]).drawingDataUrl).toBe("imagem da emissão");
});
