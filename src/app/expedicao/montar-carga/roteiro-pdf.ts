import { jsPDF } from "jspdf";
import autoTable, { type CellInput, type Table } from "jspdf-autotable";
import { logo } from "../../../lib/romaneio-logo";
import type { DadosRoteiro, LinhaRoteiro, ParadaRoteiro } from "./dados-roteiro";
const tinta = "#242B29",
  cinza = "#505A53",
  linha = "#C9D0CA",
  laranja = "#A74519",
  verde = "#185F58";
const margem = 36,
  topo = 54,
  rodape = 44;
const nomes = {
  entrega: "Entregar",
  coleta: "Buscar",
  tarefa: "Fazer"
};
const cores = {
  entrega: laranja,
  coleta: verde,
  tarefa: tinta
};
export function gerarPdfRoteiro(r: DadosRoteiro) {
  const pdf = new jsPDF({
    unit: "pt",
    format: "a4",
    compress: true,
    putOnlyUsedFonts: true
  });
  pdf.setProperties({
    title: r.titulo + " · " + r.carga,
    author: "Concept21 Aluminium",
    subject: r.ambiente
  });
  const largura = pdf.internal.pageSize.getWidth(),
    altura = pdf.internal.pageSize.getHeight();
  const direita = largura - margem,
    util = direita - margem;
  function fonte(tamanho: number, forte = false, cor = tinta) {
    pdf.setFont("helvetica", forte ? "bold" : "normal").setFontSize(tamanho).setTextColor(cor);
  }
  function escrita(valor: string, x: number, y: number, tam: number, forte = false, cor = tinta, alinhar: "left" | "right" = "left") {
    fonte(tam, forte, cor);
    pdf.text(valor, x, y, {
      align: alinhar
    });
  }
  function quebrar(texto: string, espaco: number, tamanho: number, forte = false): string[] {
    fonte(tamanho, forte);
    return pdf.splitTextToSize(texto, espaco) as string[];
  }
  function traco(x: number, y: number, fimX: number, fimY: number, cor = linha, peso = .65) {
    pdf.setDrawColor(cor).setLineWidth(peso).line(x, y, fimX, fimY);
  }
  function simbolo(x: number, y: number, tipo: LinhaRoteiro["tipo"]) {
    const cor = cores[tipo];
    pdf.setDrawColor(cor).setLineWidth(.95).roundedRect(x, y, 12, 12, 2, 2);
    if (tipo === "tarefa") {
      traco(x + 3, y + 4, x + 9, y + 4, cor, .9);
      traco(x + 3, y + 7, x + 8, y + 7, cor, .9);
      return;
    }
    traco(x + 3, y + 9, x + 9, y + 3, cor, 1);
    if (tipo === "entrega") {
      traco(x + 5, y + 3, x + 9, y + 3, cor, 1);
      traco(x + 9, y + 3, x + 9, y + 7, cor, 1);
    } else {
      traco(x + 3, y + 5, x + 3, y + 9, cor, 1);
      traco(x + 3, y + 9, x + 7, y + 9, cor, 1);
    }
  }
  const paginasIniciadas = new Set<number>([1]);
  function cabecalhoContinuacao() {
    const pagina = pdf.getCurrentPageInfo().pageNumber;
    if (paginasIniciadas.has(pagina)) return;
    paginasIniciadas.add(pagina);
    pdf.addImage(logo, "PNG", margem, 24, 102, 16.8, "marca");
    escrita(r.titulo + "  ·  " + r.carga + "  ·  " + r.data, direita, 37, 9.5, true, cinza, "right");
    traco(margem, 44, direita, 44);
  }
  function novaPagina() {
    pdf.addPage();
    cabecalhoContinuacao();
    return topo;
  }
  pdf.addImage(logo, "PNG", margem, 31, 125, 20.6, "marca");
  escrita("EXPEDIÇÃO  /  " + r.ambiente.toLocaleUpperCase("pt-BR"), direita, 45, 8.4, true, cinza, "right");
  traco(margem, 62, direita, 62);
  escrita(r.titulo, margem, 97, 27, true);
  traco(direita - 62, 74, direita - 62, 99, "#D36B35", 2.1);
  escrita("CARGA", direita - 53, 80, 8.1, true, cinza);
  escrita(r.carga, direita - 53, 98, 18, true);
  traco(margem, 111, direita, 111);
  const campos = [{
    titulo: "Data da viagem",
    valor: r.data,
    w: 105
  }, {
    titulo: r.tipoSaida,
    valor: r.saida,
    w: 95
  }, {
    titulo: "Motorista",
    valor: r.motorista,
    w: 142
  }, {
    titulo: "Veículo",
    valor: r.veiculo,
    w: util - 342
  }];
  let x = margem,
    fimCampos = 144;
  for (const [i, campo] of campos.entries()) {
    if (i) traco(x - 8, 119, x - 8, 144);
    escrita(campo.titulo.toLocaleUpperCase("pt-BR"), x, 128, 8.2, true, cinza);
    const partes = quebrar(campo.valor, campo.w - 17, 11.1, true);
    partes.forEach((v, i) => escrita(v, x, 144 + i * 13, 11.1, true));
    fimCampos = Math.max(fimCampos, 144 + (partes.length - 1) * 13);
    x += campo.w;
  }
  let y = fimCampos + 11;
  pdf.setFillColor("#F1F3EF").setDrawColor(linha).setLineWidth(.6).rect(margem, y, util, 26, "FD");
  pdf.setDrawColor(tinta).setLineWidth(1).rect(margem + 10, y + 8, 10, 6);
  pdf.line(margem + 20, y + 10, margem + 24, y + 10).line(margem + 24, y + 10, margem + 26, y + 13).line(margem + 26, y + 13, margem + 26, y + 15).line(margem + 26, y + 15, margem + 10, y + 15);
  pdf.setFillColor(tinta).circle(margem + 14, y + 16, 1.6, "F").circle(margem + 23, y + 16, 1.6, "F");
  escrita("ORIGEM", margem + 34, y + 17, 8.3, true, cinza);
  escrita(r.origem, margem + 74, y + 17, 10.7, true);
  escrita(r.resumoSaida, direita - 10, y + 17, 10.5, true, tinta, "right");
  y += 38;
  if (r.percurso.length) {
    for (let i = 0; i < r.percurso.length; i += 3) {
      const paradas = r.percurso.slice(i, i + 3);
      const coluna = util / Math.min(3, r.percurso.length);
      let maior = 0;
      for (const [j, p] of paradas.entries()) {
        const px = margem + j * coluna;
        escrita(String(p.numero).padStart(2, "0"), px, y + 6, 9.2, true, laranja);
        traco(px + 18, y + 2.5, px + coluna - 10, y + 2.5, "#BDAA9D", .8);
        const texto = quebrar(p.nome, coluna - 13, 10.4, true);
        texto.forEach((t, n) => escrita(t, px, y + 20 + n * 12, 10.4, true));
        maior = Math.max(maior, texto.length);
      }
      y += 17 + maior * 12;
    }
    y += 5;
  }
  const colunaAcao = 82,
    colunaQtd = 119,
    colunaItem = util - colunaAcao - colunaQtd;
  function tabela(p: ParadaRoteiro, inicio: number) {
    const nomesLocal = quebrar(p.nome, util - 61, 16, true);
    const morada = p.varios ? "Endereços indicados junto aos romaneios" : p.endereco || "Endereço ou referência  __________________________________";
    const moradas = quebrar(morada, util - 64, 10);
    const hCab = 25 + nomesLocal.length * 17.6 + moradas.length * 11.7;
    const informacoes = p.linhas.map(item => {
      const nome = quebrar(item.nome, colunaItem - 12, 12, true);
      const detalhes = [item.detalhe, ...(item.notas ?? [])].filter((t): t is string => Boolean(t)).flatMap(t => quebrar(t, colunaItem - 12, 10));
      const qtd = quebrar(item.quantidade, colunaQtd - 10, 11, true);
      return {
        item,
        nome,
        detalhes,
        qtd,
        h: Math.max(25, 12 + nome.length * 14.3 + detalhes.length * 12.3, 12 + qtd.length * 13)
      };
    });
    const corpo: CellInput[][] = informacoes.map(({
      item,
      nome,
      detalhes,
      h
    }) => [{
      content: nomes[item.tipo],
      styles: {
        textColor: cores[item.tipo],
        fontStyle: "bold",
        cellPadding: {
          top: 8,
          right: 1,
          bottom: 5,
          left: 20
        }
      }
    }, {
      content: [...nome, ...detalhes].join("\n"),
      styles: {
        minCellHeight: h
      }
    }, {
      content: item.quantidade,
      styles: {
        halign: "right",
        fontStyle: "bold"
      }
    }]);
    if (!corpo.length) corpo.push([{
      content: "Parada em preparação",
      colSpan: 3
    }]);
    if (inicio + hCab + Math.min(60, informacoes[0]?.h ?? 25) > altura - rodape) inicio = novaPagina();
    autoTable(pdf, {
      startY: inicio,
      margin: {
        left: margem,
        right: margem,
        top: topo,
        bottom: rodape
      },
      tableWidth: util,
      theme: "plain",
      rowPageBreak: "avoid",
      showHead: "everyPage",
      styles: {
        font: "helvetica",
        fontSize: 10.7,
        textColor: tinta,
        valign: "top",
        lineWidth: 0,
        cellPadding: {
          top: 6,
          left: 5,
          bottom: 6,
          right: 5
        }
      },
      columnStyles: {
        0: {
          cellWidth: colunaAcao
        },
        1: {
          cellWidth: colunaItem
        },
        2: {
          cellWidth: colunaQtd
        }
      },
      head: [[{
        content: "",
        colSpan: 3,
        styles: {
          minCellHeight: hCab
        }
      }]],
      body: corpo,
      willDrawPage: cabecalhoContinuacao,
      willDrawCell: d => {
        if (d.section === "body" && d.column.index === 1 && !d.row.spansMultiplePages && informacoes[d.row.index]) d.cell.text = [];
      },
      didDrawCell: d => {
        const cx = d.cell.x,
          cy = d.cell.y;
        if (d.section === "head") {
          pdf.setFillColor("#F7F8F5").setDrawColor(linha).setLineWidth(.7).rect(cx, cy, util, hCab, "FD");
          pdf.setFillColor("#F9E5D7").setDrawColor("#C86B3E").roundedRect(cx + 9, cy + 9, 30, 33, 3, 3, "FD");
          fonte(16.5, true, "#663214");
          pdf.text(String(p.numero).padStart(2, "0"), cx + 24, cy + 30, {
            align: "center"
          });
          const tx = cx + 48;
          escrita("PARADA " + p.numero + " DE " + r.totalParadas + (p.tipo ? "  /  " + p.tipo.toLocaleUpperCase("pt-BR") : ""), tx, cy + 13, 8.1, true, cinza);
          nomesLocal.forEach((v, i) => escrita(v, tx, cy + 32 + i * 17.6, 16, true));
          moradas.forEach((v, i) => escrita(v, tx, cy + 35 + nomesLocal.length * 17.6 - 6 + i * 11.7, 10, false, cinza));
          return;
        }
        const info = informacoes[d.row.index];
        if (info && d.column.index === 0) simbolo(cx + 3, cy + 6.7, info.item.tipo);
        if (info && d.column.index === 1 && !d.row.spansMultiplePages) {
          info.nome.forEach((v, i) => escrita(v, cx + 5, cy + 15 + i * 14.3, 12, true));
          info.detalhes.forEach((v, i) => escrita(v, cx + 5, cy + 15 + info.nome.length * 14.3 + i * 12.3, 10, false, cinza));
        }
        traco(cx, cy + d.cell.height, cx + d.cell.width, cy + d.cell.height);
      }
    });
    return ((pdf as jsPDF & {
      lastAutoTable: Table;
    }).lastAutoTable.finalY ?? inicio + hCab) + 12;
  }
  for (const p of r.paradas) y = tabela(p, y);
  if (!r.paradas.length) {
    escrita("As paradas aparecem aqui quando a carga é montada.", margem, y + 11, 11);
    y += 31;
  }
  if (y + 71 > altura - rodape) y = novaPagina();
  pdf.setDrawColor(linha).setLineWidth(.7).rect(margem, y, util, 71);
  traco(margem + 1, y, margem + 1, y + 71, "#65736A", 2);
  const nx = margem + 12;
  escrita("Anotações para a Expedição", nx, y + 17, 12, true);
  const fimTitulo = nx + pdf.getTextWidth("Anotações para a Expedição");
  escrita("(se houver)", fimTitulo + 6, y + 17, 9.5, false, cinza);
  escrita("Material que voltou, coleta parcial ou ocorrência na viagem.", nx, y + 31, 10, false, cinza);
  traco(nx, y + 47, direita - 12, y + 47);
  traco(nx, y + 62, direita - 12, y + 62);
  const paginas = pdf.getNumberOfPages();
  for (let i = 1; i <= paginas; i++) {
    pdf.setPage(i);
    traco(margem, altura - 32, direita, altura - 32);
    escrita("Concept21 Aluminium  ·  Expedição  ·  " + r.carga, margem, altura - 19, 8.6, false, cinza);
    escrita("Pág. " + i + " de " + paginas, direita, altura - 19, 8.6, true, cinza, "right");
  }
  return pdf;
}
