import type { jsPDF } from "jspdf";

type Opening = "sliding" | "fixed" | "awning" | "hinged" | "pivot";

const quantityWords: Record<string, number> = {
  UM: 1, UMA: 1, DOIS: 2, DUAS: 2, TRES: 3, QUATRO: 4, SEIS: 6,
};

function parseAssembly(description: string) {
  const text = description
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/\b(UMA?|DOIS|DUAS|TRES|QUATRO|SEIS)\b/g, (word) => String(quantityWords[word]));
  // O código, a quantidade expedida e a proporção do vão não determinam a tipologia.
  // O SmartCEM informa os dois eixos em quadros fixos. Apenas uma fileira
  // explícita pode usar este esquema. A imagem vinculada continua prioritária.
  const fixedRow = /^QUADRO FIXO DE VIDRO\s*-\s*COM DIVISAO\s*-\s*([12]) MODULOS? NA LARGURA\s*-\s*(?:COM COLUNA [A-Z0-9]+\s*-\s*)?1 MODULO NA ALTURA$/.exec(text.trim());
  if (fixedRow) return { opening: "fixed" as const, count: Number(fixedRow[1]), shutter: false, louver: false, slats: false };
  const counts = [...text.matchAll(/\b(\d+)\s*(FOLHAS?|MODULOS?|PAINEIS|PAINEL)\b/g)];
  if (counts.length !== 1 || /[+/?]|\b(OU|SEM|EXCETO|BANDEIRA|CANTO|ARCO|TRAPEZIO|CURV[AO])\b/.test(text)) return null;
  if (/\b(BASCULANTE|CAMARAO|GUILHOTINA|TOMBAR|ARTICULAD[AO]|SOBREPOST[AO]S?|EMPILHAD[AO]S?)\b/.test(text)) return null;
  if (/\d\s*(?:[.,-]|E|A)\s*\d+\s*(?:FOLHAS?|MODULOS?|PAINEIS|PAINEL)\b/.test(text)) return null;
  const count = Number(counts[0][1]);
  const door = /\bPORTA\b/.test(text);
  const window = /\bJANELA\b/.test(text);
  const shutter = /\b(INTEGRAD[AO]|PERSIANA)\b/.test(text);
  const louver = /\bVENEZIANA\b/.test(text);
  const slats = /\bRIPAD[AO]\b/.test(text);
  const openings: Opening[] = [];
  if (/\bCORRER\b/.test(text)) openings.push("sliding");
  if (/\bFIX[OA]S?\b/.test(text)) openings.push("fixed");
  if (/\bMAXIM[\s-]*AR\b/.test(text)) openings.push("awning");
  if (/\b(GIRO|ABRIR)\b/.test(text)) openings.push("hinged");
  if (/\bPIVOTANTE\b/.test(text)) openings.push("pivot");

  const opening = openings[0];
  if (openings.length !== 1 || (door && window) || (louver && slats)) return null;
  if (opening === "fixed") {
    if (door || !/\b(QUADRO|PAINEL|VIDRO|JANELA|CAIXILHO)\b/.test(text)) return null;
  } else if (opening === "sliding") {
    if ((!door && !window) || !counts[0][2].startsWith("FOLHA") || ![2, 3, 4, 6].includes(count)) return null;
  } else if (opening === "awning") {
    if (door) return null;
  } else if (!door || count !== 1) return null;

  if (opening !== "sliding" && ![1, 2].includes(count)) return null;
  if (shutter && opening !== "sliding") return null;
  if ((louver || slats) && opening !== "hinged" && opening !== "pivot") return null;
  return { opening, count, shutter, louver, slats };
}

