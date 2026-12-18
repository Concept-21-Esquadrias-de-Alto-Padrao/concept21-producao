import sharp from "sharp";
import pdf, { type PdfPage, type PdfPixels } from "pdf-parse/lib/pdf.js/v2.0.550/build/pdf.js";

export type ScopeDrawing = {
  code: string;
  location: string | null;
  widthMm: number | null;
  heightMm: number | null;
  /** Página que contém a imagem, mesmo quando a linha da peça está na página seguinte. */
  page: number;
  dataUrl: string;
};

type Piece = { piece_code: string; width_mm: number | null; height_mm: number | null; location: string | null };
type Cell = { x: number; y: number; text: string };
type Tile = { top: number; height: number; width: number; id: string };
type Raster = Pick<ScopeDrawing, "dataUrl" | "page">;
const maxPixels = 3_000_000;
const clean = (value: string) => value.replace(/\s+/g, " ").trim();
const compactCode = (s: string) => s.toUpperCase().replace(/\s+/g, "");
const room = (s: string | null) => clean(s ?? "").replace(/"\s*([^"]*?)\s*"/g, '"$1"')
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();

export function matchScopeDrawing(drawings: readonly ScopeDrawing[], piece: Piece): ScopeDrawing | null {
  const code = compactCode(piece.piece_code);
  if (!code || !piece.width_mm || !piece.height_mm) return null;
  const location = room(piece.location);
  const found = drawings.filter(item => compactCode(item.code) === code
    && item.widthMm === Number(piece.width_mm) && item.heightMm === Number(piece.height_mm)
    && room(item.location) === location);
  // Mesmo código em mais de um ambiente sem identificação inequívoca não autoriza o vínculo.
  return found.length === 1 ? found[0] : null;
}

// Use PNG com paleta compacta para os traços. Reserve a paleta completa para imagens
// com muitos tons e mantenha o formato aceito pelo cadastro de desenhos da PROD.
async function encode(tiles: PdfPixels[]): Promise<string | null> {
  const { width, kind } = tiles[0];
  const height = tiles.reduce((total, tile) => total + tile.height, 0);
  const channels = kind === 2 ? 3 : kind === 3 ? 4 : 0;
  if (!channels || width < 10 || height < 10 || width * height > maxPixels) return null;
  if (tiles.some(t => t.width !== width || t.kind !== kind || t.data.length !== width * channels * t.height)) return null;
  const source = Buffer.concat(tiles.map(({ data }) => Buffer.from(data.buffer, data.byteOffset, data.byteLength)));
  const image = sharp(source, { raw: { width, height, channels } })
    .flatten({ background: "#ffffff" })
    .resize({ width: 600, height: 600, fit: "inside", withoutEnlargement: true, kernel: "lanczos3" });
  let png = await image.clone().png({
    compressionLevel: 9, palette: true, colours: 128, dither: 0, effort: 3,
  }).toBuffer();
  if (png.length > 38_000) {
    png = await image.png({ compressionLevel: 9, palette: true, colours: 256, dither: 0, effort: 4 }).toBuffer();
  }
  return "data:image/png;base64," + png.toString("base64");
}

// Os dois geradores do SmartCEM usam escalas e origens diferentes. Considere a pilha
// gráfica do PDF e só aceite imagens na coluna de desenho. Nunca selecione pela ordem.
async function imageTiles(page: PdfPage) {
  const { fnArray, argsArray } = await page.getOperatorList();
  const ops = pdf.OPS;
  const tiles: Tile[] = [];
  let current = { sx: 1, sy: 1, x: 0, y: 0, axisAligned: true };
  const stack: (typeof current)[] = [];
  for (let i = 0; i < fnArray.length; i++) {
    const op = fnArray[i];
    if (op === ops.save) stack.push(current);
    if (op === ops.restore) current = stack.pop() ?? { ...current, axisAligned: false };
    if (op === ops.transform) {
      const [a, b, c, d, x, y] = argsArray[i] as number[];
      current = {
        sx: current.sx * a, sy: current.sy * d,
        x: current.x + x * current.sx, y: current.y + y * current.sy,
        axisAligned: current.axisAligned && b === 0 && c === 0,
      };
    }
    if (op !== ops.paintImageXObject) continue;
    const { sx, sy, x, y, axisAligned } = current;
    const id = argsArray[i][0];
    if (axisAligned && typeof id === "string" && Math.abs(x - 453.6) < 2 && sx > 0 && sx < 115 && sy > 0 && sy < 86) {
      tiles.push({ top: page.view[3] - y - sy, width: sx, height: sy, id });
    }
  }
  return tiles.sort((a, b) => a.top - b.top);
}

