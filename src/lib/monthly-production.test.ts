import { describe, expect, it } from "vitest";
import { demoSnapshot } from "./demo-data";
import type { ProdLifecycle } from "./lifecycle";
import { getMonthlyProduction } from "./monthly-production";
import { plannedDepartureForInput, plannedDepartureForStorage } from "./shipping-schedule";
import type { ProductionPiece, ProductionProd } from "./types";

const now = new Date("2026-12-14T12:00:00Z");
const life: ProdLifecycle = {
  prod_id: "p", state: "em_andamento", manufacturing_state: "concluida", expedition_state: "sem_saida",
  total_quantity: 2, manufactured_quantity: 2, dispatched_quantity: 0, cancelled_quantity: 0,
  blocker_count: 0, archived_stage_count: 0, manufactured_at: "2026-12-12T12:00:00Z",
  completed_at: null, archived_at: null, archived_by: null, archive_reason: null,
};
function prod(state: Partial<ProdLifecycle> = {}, changes: Partial<ProductionProd> = {}): ProductionProd {
  return { ...demoSnapshot.prods[0], id: "p", planned_end_date: "2027-01-28",
    delivery_forecast: "2027-02-10", lifecycle: { ...life, ...state }, ...changes };
}
function piece(id: string, departed: string, voided: string | null = null): ProductionPiece {
  return { ...demoSnapshot.prodPieces[0], prod_id: "p", id, quantity: 1, disposition: null,
    dispatches: [{ quantity: 1, departed_at: departed, voided_at: voided }] };
}
const sum = (months: { actual: number }[]) => months.reduce((total, row) => total + row.actual, 0);

describe("previsto e realizado em cada mês", () => {
  it("conta a fabricação no mês real, inclusive sem expedição ou encerramento oficial", () => {
    const result = getMonthlyProduction([prod()], [], "all", now);
    expect(result.manufacturing.months.map(r => [r.month, r.planned, r.actual])).toEqual([
      ["2026-12", 0, 1], ["2027-01", 1, 0],
    ]);
    expect(result.shipping.months).toEqual([]);
    expect(result.shipping.missingPlan).toBe(1);
  });
  it("conta a última saída física uma vez e preserva os meses de previsão independentes", () => {
    const full = prod({ expedition_state: "total", dispatched_quantity: 2 }, { shipping_plan: { planned_departure: "2026-12-18T12:00:00Z" } });
    const first = piece("a", "2026-12-11T12:00:00Z");
    const last = piece("b", "2027-02-03T18:00:00Z");
    const voided = piece("c", "2027-03-06T19:00:00Z", "2027-03-07T18:00:00Z");
    const cancelled = { ...piece("d", "2027-03-05T18:00:00Z"), disposition: { piece_id: "d", cancelled_at: "2027-03-10", reason: "cancelada", actor_id: "x" } };
    const rows = getMonthlyProduction([full], [last, cancelled, voided, first], "all", now).shipping.months;
    expect(rows.map(r => [r.month, r.planned, r.actual])).toEqual([
      ["2026-12", 1, 0], ["2027-01", 0, 0], ["2027-02", 0, 1],
    ]);
    expect(sum(getMonthlyProduction([prod({ expedition_state: "parcial" })], [first], "all", now).shipping.months)).toBe(0);
    const incomplete = getMonthlyProduction([full], [first], "all", now).shipping;
    expect(incomplete.missingActual).toBe(1);
    expect(sum(incomplete.months)).toBe(0);
  });
  it("conta realizações sem previsão e ignora baixas históricas, canceladas e arquivadas", () => {
    const changes = { planned_end_date: null, shipping_plan: null };
    const records = [
      prod({ expedition_state: "total", total_quantity: 1 }, changes),
      prod({ archived_at: "2026-12-14" }, { ...changes, id: "arq" }),
      prod({ historical_recorded_at: "2026-12-14" }, { ...changes, id: "hist" }),
      prod({ state: "cancelada" }, { ...changes, id: "cancelada" }),
    ];
    const result = getMonthlyProduction(records, [piece("a", "2026-12-13T13:00:00Z")], "all", now);
    for (const s of [result.manufacturing, result.shipping]) {
      expect(s.missingPlan).toBe(1);
      expect(s.months).toMatchObject([{ month: "2026-12", planned: 0, actual: 1 }]);
    }
  });
  it("aplica hoje, semana e mês a cada evento no fuso de Brasília", () => {
    const sunday = new Date("2027-01-04T01:30:00Z"); // domingo 03/01 em Brasília
    const boundary = prod({ manufactured_at: "2027-01-01T01:15:00Z" }, { planned_end_date: "2027-01-03" });
    const calculate = (period: string) => getMonthlyProduction([boundary], [], period, sunday).manufacturing.months;
    expect(calculate("week").map(r => [r.month,r.planned,r.actual])).toEqual([["2026-12",0,1],["2027-01",1,0]]);
    expect(calculate("month")).toMatchObject([{ month:"2027-01", planned:1, actual:0 }]);
    expect(calculate("today")).toMatchObject([{ month:"2027-01", planned:1, actual:0 }]);
    const december = getMonthlyProduction([boundary], [], "month", now).manufacturing.months;
    expect(december).toMatchObject([{ month:"2026-12", planned:0, actual:1 }]);
  });
  it("edita e salva o horário programado de Brasília na virada do mês", () => {
    expect(plannedDepartureForStorage("2027-01-01T00:15")).toBe("2027-01-01 00:15 America/Sao_Paulo");
    expect(plannedDepartureForInput("2027-01-01T01:15:00+00:00")).toBe("2026-12-31T22:15");
    expect(plannedDepartureForInput("2027-01-01T03:15:00+00:00")).toBe("2027-01-01T00:15");
    expect(plannedDepartureForStorage("2027-01-01T03:15:00Z")).toBe("2027-01-01T03:15:00Z");
  });
});
