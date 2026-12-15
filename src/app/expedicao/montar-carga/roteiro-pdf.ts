import { jsPDF } from "jspdf";
import { logo } from "../../../lib/romaneio-logo";
import { corVeiculo, carroceria, rodas, vincos } from "./desenho-viagem";
import { cabeEmDuasColunas, gruposDaParada, nomeDaAcao, type DadosRoteiro, type GrupoRoteiro, type LinhaRoteiro, type ParadaRoteiro } from "./dados-roteiro";

const tinta = "#243135", apoio = "#43534D", filete = "#BFCDC4", branco = "#FFFFFF";
const paleta = {
  entrega: { tom: "#953D16", fundo: "#FFF1E6", borda: "#DFC4B0" },
  coleta: { tom: "#205D55", fundo: "#E8F3EC", borda: "#B2CEC2" },
  tarefa: { tom: "#3D5268", fundo: "#EDF2F7", borda: "#C2CEDB" }
};
type Estilo = "nome" | "nota" | "doc" | "quantidade";
const fonte = { nome: 13.1, nota: 10.6, doc: 10.4, quantidade: 11.3 };
type Texto = { valor: string; estilo: Estilo };
type LinhaVisual = { texto?: Texto; lateral?: string };
type MaterialMedido = { linhas: LinhaVisual[]; larguraQtd: number };
const passo = 15.1, respiro = 13, legenda = 65, topoDuplo = 27, minimo = 48;