/** Vista esquemática em pontos. Retorna false sem modificar o PDF se os dados forem insuficientes. */
export function drawPieceReference(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  description: string,
  dimensions: string,
): boolean {
  const size = /^\s*(\d+(?:[.,]\d+)?)\s*(?:mm)?\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*(?:mm)?\s*$/i.exec(dimensions);
  if (!size || !description || ![x, y, w, h].every(Number.isFinite) || Math.min(w, h) < 16) return false;
  const width = Number(size[1].replace(",", "."));
  const height = Number(size[2].replace(",", "."));
  if (!(width > 0 && height > 0 && Number.isFinite(width + height))) return false;
  const assembly = parseAssembly(description);
  if (!assembly) return false;
  const { opening, count, shutter, louver, slats } = assembly;
  const scale = Math.min(w / width, h / height) * 0.93;
  const outerW = width * scale;
  const outerH = height * scale;
  if (!Number.isFinite(outerW + outerH) || outerW / count < 9 || outerH < 12) return false;

  const left = x + (w - outerW) / 2;
  const top = y + (h - outerH) / 2;
  const rail = Math.min(2.6, outerW / (count * 9), outerH * 0.08);
  const head = shutter ? outerH * 0.135 : 0;
  const paneW = (outerW - 2 * rail) / count;
  const paneH = outerH - head - 2 * rail;
  const rim = opening === "fixed" ? 0.45 : rail * 0.72;
  const frame = "#222C32";
  const metal = "#55626A";
  const silver = "#A5B2B8";
  const symbol = "#506974";
  function fill(a: number, b: number, width: number, height: number, color: string) {
    doc.setFillColor(color).rect(a, b, width, height, "F");
  }
  function line(a: number, b: number, u: number, v: number, color: string, weight = 0.45) {
    doc.setDrawColor(color).setLineWidth(weight).line(a, b, u, v);
  }

  // O jsPDF também guarda cores e espessura em memória, fora da pilha gráfica do PDF.
  const previous = { draw: doc.getDrawColor(), fill: doc.getFillColor(), line: doc.getLineWidth() };
  doc.saveGraphicsState();
  try {
    doc.setLineDashPattern([], 0);
    fill(left, top, outerW, outerH, frame);
    doc.setDrawColor(metal).setLineWidth(0.4).rect(left + 0.6, top + 0.6, outerW - 1.2, outerH - 1.2);
    doc.setDrawColor(silver).setLineWidth(0.32).rect(left + rail, top + rail + head, outerW - 2 * rail, paneH);
    for (let index = 0; index < count; index++) {
      const start = left + rail + index * paneW;
      const a = start + rim;
      const b = top + head + rail + rim;
      const pw = paneW - 2 * rim;
      const ph = paneH - 2 * rim;
      const cx = a + pw / 2;
      const cy = b + ph / 2;
      if (index > 0) line(start, b - rim, start, b + ph + rim, silver, 0.35);
      if (louver || slats) {
        fill(a, b, pw, ph, metal);
        const extent = slats ? pw : ph;
        const steps = Math.min(80, Math.max(2, Math.round(extent / 2.5)));
        for (let j = 1; j < steps; j++) {
          const offset = (extent * j) / steps;
          if (slats) line(a + offset, b, a + offset, b + ph, frame, 0.85);
          else line(a, b + offset, a + pw, b + offset, frame, 0.85);
        }
      } else {
        fill(a, b, pw, ph, "#EAF2F5");
        fill(a, b, pw, Math.min(1.25, ph * 0.06), "#D5E4EB");
        const beam = Math.min(pw * 0.5, ph * 0.5);
        line(a + beam * 0.7, b + 1, a + beam * 0.2, b + beam, "#FBFDFE", beam * 0.15);
        line(a + beam, b + 1, a + beam * 0.5, b + beam, "#FBFDFE", beam * 0.055);
      }
      // O símbolo indica o movimento, sem presumir o lado de abertura ou das dobradiças.
      if (opening === "sliding") {
        const reach = Math.min(pw * 0.3, ph * 0.23, 10);
        const tip = Math.min(2.6, reach * 0.56);
        line(cx - reach, cy, cx + reach, cy, symbol, 0.8);
        for (const side of [-1, 1]) {
          const end = cx + side * reach;
          line(end - side * tip, cy - 0.8 * tip, end, cy, symbol, 0.8);
          line(end - side * tip, cy + 0.8 * tip, end, cy, symbol, 0.8);
        }
      } else if (opening === "awning") {
        doc.setLineDashPattern([2, 1.3], 0);
        line(a, b, cx, b + ph, symbol, 0.6);
        line(a + pw, b, cx, b + ph, symbol, 0.6);
        doc.setLineDashPattern([], 0);
        fill(cx - 2, b + ph - 0.65, 4, 1.3, frame);
      }
    }
    if (shutter) {
      const blindHeight = Math.min(paneH * 0.19, 9);
      const blindTop = top + head;
      line(left, blindTop - 0.6, left + outerW, blindTop - 0.6, metal);
      fill(left + rail, blindTop, outerW - rail * 2, blindHeight, metal);
      for (let i = 1; i <= 4; i++) {
        const edge = blindTop + (i * blindHeight) / 4;
        line(left + rail, edge, left + outerW - rail, edge, frame, 0.6);
      }
    }
  } finally {
    doc.setDrawColor(previous.draw).setFillColor(previous.fill).setLineWidth(previous.line);
    doc.restoreGraphicsState();
  }
  return true;
}
