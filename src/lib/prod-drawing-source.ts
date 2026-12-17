import type { ScopeDrawing } from "./scope-drawings";

type Entry = { status: "duplicado" | "sem_imagem" } | {
  status: "unico"; width: number | null; height: number | null; room: string | null; page: number; image: number;
};

export function buildDrawingIndex(codes: string[], drawings: ScopeDrawing[]) {
  const entries: Record<string, Entry> = Object.create(null);
  const images: string[] = [];
  const imageIds = new Map<string, number>();
  const counts = new Map<string, number>();
  const key = (code: string) => code.toUpperCase().replace(/\s+/g, "");
  for (const code of codes) counts.set(key(code), (counts.get(key(code)) ?? 0) + 1);
  for (const [code, n] of counts) entries[code] = { status: n === 1 ? "sem_imagem" : "duplicado" };
  for (const drawing of drawings) {
    const code = key(drawing.code);
    if (counts.get(code) !== 1) continue;
    let image = imageIds.get(drawing.dataUrl);
    if (image === undefined) {
      image = images.length;
      images.push(drawing.dataUrl);
      imageIds.set(drawing.dataUrl, image);
    }
    entries[code] = { status: "unico", width: drawing.widthMm, height: drawing.heightMm,
      room: drawing.location, page: drawing.page, image };
  }
  return { entries, images };
}

export const drawingReasons = {
  vinculado: "Desenho vinculado",
  sem_pdf: "Envie o PDF Itens da Obra desta PROD.",
  sem_codigo: "Código ausente no PDF.",
  duplicado: "Mais de uma peça tem este código.",
  sem_imagem: "O PDF não tem um desenho identificável para esta peça.",
  divergente: "Confira as medidas e o ambiente da peça com o PDF.",
} as const;
export type DrawingStatus = keyof typeof drawingReasons;
export type DrawingSummary = {
  source: { file_name: string; source_hash: string } | null;
  byPiece: Record<string, DrawingStatus>;
  unavailable?: boolean;
};