export function gerarPdfRoteiro(r: DadosRoteiro) {
  const pdf = new jsPDF({ unit: "pt", format: "a4", compress: true, putOnlyUsedFonts: true });
  pdf.setProperties({ title: r.titulo + " · " + r.carga, author: "Concept21 Aluminium", subject: r.ambiente });
  const largura = pdf.internal.pageSize.getWidth(), altura = pdf.internal.pageSize.getHeight();
  const margem = 34, dir = largura - margem, corpoX = margem + 43, corpoW = dir - corpoX;
  const limite = altura - 86, eixo = margem + 15;
  const pontos = new Map<number, number[]>();

  function letra(tam: number, forte = false, cor = tinta) {
    pdf.setFont("helvetica", forte ? "bold" : "normal").setFontSize(tam).setTextColor(cor);
  }
  function texto(t: string, x: number, y: number, tam: number, forte = false, cor = tinta, align: "left" | "right" | "center" = "left") {
    letra(tam, forte, cor);
    pdf.text(t, x, y, { align });
  }
  function medida(t: string, tam: number, forte = false) {
    letra(tam, forte);
    return pdf.getTextWidth(t);
  }
  function quebrar(t: string, w: number, tam: number, forte = false): string[] {
    if (!t) return [];
    letra(tam, forte);
    return pdf.splitTextToSize(t, Math.max(w, 20)) as string[];
  }
  function traco(x: number, y: number, x2: number, y2: number, cor = filete, esp = .75) {
    pdf.setDrawColor(cor).setLineWidth(esp).line(x, y, x2, y2);
  }
  function caixa(x: number, y: number, w: number, h: number, fundo: string, borda = fundo, raio = 3) {
    pdf.setFillColor(fundo).setDrawColor(borda).setLineWidth(.7).roundedRect(x, y, w, h, raio, raio, "FD");
  }
  function caminhao(x: number, y: number, escala: number) {
    for (const painel of carroceria) {
      const caminho = painel.pontos.map(([px, py], i) => ({ op: i ? "l" : "m", c: [x + px * escala, y + py * escala] }));
      pdf.setDrawColor(corVeiculo.tinta).setFillColor(painel.cor).setLineWidth(1.5 * escala);
      pdf.path([...caminho, { op: "h", c: [] }]).fillStroke();
    }
    vincos.forEach(([x1, y1, x2, y2], i) => traco(x + x1 * escala, y + y1 * escala,
      x + x2 * escala, y + y2 * escala, i < 8 || i === vincos.length - 1 ? corVeiculo.sombra : corVeiculo.tinta, 1.3 * escala));
    for (const px of rodas) {
      pdf.setFillColor(corVeiculo.tinta).circle(x + px * escala, y + 42 * escala, 6.6 * escala, "F");
      pdf.setFillColor(branco).circle(x + px * escala, y + 42 * escala, 2.8 * escala, "F");
    }
  }
  function simbolo(tipo: GrupoRoteiro["tipo"], cx: number, cy: number) {
    const tom = paleta[tipo].tom;
    caixa(cx - 8.6, cy - 8.6, 17.2, 17.2, tom, tom, 2.8);
    if (tipo === "tarefa") {
      for (const yy of [-3, 1, 5]) { traco(cx - 4, cy + yy, cx - 3, cy + yy, branco, 1.1); traco(cx, cy + yy, cx + 4, cy + yy, branco, 1.1); }
      return;
    }
    const arestas = [[-5, -3, 0, -5.5], [0, -5.5, 5, -3], [5, -3, 0, -.3], [0, -.3, -5, -3],
      [-5, -3, -5, 2.8], [-5, 2.8, 0, 5.3], [0, 5.3, 0, -.3], [5, -3, 5, -.7]];
    for (const [x1, y1, x2, y2] of arestas) traco(cx + x1, cy + y1, cx + x2, cy + y2, branco, 1);
    traco(cx + 2.2, cy + 3.6, cx + 7, cy + 3.6, branco, 1.25);
    if (tipo === "coleta") traco(cx + 4.6, cy + 1.2, cx + 4.6, cy + 6, branco, 1.25);
  }
  function pin(x: number, y: number) {
    pdf.setDrawColor(apoio).setLineWidth(.95).circle(x, y - 2.1, 2.8, "S");
    traco(x - 2.4, y - .6, x, y + 3.5, apoio, .95);
    traco(x, y + 3.5, x + 2.4, y - .6, apoio, .95);
  }
  function paginaSeguinte() {
    pdf.addPage();
    pdf.addImage(logo, "PNG", margem, 21, 94, 15.5, "marca");
    texto(r.titulo + "  ·  " + r.carga + "  ·  " + r.data, dir, 32, 10, true, apoio, "right");
    traco(margem, 43, dir, 43);
    return 55;
  }

  pdf.addImage(logo, "PNG", margem, 22, 110, 18.2, "marca");
  texto("EXPEDIÇÃO   /   " + r.ambiente.toLocaleUpperCase("pt-BR"), dir, 35, 8.8, true, apoio, "right");
  texto(r.titulo, margem, 80, 32, true);
  const wCarga = Math.max(83, medida(r.carga, 17, true) + 43);
  caixa(dir - wCarga, 57, wCarga, 26, "#FFF3E7", "#DEAA87", 4);
  texto("CARGA", dir - wCarga + 7, 73.5, 7.7, true, "#87401E");
  texto(r.carga, dir - 7, 76.6, 16.5, true, tinta, "right");

  const faixaY = 96, faixaH = 48;
  caixa(margem, faixaY, dir - margem, faixaH, "#F0F4F0", "#CBD6CD", 4);
  caminhao(margem + 7, faixaY + 8.5, .6);
  texto("ORIGEM", margem + 94, faixaY + 18, 8.2, true, apoio);
  texto(r.origem, margem + 94, faixaY + 34, 14, true);
  const xVolumes = dir - 229, xParadas = dir - 90;
  traco(xVolumes, faixaY + 9, xVolumes, faixaY + 39);
  traco(xParadas, faixaY + 9, xParadas, faixaY + 39);
  function metrica(x: number, w: number, n: number | null, rotulo: string) {
    const numero = n === null ? "" : String(n);
    const desloca = numero ? medida(numero, 24, true) + 6 : 0;
    if (numero) texto(numero, x, faixaY + 32, 24, true);
    const linhas = quebrar(rotulo, w - desloca, 11, true);
    linhas.forEach((l, i) => texto(l, x + desloca, faixaY + 28 - (linhas.length - 1) * 6 + i * 12, 11, true));
  }
  metrica(xVolumes + 11, xParadas - xVolumes - 18, r.volumesSaida || null, r.resumoSaida.replace(/^\d+\s+/, ""));
  const recorte = r.apenasParada && r.paradas[0];
  metrica(xParadas + 10, dir - xParadas - 14, recorte ? null : r.totalParadas,
    recorte ? "Parada " + recorte.numero + " de " + r.totalParadas : r.totalParadas === 1 ? "parada" : "paradas");
  let x = margem, y = faixaY + faixaH + 14, baseCampos = y + 17;
  for (const [campo, valor, w] of [["Data",r.data,98],[r.tipoSaida,r.saida,102],["Motorista",r.motorista,158],["Veículo",r.veiculo,dir - margem - 358]] as const) {
    texto(campo.toLocaleUpperCase("pt-BR"), x, y, 8.3, true, apoio);
    const linhas = quebrar(valor, w - 8, 11.8, true);
    linhas.forEach((l, i) => texto(l, x, y + 15 + i * 14, 11.8, true));
    baseCampos = Math.max(baseCampos, y + 15 + (linhas.length - 1) * 14);
    x += w;
  }
  y = baseCampos + 10;
  traco(margem, y, dir, y);
  y += 13;

  function medirCabecalho(p: ParadaRoteiro) {
    const volumes = p.volumesEntrega ? p.volumesEntrega + (p.volumesEntrega === 1 ? " volume" : " volumes") : "";
    const espacoDescarga = volumes ? Math.max(medida(volumes, 14.2, true), medida("para descarregar", 10)) + 26 : 0;
    const nomes = quebrar(p.nome, corpoW - 3 - espacoDescarga, 19, true);
    const endereco = p.varios ? "Endereço em cada romaneio" : p.endereco || "Endereço a confirmar  __________________________";
    const enderecos = quebrar(endereco, corpoW - 16 - espacoDescarga, 11.6);
    return { nomes, enderecos, volumes, espacoDescarga, h: 17 + nomes.length * 20 + enderecos.length * 14 + 4 };
  }
  function cabParada(p: ParadaRoteiro, cab: ReturnType<typeof medirCabecalho>, pos: number, continua: boolean) {
    const pagina = pdf.getCurrentPageInfo().pageNumber;
    const py = pos + 17;
    const nos = pontos.get(pagina) ?? [];
    nos.push(py);
    pontos.set(pagina, nos);
    pdf.setFillColor("#29433F").circle(eixo, py, 14.1, "F");
    texto(String(p.numero).padStart(2, "0"), eixo, py + 5, p.numero < 100 ? 14.6 : 11.5, true, branco, "center");
    const rotulo = [p.tipo?.toLocaleUpperCase("pt-BR"), continua ? "CONTINUAÇÃO" : ""].filter(Boolean).join("  /  ");
    if (rotulo) texto(rotulo, corpoX, pos + 8, 8.5, true, "#775C46");
    cab.nomes.forEach((t, i) => texto(t, corpoX, pos + 29 + i * 20, 19, true));
    const by = pos + 29 + (cab.nomes.length - 1) * 20 + 16;
    pin(corpoX + 4, by - 4);
    cab.enderecos.forEach((t, i) => texto(t, corpoX + 13, by + i * 14, 11.6, false, apoio));
    if (cab.volumes) {
      const vx = dir - cab.espacoDescarga + 18;
      traco(vx - 7, pos + 14, vx - 7, pos + 39, "#D48A5F", 1.5);
      texto(cab.volumes, vx, pos + 25, 14.2, true);
      texto(continua ? "total da parada" : "para descarregar", vx, pos + 38, 10, false, apoio);
    }
    return pos + cab.h;
  }

  function medirItem(item: LinhaRoteiro, w: number, duplo: boolean): MaterialMedido {
    const miolo = w - (duplo ? 0 : legenda) - 22;
    const pares = item.embalagens ?? [{ nome: item.nome, quantidade: item.quantidade, etiqueta: undefined }];
    const larguraQtd = duplo ? 0 : Math.min(121, Math.max(0, ...pares.map(e => e.quantidade ? medida(e.quantidade, fonte.quantidade, true) + 10 : 0)));
    const disponivel = miolo - (larguraQtd ? larguraQtd + 9 : 0);
    const linhas: LinhaVisual[] = [];
    function adicionar(valor: string | undefined, estilo: Estilo) {
      if (!valor) return;
      const espaco = estilo === "quantidade" ? disponivel - 10 : disponivel;
      for (const t of quebrar(valor, espaco, fonte[estilo], estilo !== "nota")) linhas.push({ texto: { valor: t, estilo } });
    }
    for (const e of pares) {
      const inicio = linhas.length;
      adicionar(e.nome, "nome");
      if (duplo) adicionar(e.quantidade, "quantidade");
      if (e.etiqueta) adicionar("Etiqueta " + e.etiqueta, "nota");
      if (larguraQtd && e.quantidade) quebrar(e.quantidade, larguraQtd - 9, fonte.quantidade, true).forEach((q, i) => {
        (linhas[inicio + i] ??= {}).lateral = q;
      });
    }
    adicionar(item.referenciaDoc, "doc");
    adicionar(item.detalhe, "nota");
    for (const nota of item.notas ?? []) adicionar(nota, "nota");
    return { linhas, larguraQtd };
  }
  const alturaItem = (m: MaterialMedido) => respiro + Math.max(1, m.linhas.length) * passo;
  const alturaGrupo = (itens: MaterialMedido[], duplo: boolean) =>
    Math.max(minimo, (duplo ? topoDuplo : 0) + itens.reduce((soma, m) => soma + alturaItem(m), 0));

  function desenharGrupo(g: GrupoRoteiro, itens: MaterialMedido[], px: number, py: number, w: number, h: number, duplo: boolean) {
    const cor = paleta[g.tipo];
    caixa(px, py, w, h, branco, cor.borda, 4);
    if (duplo) {
      caixa(px + .7, py + .7, w - 1.4, topoDuplo - 1, cor.fundo, cor.fundo, 3.4);
      simbolo(g.tipo, px + 19, py + topoDuplo / 2);
      texto(nomeDaAcao[g.tipo], px + 34, py + 18, 13.1, true, cor.tom);
    } else {
      caixa(px + .7, py + .7, legenda - 1, h - 1.4, cor.fundo, cor.fundo, 3.4);
      const centro = px + legenda / 2, yIcone = py + Math.min(h / 2 - 6, 23);
      simbolo(g.tipo, centro, yIcone);
      texto(nomeDaAcao[g.tipo], centro, yIcone + 20, 12.5, true, cor.tom, "center");
    }
    const tx = px + (duplo ? 0 : legenda) + 11;
    let itemY = py + (duplo ? topoDuplo : 0);
    for (const [indice, m] of itens.entries()) {
      if (indice) traco(tx, itemY, px + w - 10, itemY, "#D1D8D3", .6);
      for (const [i, l] of m.linhas.entries()) {
        const by = itemY + 16.6 + i * passo;
        if (l.texto) {
          const { valor, estilo } = l.texto;
          const emCaixa = estilo === "quantidade";
          if (emCaixa) caixa(tx, by - 10.7, medida(valor, fonte.quantidade, true) + 9, 14, cor.fundo, cor.fundo, 2.3);
          texto(valor, tx + (emCaixa ? 4.5 : 0), by, fonte[estilo], estilo !== "nota",
            estilo === "nome" ? tinta : emCaixa ? cor.tom : apoio);
        }
        if (l.lateral) {
          const qx = px + w - 10;
          caixa(qx - m.larguraQtd, by - 10.7, m.larguraQtd, 14, cor.fundo, cor.fundo, 2.3);
          texto(l.lateral, qx - 4.5, by, fonte.quantidade, true, cor.tom, "right");
        }
      }
      itemY += alturaItem(m);
    }
  }

  for (const p of r.paradas) {
    const cab = medirCabecalho(p), grupos = gruposDaParada(p.linhas), intervalo = 7;
    const duplo = cabeEmDuasColunas(grupos), w = duplo ? (corpoW - intervalo) / 2 : corpoW;
    const blocos = grupos.map(g => {
      const itens = g.linhas.map(l => medirItem(l, w, duplo));
      return { g, itens, h: alturaGrupo(itens, duplo) };
    });
    const total = blocos.length ? (duplo ? Math.max(...blocos.map(b => b.h)) :
      blocos.reduce((soma, b) => soma + b.h, 0) + (blocos.length - 1) * intervalo) : 28;
    // As paradas curtas viajam inteiras. Para as extensas, reserva-se espaço para o primeiro material.
    const nova = limite - 55 - cab.h;
    const alturaPrimeiro = alturaItem(blocos[0]?.itens[0] ?? { linhas: [], larguraQtd: 0 });
    const minimoInicial = Math.max(minimo, alturaPrimeiro > nova ? respiro + 3 * passo : alturaPrimeiro);
    if (y + cab.h + (total <= nova ? total : minimoInicial) > limite) y = paginaSeguinte();
    y = cabParada(p, cab, y, false);
    if (!blocos.length) { texto("Parada em preparação", corpoX, y + 16, 11, false, apoio); y += 29; }
    if (duplo) {
      blocos.forEach((b, i) => desenharGrupo(b.g, b.itens, corpoX + i * (w + intervalo), y, w, total, true));
      y += total;
    } else for (const bloco of blocos) {
      let indice = 0, deslocamento = 0;
      while (indice < bloco.itens.length) {
        const primeiro = bloco.itens[indice];
        const alturaRestante = respiro + (primeiro.linhas.length - deslocamento) * passo;
        const minimoDoItem = alturaRestante > nova ? respiro + 3 * passo : alturaRestante;
        if (limite - y + .01 < Math.max(minimo, minimoDoItem)) y = cabParada(p, cab, paginaSeguinte(), true);
        let livre = limite - y;
        const fatia: MaterialMedido[] = [];
        while (indice < bloco.itens.length) {
          const item = bloco.itens[indice], restantes = item.linhas.length - deslocamento;
          const cabem = Math.floor((livre - respiro + .01) / passo);
          if (cabem < 1 || (fatia.length && restantes > cabem)) break;
          const usadas = Math.min(restantes, cabem);
          fatia.push({ ...item, linhas: item.linhas.slice(deslocamento, deslocamento + usadas) });
          livre -= respiro + usadas * passo;
          deslocamento += usadas;
          if (deslocamento < item.linhas.length) break;
          indice++;
          deslocamento = 0;
        }
        // O cabeçalho e os campos de local têm limites de cadastro. A área útil comporta sempre uma linha.
        if (!fatia.length) throw Error("Não há espaço para o cabeçalho da parada.");
        const usado = alturaGrupo(fatia, false);
        desenharGrupo(bloco.g, fatia, corpoX, y, corpoW, usado, false);
        y += usado + intervalo;
      }
    }
    y += duplo ? 15 : 8;
  }
  if (!r.paradas.length) texto("As paradas aparecem quando a carga é montada.", margem, y + 16, 12, false, apoio);
  const paginas = pdf.getNumberOfPages();
  for (let pg = 1; pg <= paginas; pg++) {
    pdf.setPage(pg);
    const centers = pontos.get(pg) ?? [];
    for (let i = 1; i < centers.length; i++) traco(eixo, centers[i - 1] + 16, eixo, centers[i] - 16, "#CCA180", 1.15);
    if (pg === paginas) {
      const rec = Math.min(y + 19, altura - 84);
      pdf.setLineDashPattern([3, 3], 0);
      traco(corpoX, rec, dir, rec);
      pdf.setLineDashPattern([], 0);
      texto("Recado para a Expedição", corpoX, rec + 14, 10.8, true);
      const fim = corpoX + medida("Recado para a Expedição", 10.8, true);
      texto("(se houver)", fim + 5, rec + 14, 9.7, false, apoio);
      traco(corpoX, rec + 34, dir, rec + 34);
      traco(corpoX, rec + 54, dir, rec + 54);
    }
    texto("Concept21 Aluminium  ·  Expedição  ·  " + r.carga, margem, altura - 14, 8.6, false, apoio);
    texto("Pág. " + pg + " de " + paginas, dir, altura - 14, 8.6, true, apoio, "right");
  }
  return pdf;
}