async function readDrawing(page: PdfPage, images: Tile[], y: number): Promise<string | null> {
  // O desenho começa cerca de 8,8 pt acima da linha de base do título do sistema.
  // Há PDFs em que o desenho é uma pilha de faixas contíguas e não um único objeto.
  const top = y - 8.8;
  const parts = images.filter(image => image.top >= top - 1.5 && image.top < top + 82.5);
  if (!parts.length || Math.abs(parts[0].top - top) > 1.5 || parts.length > 128) return null;
  let next = parts[0].top;
  for (const part of parts) {
    if (Math.abs(part.width - parts[0].width) > 0.4 || Math.abs(part.top - next) > 0.4) return null;
    next = part.top + part.height;
  }
  if (next > top + 85) return null;
  const pixels: PdfPixels[] = [];
  for (const part of parts) {
    const image = await new Promise<PdfPixels | null>(resolve => page.objs.get(part.id, resolve));
    if (!image?.data) return null;
    pixels.push(image);
  }
  return encode(pixels);
}

function readPiece(line: Cell[], continuation: Cell[], raster: Raster): ScopeDrawing | null {
  // As células Qtde, L, H, A e B podem ser entregues pelo PDF.js em uma única string.
  const values = line.filter(c => c.x > 95 && c.x < 191).map(c => c.text).join(" ").split(/\s+/);
  if (!values.slice(0, 3).every(s => /^\d{1,6}$/.test(s))) return null;
  const [quantity, widthMm, heightMm] = values.map(Number);
  if (!quantity || !widthMm || !heightMm) return null;
  const code = clean([line[0].text, ...continuation.filter(c => c.x < 33).map(c => c.text)].join(" "));
  if (code.length > 100) return null;
  // Outra variação une a área (m², duas casas decimais) com o início da localização.
  const area = line.find(c => c.x > 398 && c.x < 455);
  const joined = area?.text.match(/^[\d.]+,\d{2}(.*)$/)?.[1] ?? "";
  const location = clean([joined, ...line.filter(c => c.x > 258 && c.x < 398).map(c => c.text),
    ...continuation.filter(c => c.x > 258 && c.x < 398).map(c => c.text)].join(" "));
  return { code, widthMm, heightMm, location: location || null, ...raster };
}

function pageIdentity(cells: Cell[]) {
  const label = cells.find(c => /^Obra:$/i.test(c.text));
  const value = label && cells.find(c => Math.abs(c.y - label.y) < 1 && c.x > label.x + 20);
  const match = value?.text.normalize("NFC").match(/^(\d{2}-\d{4})(?:[-_]RV\d+)?[\s_-]+PROD\s*([\p{L}\p{M}\d]+(?:[-_]\s*[\p{L}\p{M}\d]+)*)(?=\s|$)/iu);
  return { contractNumber: match?.[1] ?? null, prodNumber: match ? compactCode(match[2]) : null };
}

