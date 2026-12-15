import { jsPDF } from "jspdf";
import type { ExpeditionRomaneioReport as Report, ExpeditionRomaneioRow as Row } from "./expedition";
import { drawPieceReference } from "./romaneio-drawing";
import { check, field, resultOptions } from "./romaneio-fields";
import { logo } from "./romaneio-logo";

const ink = "#272E2D", muted = "#505C5B", border = "#C8CECA";
const subtle = "#F3F4F0", peach = "#F9E9DC", orange = "#BF521C", darkOrange = "#993F14";
const left = 40, right = 802, width = right - left, cardWidth = 373;
type Part = NonNullable<Row["materials"]>[number];
type Block = { text: string; style: "item" | "packing" | "note" | "next" | "previous"; tag?: string };
type Card = { row: Row; inline?: string; code: string; title: string[]; location: string; loose: boolean; standalone: boolean;
  page: number; fragment: number; count: number; blocks: Block[] };
type Summary = { code: string; place: string; content: string | string[]; qty: string; volumes: string; page: number };
type Line = { cells: string[][]; page: number; height: number };

const clean = (s?: string) => String(s ?? "").replace(/\s+/g, " ").trim();
const join = (...values: (string | undefined)[]) => values.map(clean).filter(s => s && s !== "Não informado").join("  ·  ");
const num = (n: number) => n.toLocaleString("pt-BR");
const plural = (n: number, one: string, many: string) => num(n) + " " + (n === 1 ? one : many);
const label = (p: Part) => (p.quantity == null ? "" : num(p.quantity) + " × ") + clean(p.label);
// A shared component is already counted in its host's volumes. A label is never a count.
const hasPacking = (row: Row) => row.materials?.some(p => p.volumes != null || clean(p.sharedWith));
const volumeCount = (p: Part) => p.volumes != null && !clean(p.sharedWith) ? plural(p.volumes, "volume", "volumes") : "";
const packingNote = (p: Part) => join(clean(p.sharedWith) && "junto com " + p.sharedWith,
  clean(p.volume) && "Etiqueta " + p.volume);

