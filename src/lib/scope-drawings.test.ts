import sharp from "sharp";
import { jsPDF } from "jspdf";
import { describe, expect, it } from "vitest";
import { extractScopeDrawings, matchScopeDrawing, type ScopeDrawing } from "./scope-drawings";

function fixture(order = "26-0551-RV08_PROD2 - SIMULAÇÃO") {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  doc.setFontSize(8);

  function header(order?: string) {
    if (order) {
      doc.text("Itens da Obra", 316.9, 60.8);
      doc.text("Obra:", 72.5, 137.5);
      doc.text(order, 100.7, 137.5);
    }
    const y = order ? 203.8 : 39.4;
    doc.text("Tipo", 30.5, y);
    doc.text("Qtde", 105.1, y);
    doc.text("L", 149.6, y);
    doc.text("H", 179.9, y);
    doc.text("SmartCEM - Alumisoft Sistemas", 242.4, 805.3);
  }

  function system(y: number, colors: number[]) {
    doc.text("GOL-FIX-100", 35.4, y);
    doc.text("QUADRO FIXO DE VIDRO", 146, y);
    colors.forEach((shade, index) => {
      const height = 32 / colors.length;
      const data = new Uint8ClampedArray(32 * height * 4).fill(shade);
      for (let pos = 3; pos < data.length; pos += 4) data[pos] = 255;
      doc.addImage({ width: 32, height, data }, "RGBA", 453.6, y - 8.8 + index * height, 32, height);
    });
  }

  function item(code: string, y: number) {
    doc.text(code, 30.5, y);
    doc.text("1  2605   2316", 119, y);
    doc.text("6,03SALA SÍNDICO", 436.6, y);
  }

  header(order);
  return { doc, header, system, item, buffer: () => Buffer.from(doc.output("arraybuffer")) };
}

describe("desenhos de Itens da Obra", () => {
  it("lê o sufixo acentuado completo da PROD sem incluir o nome da obra", async () => {
    const f = fixture("99-0001-RV08_PROD6-AUTOMAÇÃO - OBRA DE TESTE");
    f.system(223.1, [95]);
    f.item("P1", 307.2);
    f.item("P2", 330);
    const parsed = await extractScopeDrawings(f.buffer());
    expect(parsed).toMatchObject({ contractNumber: "99-0001", prodNumber: "6-AUTOMAÇÃO", codes: ["P1", "P2"] });
    expect(parsed.drawings.map(d => d.code)).toEqual(["P1", "P2"]);
    f.doc.addPage();
    f.header("99-0001-RV08_PROD6-AUTOMA - OUTRA PROD");
    await expect(extractScopeDrawings(f.buffer())).rejects.toThrow(/mais de uma obra ou PROD/);
  });

  it("recusa correspondência por prefixo quando há um caractere inesperado no código", async () => {
    const f = fixture("99-0001_PROD6/2 - OBRA DE TESTE");
    expect((await extractScopeDrawings(f.buffer())).prodNumber).toBeNull();
  });

  it("aceita uma folha final vazia e recusa uma folha sem cabeçalho com desenho", async () => {
    const f = fixture();
    f.system(250, [95]);
    f.item("P2", 340);
    f.doc.addPage();
    expect((await extractScopeDrawings(f.buffer())).drawings.map(d => d.code)).toEqual(["P2"]);
    f.doc.line(32, 60, 180, 130);
    await expect(extractScopeDrawings(f.buffer())).rejects.toThrow(/modelo/);
  });

  it("preserva as letras dos ambientes entre aspas quando o PDF separa as palavras", () => {
    const drawing = { code: "P18", location: '"A" - LIVING / "B " - LIVING DIREITO',
      widthMm: 8543, heightMm: 2971, page: 1, dataUrl: "data:image/png;base64,AA==" };
    const piece = { piece_code: "P18", location: '"A" - LIVING / "B" - LIVING DIREITO',
      width_mm: 8543, height_mm: 2971 };
    expect(matchScopeDrawing([drawing], piece)).toEqual(drawing);
    expect(matchScopeDrawing([drawing], { ...piece, location: piece.location.replace('"B"', '"C"') })).toBeNull();
  });

  it("recompõe as faixas da ilustração e mantém o sistema após a quebra de página", async () => {
    const f = fixture();
    f.system(223.1, [32, 128]);
    f.item("QD29P", 307.2);
    f.doc.addPage();
    f.header();
    f.item("QD30P", 55);
    f.system(92.6, []);
    f.item("QD31P", 176.9);
    f.system(214.6, [210]);
    f.item("QD32P", 298.9);

    const res = await extractScopeDrawings(f.buffer());
    expect(res).toMatchObject({ contractNumber: "26-0551", prodNumber: "2", pages: 2 });
    expect(res.drawings.map(d => [d.code, d.page])).toEqual([["QD29P", 1], ["QD30P", 1], ["QD32P", 2]]);
    const [first, repeated, last] = res.drawings;
    expect(first).toMatchObject({ widthMm: 2605, heightMm: 2316, location: "SALA SÍNDICO" });
    expect(first.dataUrl).toEqual(repeated.dataUrl);
    expect(first.dataUrl).not.toEqual(last.dataUrl);
    const png = Buffer.from(first.dataUrl.split(",")[1], "base64");
    expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([32, 32]);
    const pixels = await sharp(png).removeAlpha().raw().toBuffer();
    // PNG com paleta admite pequena quantização, mas a ordem das faixas é obrigatória.
    expect(Math.abs(pixels[1] - 32)).toBeLessThanOrEqual(2);
    expect(Math.abs(pixels[pixels.length / 2 + 1] - 128)).toBeLessThanOrEqual(2);
  });

  it("não mistura uma segunda obra anexada ao mesmo PDF", async () => {
    const f = fixture();
    f.doc.addPage();
    f.header("26-9999_PROD2 - OUTRA OBRA");
    await expect(extractScopeDrawings(f.buffer())).rejects.toThrow(/mais de uma obra/);
  });

  it("recusa outros documentos sem inferir um desenho", async () => {
    await expect(extractScopeDrawings(Buffer.from("sem pdf"))).rejects.toThrow(/Selecione/);
    const unrelated = new jsPDF().text("Proposta", 20, 20);
    await expect(extractScopeDrawings(Buffer.from(unrelated.output("arraybuffer")))).rejects.toThrow(/Itens da Obra/);
  });

  it("não troca códigos parecidos, ambientes ou medidas e recusa vínculos ambíguos", () => {
    const source: ScopeDrawing = { code: "QD29P", location: "SALA SÍNDICO", page: 1,
      widthMm: 2605, heightMm: 2316, dataUrl: "data:image/png;base64,AA==" };
    const piece = { piece_code: "qd29p", location: "Sala  Sindico", width_mm: 2605, height_mm: 2316 };
    expect(matchScopeDrawing([source], piece)).toEqual(source);
    expect(matchScopeDrawing([source], { ...piece, piece_code: "QD29" })).toBeNull();
    expect(matchScopeDrawing([source], { ...piece, location: "Portaria" })).toBeNull();
    expect(matchScopeDrawing([source], { ...piece, location: null })).toBeNull();
    expect(matchScopeDrawing([source], { ...piece, width_mm: 2606 })).toBeNull();
    expect(matchScopeDrawing([source], { ...piece, height_mm: null })).toBeNull();
    const others = [source, { ...source, location: "HALL" }];
    expect(matchScopeDrawing(others, piece)).toEqual(source);
    expect(matchScopeDrawing(others, { ...piece, location: null })).toBeNull();
    expect(matchScopeDrawing([source, source], piece)).toBeNull();
  });
});