export async function extractScopeDrawings(buffer: Buffer) {
  if (buffer.length > 3_900_000 || buffer.subarray(0, 5).toString() !== "%PDF-") {
    throw new Error("Selecione o PDF de Itens da Obra com até 3,9 MB.");
  }
  const task = pdf.getDocument({
    data: new Uint8Array(buffer), isEvalSupported: false, disableFontFace: true,
    nativeImageDecoderSupport: "none", maxImageSize: maxPixels, stopAtErrors: true,
  });
  try {
    const document = await task.promise;
    const pages = document.numPages;
    if (!pages || pages > 100) throw new Error("Confira o PDF de Itens da Obra. O limite é de 100 páginas.");
    const drawings: ScopeDrawing[] = [];
    const codes: string[] = [];
    let identity: ReturnType<typeof pageIdentity> = { contractNumber: null, prodNumber: null };
    let active: Raster | null = null;
    let totalBytes = 0;
    for (let number = 1; number <= pages; number++) {
      const page = await document.getPage(number);
      try {
        const { items } = await page.getTextContent({ disableCombineTextItems: true });
        const cells = items.filter(t => t.str.trim()).map(t => ({
          text: clean(t.str), x: t.transform[4], y: page.view[3] - t.transform[5],
        })).sort((a, b) => a.y - b.y);
        // Alguns relatórios terminam com uma folha vazia. Qualquer operação de
        // desenho ou texto continua exigindo um cabeçalho válido.
        if (number > 1 && number === pages && cells.length === 0) {
          const ops = pdf.OPS;
          const stateOnly = [ops.save, ops.restore, ops.transform, ops.setLineWidth,
            ops.setStrokeGray, ops.setFillGray, ops.setStrokeRGBColor, ops.setFillRGBColor];
          const { fnArray } = await page.getOperatorList();
          if (fnArray.every(op => stateOnly.includes(op))) continue;
        }
        const title = cells.some(c => /^Itens da Obra$/i.test(c.text));
        const header = cells.find(c => c.text === "Tipo" && Math.abs(c.x - 30.5) < 2);
        if ((number === 1 && !title) || !header || page.rotate || !cells.some(c => /SmartCEM/i.test(c.text))
          || !["Qtde", "L", "H"].every(label => cells.some(c => c.text === label && Math.abs(c.y - header.y) < 1))) {
          throw new Error("Confira o modelo do arquivo. Use o relatório Itens da Obra do SmartCEM com os desenhos.");
        }
        if (title) {
          const id = pageIdentity(cells);
          if (number > 1 && (id.contractNumber !== identity.contractNumber || id.prodNumber !== identity.prodNumber)) {
            throw new Error("O PDF contém mais de uma obra ou PROD. Selecione apenas uma.");
          }
          identity = id;
          active = null;
        }
        const images = await imageTiles(page);
        const lines: Cell[][] = [];
        for (const cell of cells) {
          if (cell.y <= header.y + 1 || cell.y > page.view[3] - 68) continue;
          const last = lines.at(-1);
          if (last && Math.abs(cell.y - last[0].y) <= 0.8) last.push(cell);
          else lines.push([cell]);
        }
        lines.forEach(line => line.sort((a, b) => a.x - b.x));
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          const { x, y } = line[0];
          if (Math.abs(x - 35.4) < 2) {
            // Um novo sistema sem imagem nunca herda a ilustração do sistema anterior.
            active = null;
            const dataUrl = await readDrawing(page, images, y);
            if (dataUrl) {
              totalBytes += dataUrl.length;
              if (totalBytes > 32 * 1024 * 1024) throw new Error("O volume de desenhos excede o limite de leitura.");
              active = { dataUrl, page: number };
            }
          } else if (Math.abs(x - 30.5) < 2) {
            const next = lines[i + 1];
            const continuation = next && next[0].y - y < 12 ? next : [];
            // Count all item rows, including systems without an image. A second
            // occurrence must not turn into a unique match just because it lacks a drawing.
            if (!line.some(cell => cell.x > 95 && cell.x < 191 && /^\d/.test(cell.text))) continue;
            const itemCode = clean([line[0].text, ...continuation.filter(c => c.x < 33).map(c => c.text)].join(" "));
            codes.push(compactCode(itemCode));
            if (codes.length > 500) throw new Error("O PDF contém mais de 500 peças.");
            if (!active) continue;
            const item = readPiece(line, continuation, active);
            if (item) drawings.push(item);
          }
        }
      } finally {
        page.cleanup();
      }
    }
    return { ...identity, pages, drawings, codes };
  } finally {
    await task.destroy();
  }
}