export function buildRomaneioPdf(report: Report) {
  // jsPDF 4.2 must keep the AcroForm dictionary uncompressed for print viewers.
  const doc = new jsPDF({ orientation: "landscape", format: "a4", unit: "pt",
    compress: false, putOnlyUsedFonts: true, floatPrecision: 3 });
  const number = clean(report.romaneioNumber) || "Prévia";
  doc.setProperties({ title: "Romaneio de entrega " + number, author: "Concept Aluminium" });

  function font(size: number, bold = false) {
    doc.setFont("helvetica", bold ? "bold" : "normal").setFontSize(size);
  }
  function text(x: number, y: number, value: string, size = 10, bold = false, color = ink,
    align: "left" | "right" | "center" = "left") {
    font(size, bold);
    doc.setTextColor(color).text(value, x, y, { align });
  }
  function caption(x: number, y: number, value: string) {
    text(x, y, value, 8.3, true, muted);
  }
  function line(x: number, y: number, x2: number, y2 = y, color = border, thickness = 0.65) {
    doc.setDrawColor(color).setLineWidth(thickness).line(x, y, x2, y2);
  }
  function fill(x: number, y: number, w: number, h: number, color: string) {
    doc.setFillColor(color).rect(x, y, w, h, "F");
  }
  function wrap(value: string, w: number, size = 10, bold = false): string[] {
    font(size, bold);
    return doc.splitTextToSize(clean(value), w - 4);
  }
  function short(value: string, w: number, size: number, bold = false) {
    const lines = wrap(value, w, size, bold);
    return lines.length > 1 ? (lines[0].slice(0, -2).trimEnd() + "...") : lines[0] || "";
  }
  function link(x: number, y: number, w: number, h: number, pageNumber: number) {
    doc.link(x, y, w, h, { pageNumber, magFactor: "Fit" });
  }
  function notes(prefix: string, x: number, y: number, w: number, n: number, gap: number) {
    for (let i = 0; i < n; i++) {
      const baseline = y + i * gap;
      field(doc, prefix + "_" + i, x, baseline - 18, w, 17, Math.floor(w / 5));
      line(x, baseline, x + w, baseline, "#AFB9B5");
    }
  }

  const cards: Card[] = [], summary: Summary[] = [];
  const looseItems = (report.looseItems ?? []).map(item => ({ ...item, loose: true }));
  const parts = [...report.rows.flatMap(r => r.materials ?? []), ...looseItems];
  const known = parts.length > 0 && report.rows.every(r => r.materials?.length) &&
    parts.every(p => p.quantity != null && p.quantity > 0);
  const units = parts.reduce((sum, p) => sum + (p.quantity ?? 0), 0);
  const pieceCount = plural(report.totalItems, "peça", "peças");
  const looseCount = parts.filter(p => p.loose).reduce((sum, p) => sum + (p.quantity ?? 0), 0);
  const onlyLoose = !report.rows.length && looseItems.length > 0;
  const total = onlyLoose ? (known ? plural(units, "unidade avulsa", "unidades avulsas") :
    plural(looseItems.length, "item avulso", "itens avulsos")) : known ? join(pieceCount,
    units > looseCount ? plural(units - looseCount, "componente", "componentes") : "",
    looseCount ? plural(looseCount, "avulso", "avulsos") : "", plural(units, "unidade", "unidades") + " no total") :
    join(pieceCount, looseItems.length ? plural(looseItems.length, "item avulso", "itens avulsos") : "");
  const volumes = plural(report.totalVolumes, "volume", "volumes");

  // A row remains one issued piece even when it spans several cards or has loose materials.
  const titleOffset = (lines: string[]) => (lines.length - 1) * 13;
  const blockLimit = (title: string[], compact: boolean) =>
    1 + Math.floor(((compact ? 378 : 438) - 8 - 314 - titleOffset(title)) / 18.4);
  function addCard(row: Row, items: Part[], loose: boolean, standalone = false) {
    const code = clean(row.pieceCode) || "Item " + row.index;
    const location = clean(row.location);
    const title = loose ? "Avulso da obra" : clean(row.description);
    const packed = hasPacking(row);
    const list: Block[] = [];
    const add = (s: string, style: Block["style"], tag?: string) => {
      const lines = wrap(s, tag ? (packed ? 118 : 139) : 175, style === "packing" ? 9.5 : 10.4, style === "item");
      lines.forEach((value, i) => list.push({ text: value,
        style: i && style === "item" ? "note" : style, tag: i === 0 ? tag : undefined }));
    };
    if (loose && !items.length) return;
    const descriptionLines = wrap(title || "Descrição não informada", 343, 11.5, true);
    const loc = short(location, 196, 9.3, true);
    for (const part of items) {
      if (packed) {
        add(label(part), "item", volumeCount(part));
        const note = packingNote(part);
        if (note) add(note, "packing");
      } else {
        const tag = clean(part.volume);
        const tagFits = wrap(tag, 36, 8.4).length <= 1;
        add(label(part), "item", tagFits ? tag : undefined);
        if (tag && !tagFits) add("Volume: " + tag, "note");
      }
      if (part.notes) add(part.notes, "note");
    }
    if (!items.length) {
      // Older snapshots only contain observations. Never reconstruct components from today's data.
      add(row.observations || "Conferir os volumes da peça", "item");
    }
    if ((!loose || !row.materials?.some(p => !p.loose)) && row.previousLoad) add("Já entregue: " + row.previousLoad, "previous");
    if ((!loose || !row.materials?.some(p => !p.loose)) && row.nextLoad) add("Para a próxima carga: " + row.nextLoad, "next");
    // Descriptions have their own full-width area, never mixed into the load checklist.
    const fragments: Pick<Card, "title" | "blocks">[] = [];
    while (descriptionLines.length > 6) {
      fragments.push({ title: descriptionLines.splice(0, 6), blocks: [] });
    }
    const available = blockLimit(descriptionLines, false);
    for (let offset = 0; offset < list.length;) {
      let end = offset + available;
      // Keep a label or shared-volume note with the component it describes.
      if (packed && (list[end]?.style === "packing" || list[end]?.style === "note")) {
        const start = list.slice(offset, end).map(block => block.style).lastIndexOf("item");
        if (start > 0) end = offset + start;
      }
      fragments.push({ title: descriptionLines, blocks: list.slice(offset, end) });
      offset = end;
    }
    fragments.forEach((segment, i) => {
      cards.push({ row, code, location: loc, loose, standalone, page: Math.floor(cards.length / 2) + 1,
        fragment: i + 1, count: fragments.length, ...segment });
    });
  }
  for (const row of report.rows) {
    const materials = row.materials ?? [];
    const regular = materials.filter(p => !p.loose);
    const extras = materials.filter(p => p.loose);
    const page = Math.floor(cards.length / 2) + 1;
    // Keep the complete piece reference even if only its loose accessories were checked.
    if (regular.length || !extras.length) addCard(row, regular, false);
    const pair = cards.slice(-2);
    const packed = hasPacking(row);
    const describe = (p: Part) => packed ? join(label(p), volumeCount(p), packingNote(p)) : join(label(p), p.volume);
    const detail = extras.length !== 1 ? "" : packed ? join(describe(extras[0]), extras[0].notes) :
      join(label(extras[0]), extras[0].notes, extras[0].volume && "Vol. " + extras[0].volume);
    const inline = regular.length && cards.length % 2 === 0 && detail &&
      pair.every(c => !c.loose && c.title.length <= 2 && c.blocks.length <= blockLimit(c.title, true)) && wrap(detail, 510, 10.8, true).length === 1;
    const extraPages = new Map<Part, number>();
    for (const part of extras) {
      extraPages.set(part, inline ? pair[1].page : Math.floor(cards.length / 2) + 1);
      if (inline) pair[1].inline = detail;
      else addCard(row, [part], true);
    }
    const entries = materials.map(p => join(describe(p),
      p.loose ? join(p.notes, "Avulso · folha " + extraPages.get(p)) : undefined));
    const content = !materials.length ? join(row.description, row.observations) : packed ? entries : entries.join("   /   ");
    summary.push({ code: row.pieceCode, place: row.location, content, qty: num(row.quantity),
      volumes: num(row.volumes), page });
  }
  // Standalone items are not production pieces. Their quantities never inflate totalItems.
  looseItems.forEach((item, i) => {
    const code = clean(item.code) || "AV" + String(i + 1).padStart(2, "0");
    const place = clean(item.location) || "Obra";
    const page = Math.floor(cards.length / 2) + 1;
    addCard({ index: i + 1, pieceCode: code, location: place, quantity: 0, volumes: item.volumes ?? 0,
      description: item.label, observations: "", dimensions: "" }, [item], true, true);
    summary.push({ code, place, content: join(label(item), item.volume, item.notes),
      qty: onlyLoose && item.quantity != null ? num(item.quantity) : "-",
      volumes: item.volumes == null ? "-" : num(item.volumes), page });
  });
  const firstSummary = Math.ceil(cards.length / 2) + 1;
  const pages: Line[][] = [[]];
  const cols = [50, 132, 260, 646, 700, 761];
  const sizes = [78, 121, 375, 49, 52, 37];
  let used = 0;
  function pushLine(cells: string[][], page: number) {
    const height = 11.5 * Math.max(1, ...cells.map(cell => cell.length)) + 12;
    if (used + height > 260) { pages.push([]); used = 0; }
    pages[pages.length - 1].push({ cells, page, height });
    used += height;
  }
  const work = clean(report.workName) || clean(report.client);
  const address = join(report.address, report.cityState);
  const contact = join(report.client, report.contact, report.phone);
  const prod = "PROD " + clean(report.prodNumber);
  const contract = clean(report.contractNumber);
  // Measure the complete number once for all pages, including the final receipt.
  font(13, true);
  const idWidth = doc.getTextWidth(number);
  const idSpace = Math.min(230, Math.max(108, Math.ceil(idWidth + 5)));
  const idX = right - idSpace;
  const idSize = 13 * Math.min(1, (idSpace - 5) / Math.max(1, idWidth));
  const subtitleWidth = Math.min(615, idX - left - 22);
  const meta: [string, string, number, number, boolean][] = [
    ["Obra", work, 264, 13, true], ["Endereço", address, subtitleWidth, 10, false],
    ["Cliente e contato", contact, 407, 9.5, false], ["Contrato", contract, 122, 12, true],
    ["Produção", prod, 183, 12, true],
  ];
  for (const [label, value, w, size, bold] of meta) {
    if (clean(value) !== short(value, w, size, bold)) {
      const lines = wrap(label + ": " + value, sizes[2], 10);
      for (let i = 0; i < lines.length; i += 18) pushLine([["Dados"], [], lines.slice(i, i + 18)], 0);
    }
  }
  for (const item of summary) {
    const fields = [item.code, item.place, item.content, item.qty, item.volumes, String(item.page)];
    const cells = fields.map((s,i) => Array.isArray(s) ? s.flatMap(entry => wrap(entry, sizes[i])) :
      wrap(s, sizes[i], 10, i !== 1 && i !== 2));
    const span = Math.max(...cells.map(c => c.length));
    for (let i = 0; i < span; i += 18) {
      const chunk = cells.map(cell => cell.slice(i, i + 18));
      if (i) { if (!chunk[0].length) chunk[0] = ["Continuação"]; chunk[5] = cells[5]; }
      pushLine(chunk, item.page);
    }
  }
  const last = firstSummary + pages.length;
  const range = (a: number, b: number) => a === b ? "folha " + a : "folhas " + a + " a " + b;

  function header(no: number, title: string, subtitle: string) {
    if (no > 1) doc.addPage();
    doc.addImage(logo, "PNG", 40, 27, 143, 23.6, "marca");
    text(202, 37, short(contact, 407, 9.5), 9.5, false, muted);
    text(202, 51, short(join("Emissão " + report.generatedAt, report.color), 407, 9), 9, false, muted);
    text(right, 46, "EXPEDIÇÃO   /   VIA DA OBRA", 8.4, true, muted, "right");
    line(left, 64, right, 64, ink);
    doc.setFont("times", "normal").setFontSize(38).setTextColor(ink).text(title, left, 109);
    text(left, 130, subtitle, 10, false, muted);
    line(idX - 12, 86, idX - 12, 124, orange, 2);
    caption(idX, 97, "ROMANEIO Nº");
    text(idX, 119, number, idSize, true);
    fill(left, 149, width, 46, subtle);
    fill(682, 149, 120, 46, peach);
    for (const x of [327,473]) line(x,149,x,195);
    line(682,149,682,195,orange,2); line(left,149,right); line(left,195,right);
    caption(52,166,"OBRA DE DESTINO"); text(52,185,short(work,264,13,true),13,true);
    caption(341,166,"CONTRATO"); text(341,185,short(contract,122,12,true),12,true);
    caption(487,166,"ORDEM DE PRODUÇÃO"); text(487,185,short(prod,183,12,true),12,true);
    text(742,177,volumes,report.totalVolumes > 999 ? 11 : 14,true,ink,"center");
    text(742,189,"neste romaneio",8.4,false,muted,"center");
    line(left,558,right);
    text(left,575,short(join(number, "Concept Aluminium", report.generatedAt),300,8.3),8.3,false,muted);
    const current = no < firstSummary ? 0 : no < last ? 1 : 2;
    ["Conferência","Resumo","Comprovante"].forEach((name,i) => {
      const x = 410 + i*84;
      text(x,575,name,8.8,i===current,i===current ? darkOrange : muted,"center");
      if (i!==2) line(x+42,568,x+42,576);
      link(x-38,562,76,20,[1,firstSummary,last][i]);
    });
    text(right,575,"Folha " + no + " de " + last,8.5,false,muted,"right");
  }

  const drawings = new Map<string, { type: string; width: number; height: number; alias: string }>();
  function originalImage(url: string | undefined, x: number, y: number, w: number, h: number) {
    if (!url || !/^data:image\/(?:png|jpe?g);base64,/i.test(url)) return false;
    try {
      let image = drawings.get(url);
      if (!image) {
        const { fileType, width, height } = doc.getImageProperties(url);
        if (!["PNG", "JPEG"].includes(fileType) || !(width > 0 && height > 0)) return false;
        image = { type: fileType, width, height, alias: "desenho-" + drawings.size };
        drawings.set(url, image);
      }
      const scale = Math.min(w / image.width, h / image.height);
      const dw = image.width * scale, dh = image.height * scale;
      doc.addImage(url, image.type, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh, image.alias, "FAST");
      return true;
    } catch {
      // A broken thumbnail must not prevent reprinting the issued romaneio.
      return false;
    }
  }

  function card(item: Card, x: number, index: number, compact: boolean) {
    const { row, code, location, title, loose, blocks, fragment, count } = item;
    const packed = hasPacking(row);
    const a = x + 14, b = x + cardWidth - 14;
    doc.setDrawColor(border).setLineWidth(0.65).rect(x,205,cardWidth,compact ? 235 : 338);
    caption(a,223,loose ? "AVULSO" : "PEÇA");
    text(a+52,223,location,9.3,true,muted);
    const detail = item.standalone ? (row.volumes ? plural(row.volumes, "volume", "volumes") : "Avulso da obra") :
      loose ? "Vinculado à peça" : plural(row.volumes, "volume", "volumes");
    text(b,223,count > 1 ? "Parte " + fragment + " de " + count : detail, 9,true,muted,"right");
    const codeSize = [22,17,14,11,9].find(size => wrap(code,345,size,true).length===1) ?? 9;
    text(a,249,short(code,345,codeSize,true),codeSize,true);
    if (!loose && wrap(code,230,codeSize,true).length === 1) {
      const quantity = plural(row.quantity,"peça","peças");
      const amount = packed && count > 1 ? join(quantity, detail + " no total") : quantity;
      const space = b - a - doc.getTextWidth(code) - 8;
      font(10,true);
      text(b,248,amount,10 * Math.min(1, space / doc.getTextWidth(amount)),true,muted,"right");
    }
    const dy = titleOffset(title);
    title.forEach((value, i) => text(a, 268 + i * 13, value, 11.5, true));
    line(a,277 + dy,b);
    const pictureHeight = (compact ? 54 : 94) - dy;
    fill(a,285 + dy,125,pictureHeight,"#F8F9F7");
    const original = !loose && originalImage(row.drawingDataUrl, a+2, 287 + dy, 121, pictureHeight-4);
    const pictured = original || (!loose && !report.originalDrawingsOnly &&
      drawPieceReference(doc,a+2,287 + dy,121,pictureHeight-4,row.description,row.dimensions));
    if (!pictured) {
      const centerY = 285 + dy + pictureHeight / 2;
      const reference = report.originalDrawingsOnly ? "Desenho indisponível" : "Referência da peça";
      text(a+62.5,centerY - 4,loose ? "Avulso da obra" : reference,10,true,muted,"center");
      text(a+62.5,centerY + 10,short(code,119,10,true),10,true,ink,"center");
    }
    if (pictured) text(a+62.5,compact ? 350 : 393,original ? "Itens da Obra" : "Esquema ilustrativo",8.6,false,muted,"center");
    if (!loose) {
      const dims = row.dimensions && row.dimensions !== "-" ? row.dimensions.replace(/\s*mm$/i, "") + " mm" : "";
      text(a+62.5,compact ? 363 : 408,short(dims,124,9.2),9.2,false,muted,"center");
    }
    
    const u = a+139;
    if (blocks.length) {
      caption(u,295 + dy,"NESTA CARGA");
      if (blocks.some(r => r.tag)) text(b-(packed ? 57 : 53),295 + dy,packed ? "EMBALAGEM" : "VOL.",7.5,true,muted,"center");
      text(b,295 + dy,"CONF.",7.5,true,muted,"right");
    } else text(u,295 + dy,"Descrição continua na próxima ficha.",10,false,muted);
    blocks.forEach(({text: value,style,tag},i) => {
      const y = 314 + dy + i*18.4;
      if (style === "next" || style === "previous") {
        fill(u-2,y-13,208,18.4,style==="next" ? peach : subtle);
        line(u-2,y-13,u-2,y+5.4,style==="next" ? orange : muted,1.6);
      }
      if (style === "packing") text(u+2,y,value,9.5,false,darkOrange);
      else text(u+2,y,value,10.4,style==="item",style==="next" ? darkOrange : ink);
      if (tag && packed) {
        font(9.5,true);
        const size = 9.5 * Math.min(1, 60 / doc.getTextWidth(tag));
        fill(b-89,y-11.5,64,15.5,peach);
        text(b-57,y,tag,size,true,darkOrange,"center");
      } else if (tag) text(b-53,y,tag,8.4,false,muted,"center");
      if (style==="item") check(doc,"conf_"+index+"_"+i,b-17,y-10,11.5);
    });
    line(a,compact ? 378 : 438,b);
    const titleNote = (item.standalone ? "Ressalvas do avulso " : loose ? "Ressalvas do avulso de " : "Ressalvas da peça ") + code;
    text(a,compact ? 392 : 456,short(titleNote,342,11.2,true),11.2,true);
    notes("nota_"+index,a,compact ? 413 : 480,b-a,compact ? 2 : 3,compact ? 19 : 23);
    if (item.inline) {
      text(left,461,"Avulso da obra",15,true);
      line(left,470,right,470,ink);
      text(52,487,short(code,120,10.8,true),10.8,true);
      text(182,487,item.inline,10.8,true);
      text(763,487,"Conferido",9,false,muted,"right");
      check(doc,"avulso_"+index,777,477,11.5);
      text(52,505,"Ressalvas do avulso",10.8,true);
      notes("nota_avulso_"+index,52,528,width-24,2,20);
    }
  }
  cards.forEach((item,i) => {
    if (i%2===0) header(item.page,"Conferência da carga",short(address,subtitleWidth,10));
    card(item,i%2===0 ? left : 429,i,Boolean(cards[i - i%2 + 1]?.inline));
  });
  pages.forEach((rows,i) => {
    header(firstSummary+i,"Resumo dos materiais","Conferência " + (firstSummary===2 ? "na " : "nas ") +
      range(1,firstSummary-1) + "   /   Selecione uma linha para consultar o item.");
    text(left,221,"Materiais desta viagem",15,true);
    text(right,221,"Resumo " + (i+1) + " de " + pages.length,10,true,muted,"right");
    [looseItems.length ? "CÓDIGO" : "PEÇA", "AMBIENTE", onlyLoose ? "ITENS AVULSOS" : "COMPONENTES E AVULSOS",
      onlyLoose ? "QTD." : "PEÇAS", "VOLUMES", "FOLHA"].forEach((s,j) => caption(cols[j],242,s));
    line(left,249,right,249,ink);
    let y = 249;
    rows.forEach(({cells,page,height},k) => {
      if (k%2) fill(left,y+0.5,width,height-1,"#F8F9F7");
      cells.forEach((cell,j) => cell.forEach((s,l) => text(cols[j],y+15+l*11.5,s,10,j!==1 && j!==2,j===5 ? darkOrange : ink)));
      if (page) link(left,y,width,height,page);
      y+=height;
      line(left,y,right);
    });
    fill(left,510,width,32,subtle);line(left,510,right,510,ink);
    text(50,531,"Total do romaneio",11.2,true);text(260,531,total,10.8);
    text(790,531,volumes,11,true,ink,"right");
  });
  header(last,"Comprovante de entrega","Conferência: " + range(1,firstSummary-1) + "   /   Resumo dos materiais: " + range(firstSummary,last-1));
  text(left,219,"Materiais desta viagem",15,true);
  text(left,238,total,11);
  line(474,208,474,241); line(626,208,626,241);
  caption(490,216,"VOLUMES PREVISTOS"); text(490,238,num(report.totalVolumes),18,true);
  caption(644,216,"VOLUMES RECEBIDOS");
  field(doc,"volumes_recebidos",644,219,141,19,6);line(644,239,785,239,muted);
  fill(left,252,width,73,peach); line(left,252,left,325,orange,2);
  text(53,269,"ATENÇÃO  /  CONFERÊNCIA DOS MATERIAIS",9.6,true,darkOrange);
  function paragraph(x: number, top: number, w: number, value: string, size: number, lead: number) {
    wrap(value,w,size).forEach((s,i) => text(x,top+i*lead,s,size));
  }
  line(403,277,403,317,"#DCBDA6");
  paragraph(53,286,343,"Solicitamos que, antes de assinar este documento, sejam conferidas as quantidades, a integridade e as condições aparentes das esquadrias, componentes e demais materiais entregues.",10.2,13.3);
  paragraph(416,286,373,"Eventuais faltas, avarias ou divergências identificadas no ato do recebimento deverão ser registradas nos respectivos campos de ressalvas deste romaneio, para que a Concept21 possa providenciar a devida tratativa.",10.2,13.3);
  text(left,347,"Ressalvas gerais da entrega",13,true);
  notes("geral",left,370,width,2,23);
  text(left,415,"Declaração de recebimento",13,true);
  paragraph(left,432,width,"Declaro que recebi da Concept Aluminium os materiais relacionados nesta entrega, nas quantidades e condições aparentes verificadas no ato do recebimento, considerando todas as ressalvas registradas nas páginas deste romaneio.",10.8,13.8);
  text(left,461,"Esta declaração refere-se exclusivamente aos materiais efetivamente entregues nesta viagem.",10.8,true);
  resultOptions(doc,left,310,475,12.5);
  text(60,485,"Recebido sem ressalvas",11);
  text(330,485,"Recebido com ressalvas registradas neste romaneio",11);
  field(doc,"recebedor",left,505,275,21,55); field(doc,"data",343,505,129,21,10);
  for (const [start,end,s] of [[left,317,"Nome legível de quem recebeu"],[342,473,"Data do recebimento"],[499,right,"Assinatura"]] as const) {
    line(start,527,end,527,muted); text(start,542,s,10,false,muted);
  }
  return doc;
}
