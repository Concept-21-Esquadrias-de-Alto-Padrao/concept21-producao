import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DrawingSourceForm } from "@/components/prod-drawings";
import { ListaDesenhos } from "./desenhos-lista";
import { agruparDesenhos, pecaEmAberto, type PecaManual } from "./desenhos-modelo";

vi.mock("@/app/prod-drawing-actions", () => ({ saveProdDrawingSource: vi.fn() }));

const ciclo = { archived_at: null, completed_at: null, historical_recorded_at: null };
function peca(id: string, data: string | null): PecaManual {
  return { id: "peca-" + id, disposition: null, prod: {
    id, prod_number: id, delivery_forecast: data, lifecycle: null,
    contract: { contract_number: "HML-21", work_name: "Obra de teste", lifecycle: null },
  } };
}

describe("desenhos a conferir na Expedição", () => {
  it("considera entregas parciais, ignora cancelamentos, saídas totais e encerramentos da PROD ou do contrato", () => {
    const item = peca("1", null);
    expect(pecaEmAberto(item)).toBe(true);
    const parcial = { ...ciclo, state: "em_andamento", expedition_state: "parcial" } as const;
    expect(pecaEmAberto({ ...item, prod: { ...item.prod, lifecycle: parcial } })).toBe(true);
    expect(pecaEmAberto({ ...item, disposition: { cancelled_at: "2026-12-16" } })).toBe(false);
    for (const alteracao of [
      { archived_at: "2026-12-15" }, { completed_at: "2026-12-15" }, { historical_recorded_at: "2026-12-15" },
    ]) {
      expect(pecaEmAberto({ ...item, prod: { ...item.prod, lifecycle: { ...parcial, ...alteracao } } })).toBe(false);
      expect(pecaEmAberto({ ...item, prod: { ...item.prod, contract: { ...item.prod.contract, lifecycle: { ...ciclo, ...alteracao } } } })).toBe(false);
    }
    expect(pecaEmAberto({ ...item, prod: { ...item.prod, lifecycle: { ...parcial, state: "cancelada" } } })).toBe(false);
    expect(pecaEmAberto({ ...item, prod: { ...item.prod, lifecycle: { ...parcial, expedition_state: "total" } } })).toBe(false);
  });

  it("agrupa cadastros por PROD, ordena por entrega e separa o atalho de PDF da conferência", () => {
    const primeira = peca("2", "2026-12-18").prod;
    const linhas = agruparDesenhos([
      { prod: peca("sem-data", null).prod, status: "sem_pdf" },
      { prod: peca("3", "2027-01-05").prod, status: "divergente" },
      { prod: peca("10", "2026-12-18").prod, status: "sem_codigo" },
      { prod: primeira, status: "sem_pdf" }, { prod: primeira, status: "duplicado" }, { prod: primeira, status: "duplicado" },
    ]);
    expect(linhas.map(x => [x.id, x.quantidade])).toEqual([["2",3],["10",1],["3",1],["sem-data",1]]);
    const tela = renderToStaticMarkup(<ListaDesenhos prods={linhas} podeVincular />);
    expect(tela).toContain("4 PRODs · 6 peças a conferir");
    expect(tela).toContain("Falta o PDF Itens da Obra · Código repetido");
    expect(tela).toContain('/prods/2?origem=desenhos&amp;abrir=pdf#vincular-pdf-desenhos');
    expect(tela).not.toContain('/prods/10?origem=desenhos&amp;abrir=pdf#vincular-pdf-desenhos');
    const leitura = renderToStaticMarkup(<ListaDesenhos prods={linhas} podeVincular={false} />);
    expect(leitura).toContain('/prods/2?origem=desenhos#desenhos-manuais');
    expect(leitura).not.toContain("Vincular PDF");
    const porCarga = renderToStaticMarkup(<ListaDesenhos prods={linhas} podeVincular carga="2" />);
    expect(porCarga).toContain("origem=desenhos&amp;carga=2&amp;abrir=pdf#vincular-pdf-desenhos");
  });

  it("entrega o formulário de PDF já aberto quando acessado pelo atalho da Expedição", () => {
    const props = { prodId: "2", summary: { source: null, byPiece: {} } };
    expect(renderToStaticMarkup(<DrawingSourceForm {...props} aberto />)).toContain('<details open="">');
    expect(renderToStaticMarkup(<DrawingSourceForm {...props} />)).not.toContain('<details open="">');
  });

  it("diferencia a lista vazia de uma consulta indisponível", () => {
    expect(renderToStaticMarkup(<ListaDesenhos prods={[]} podeVincular />)).toContain("Nenhuma peça manual");
    const falha = renderToStaticMarkup(<ListaDesenhos prods={null} podeVincular />);
    expect(falha).toContain("Tentar novamente");
    expect(falha).not.toContain("Nenhuma peça");
  });
});
