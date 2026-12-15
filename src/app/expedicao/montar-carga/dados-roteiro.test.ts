import { describe, expect, it } from "vitest";
import pdfParse from "pdf-parse/lib/pdf-parse.js";
import { doRegistro, enderecoDoRomaneio } from "../cargas/catalogo";
import { catalogo } from "./modelo";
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
    expect(r.paradas[0].linhas.map(l => l.referenciaDoc)).toEqual(["Romaneio HML-021 · PROD 1 · J01 · 2 volumes", "Romaneio HML-022 · PROD 2 · 2 volumes"]);
    expect(cabeEmDuasColunas(gruposDaParada(r.paradas[2].linhas))).toBe(true);
    expect(r.paradas[0].linhas.flatMap(l => l.embalagens?.map(e => [e.nome, e.quantidade]) ?? [])).toEqual([
      ["Marco da janela", "1 volume"], ["Folhas da janela", "1 volume"], ["P01 · Porta de giro", "1 volume"], ["Kits de fixação · 2 kits", "1 volume"]
    ]);
    expect(r.paradas[2].linhas.map(l => [l.tipo, l.quantidade])).toEqual([["entrega", "1 fardo"], ["coleta", "Sem quantidade prevista"]]);
    expect(r.paradas[2].linhas[1].notas).toContain("A Expedição confere no retorno.");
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
    expect(r.paradas[0].linhas[0].quantidade).toBe("Recebido · 5 fardos");
    expect(r.paradas[0].linhas[0].notas).toContain("Ainda falta buscar material");
    expect(r.paradas[0].linhas[0].notas).not.toContain("A Expedição confere no retorno.");
  });
  it("respeita a etiqueta e o compartilhamento emitidos, sem converter a etiqueta em número de volumes", () => {
    const e = exemplo();
    e.documentos = structuredClone(catalogo(e));
    e.documentos[0] = doRegistro({ id: "id-teste", number: "HML-021", prod_id: "p", work_name: "Residencial Ipê", contract_number: "", prod_number: "1",
      total_volumes: 1, has_copy: true, situation: "emitido", extras: [],
      lines: [{ pieceCode: "J01", quantity: 1, volumes: 1, materials: [
        { label: "Marco", quantity: 1, volumes: 1, volume: "07" }, { label: "Arremates", quantity: 2, volumes: 1, sharedWith: "Marco" }
      ] }] });
    const linha = () => montarRoteiro(e, e.viagens[0]).paradas[0].linhas[0];
    expect(linha().quantidade).toBe("1 volume");
    expect(linha().embalagens?.map(b => [b.nome, b.quantidade, b.etiqueta])).toEqual([["Marco", "1 volume", "07"], ["Arremates", "Junto com Marco", undefined]]);
    e.documentos[0].totalVolumes = 4;
    expect(linha().embalagens).toBeUndefined();
    expect(linha().quantidade).toBe("4 volumes");
    expect(linha().notas).toContain("J01 · Marco · Etiqueta 07");
    expect(linha().notas).toContain("J01 · Arremates · Junto com Marco");
    e.documentos[0].itens[0].volumes = 0;
    expect(linha().embalagens).toBeUndefined();
  });
  it("mantém o saldo das embalagens em romaneios longos e o destino informado nas coletas diretas", () => {
    const e = exemplo();
    e.documentos = structuredClone(catalogo(e));
    const doc = e.documentos[0];
    doc.itens = Array.from({ length: 6 }, (_, i) => ({ id: String(i), nome: "Material " + i, quantidade: 1, unidade: "un.", volumes: 2 }));
    doc.totalVolumes = 12;
    const pintura = e.lembretes.find(l => l.tipo === "coleta" && l.id === "l2")!;
    pintura.destino = "Casa Horizonte";
    const r = montarRoteiro(e, e.viagens[0]);
    expect(r.paradas[0].linhas[0].embalagens?.map(b => b.quantidade)).toEqual(["2 volumes", "2 volumes", "8 volumes"]);
    expect(r.paradas[2].linhas[1].notas).toContain("Levar para Casa Horizonte");
    expect(r.paradas[2].linhas[1].notas).not.toContain("A Expedição confere no retorno.");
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
