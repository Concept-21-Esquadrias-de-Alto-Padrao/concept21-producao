import { describe, expect, it } from "vitest";
import pdfParse from "pdf-parse/lib/pdf-parse.js";
import { enderecoDoRomaneio } from "../cargas/catalogo";
import { exemplo } from "./exemplo";
import { cabeEmDuasColunas, gruposDaParada, montarRoteiro } from "./dados-roteiro";
import { gerarPdfRoteiro } from "./roteiro-pdf";
describe("Roteiro impresso da Expedição", () => {
  it("reúne as paradas na ordem, sem contar a coleta ou o kit vinculado nos volumes que saem", () => {
    const estado = exemplo();
    const r = montarRoteiro(estado, estado.viagens[0]);
    expect(r.resumoSaida).toBe("6 volumes na saída");
    expect(r.paradas.map(p => p.volumesEntrega)).toEqual([4, 1, 1]);
    expect(r.paradas.map(p => p.nome)).toEqual(["Residencial Ipê", "Casa Horizonte", "Pintura Aurora"]);
    expect(r.paradas[0].linhas.map(l => l.nome)).toEqual(["Marco da janela / Folhas da janela", "Porta de giro"]);
    expect(r.paradas[0].linhas.map(l => l.referenciaDoc)).toEqual(["Romaneio HML-021 · PROD 1 · J01", "Romaneio HML-022 · PROD 2 · P01"]);
    expect(cabeEmDuasColunas(gruposDaParada(r.paradas[2].linhas))).toBe(true);
    expect(r.paradas[0].linhas[1].notas?.join(" ")).toContain("Incluído no romaneio · Kits de fixação · 2 kits");
    expect(r.paradas[2].linhas.map(l => [l.tipo, l.quantidade])).toEqual([["entrega", "1 fardo"], ["coleta", "Quantidade a conferir"]]);
    expect(gerarPdfRoteiro(r).getNumberOfPages()).toBe(1);
  });
  it("preserva o número de ordem no recorte de uma parada e os destinos das coletas", () => {
    const estado = exemplo();
    const r = montarRoteiro(estado, estado.viagens[0], "Pintura Aurora");
    expect(r.paradas.map(p => p.numero)).toEqual([3]);
    expect(r.totalParadas).toBe(3);
    expect(r.resumoSaida).toBe("1 volume para esta parada");
    expect(r.apenasParada).toBe(true);
    expect(r.paradas[0].linhas[1].notas).toContain("Levar para Fábrica Concept21");
  });
  it("usa os endereços emitidos e identifica diferenças entre romaneios na mesma parada", () => {
    const e = exemplo(),
      v = e.viagens[0];
    const enderecos = {
      "HML-021": "Rua Alfa, 12",
      "HML-022": "Rua Beta, 24"
    };
    const p = montarRoteiro(e, v, v.paradas[0].local, enderecos).paradas[0];
    expect(p.varios).toBe(true);
    expect(p.linhas.map(l => l.notas?.[0])).toEqual(Object.values(enderecos));
    expect(montarRoteiro(e, v, undefined, {
      "HML-021": "Rua Alfa, 12",
      "HML-022": "Rua Alfa, 12"
    }).paradas[0].endereco).toBe("Rua Alfa, 12");
    expect(enderecoDoRomaneio("Endereço não informado", "Não informado")).toBe("");
    expect(enderecoDoRomaneio("Rua Alfa, 12", "Goiânia / GO")).toBe("Rua Alfa, 12 · Goiânia / GO");
  });
  it("distingue a previsão da conferência e usa o horário físico de Brasília quando informado", () => {
    const e = exemplo(),
      v = e.viagens[0],
      coleta = v.paradas[2].reservas.find(r => r.id === "l2")!;
    e.lembretes.find(l => l.id === "l2")!.nome = "Buscar perfis pintados";
    Object.assign(coleta, {
      feito: 5,
      recebido: 5,
      faltaBuscar: true
    });
    v.paradas = [{
      ...v.paradas[2],
      reservas: [coleta]
    }];
    v.saidaEm = "2026-12-15T20:07:00Z";
    const r = montarRoteiro(e, v);
    expect(r.saida).toBe("17:07");
    expect(r.tipoSaida).toBe("Saída física");
    expect(r.resumoSaida).toBe("Viagem de coleta");
    expect(r.paradas[0].linhas[0].nome).toBe("Perfis pintados");
    expect(r.paradas[0].linhas[0].quantidade).toBe("Sem previsão inicial");
    expect(r.paradas[0].linhas[0].notas).toContain("Recebido · 5 fardos · ainda falta buscar material");
  });
  it("pagina uma parada extensa e mantém os itens das últimas páginas", async () => {
    const e = exemplo(),
      r = montarRoteiro(e, e.viagens[0]);
    r.paradas[0].linhas = Array.from({
      length: 70
    }, (_, i) => ({
      tipo: "entrega",
      nome: "Item de teste " + i,
      quantidade: "2 volumes",
      notas: ["Conferir no romaneio"]
    }));
    const pdf = gerarPdfRoteiro(r);
    expect(pdf.getNumberOfPages()).toBeGreaterThan(2);
    const lido = await pdfParse(new Uint8Array(pdf.output("arraybuffer")));
    expect(lido.numpages).toBe(pdf.getNumberOfPages());
    expect(lido.text).toContain("Item de teste 69");
    expect(lido.text.match(/Residencial Ipê/g)?.length).toBeGreaterThan(1);
    expect(lido.text).toContain("CONTINUAÇÃO");
    expect(lido.text).toContain("Pintura Aurora");
  });
});
