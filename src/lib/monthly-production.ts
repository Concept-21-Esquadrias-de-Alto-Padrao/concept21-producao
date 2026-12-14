import { lifecycleView } from "./lifecycle";
import type { ProductionPiece, ProductionProd } from "./types";

const localDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
});
const monthNames = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

type DateRange = { start: string; end: string };
type Milestone = { planned: string | null; actual: string | null; finished: boolean };
type Month = { month: string; label: string; planned: number; actual: number };
export type MonthlySeries = { months: Month[]; missingPlan: number; missingActual: number };

function dayOf(value?: string | null): string | null {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? localDay.format(date) : null;
}

function periodRange(period: string, now: Date): DateRange | null {
  const today = localDay.format(now);
  if (period === "today") return { start: today, end: today };
  const [year, month, day] = today.split("-").map(Number);
  const calendar = (m: number, d: number) => new Date(Date.UTC(year, m - 1, d)).toISOString().slice(0, 10);
  if (period === "month") return { start: calendar(month, 1), end: calendar(month + 1, 0) };
  if (period === "week") {
    const weekday = new Date(today + "T12:00:00Z").getUTCDay();
    const monday = day - (weekday + 6) % 7;
    return { start: calendar(month, monday), end: calendar(month, monday + 6) };
  }
  return null;
}

function monthlySeries(facts: Milestone[], range: DateRange | null): MonthlySeries {
  const buckets = new Map<string, { planned: number; actual: number }>();
  let missingPlan = 0;
  let missingActual = 0;
  for (const fact of facts) {
    if (!range && !fact.planned) missingPlan++;
    if (!range && fact.finished && !fact.actual) missingActual++;
    for (const key of ["planned", "actual"] as const) {
      const day = fact[key];
      if (!day || (range && (day < range.start || day > range.end))) continue;
      const month = day.slice(0, 7);
      const totals = buckets.get(month) ?? { planned: 0, actual: 0 };
      totals[key]++;
      buckets.set(month, totals);
    }
  }
  const dates = [...buckets.keys()].sort();
  const months: Month[] = [];
  if (dates.length) {
    const cursor = new Date(dates[0] + "-01T12:00:00Z");
    const end = new Date(dates[dates.length - 1] + "-01T12:00:00Z");
    for (; cursor <= end; cursor.setUTCMonth(cursor.getUTCMonth() + 1)) {
      const month = cursor.toISOString().slice(0, 7);
      const label = monthNames[cursor.getUTCMonth()] + "/" + cursor.getUTCFullYear();
      months.push({ month, label, ...(buckets.get(month) ?? { planned: 0, actual: 0 }) });
    }
  }
  return { months, missingPlan, missingActual };
}

export function getMonthlyProduction(
  prods: readonly ProductionProd[], pieces: readonly ProductionPiece[], period: string, now: Date,
) {
  const departures = new Map<string, { day: string; quantity: number }>();
  for (const piece of pieces) {
    if (piece.disposition?.cancelled_at) continue;
    const valid = piece.dispatches?.filter(row => !row.voided_at && row.quantity > 0) ?? [];
    let quantity = 0;
    let last = "";
    for (const row of valid) {
      const day = dayOf(row.departed_at);
      if (!day) continue;
      quantity += row.quantity;
      if (day > last) last = day;
    }
    if (!last || quantity < piece.quantity) continue;
    const previous = departures.get(piece.prod_id);
    departures.set(piece.prod_id, {
      day: previous && previous.day > last ? previous.day : last,
      quantity: (previous?.quantity ?? 0) + piece.quantity,
    });
  }

  const manufacturing: Milestone[] = [];
  const shipping: Milestone[] = [];
  for (const prod of prods) {
    const state = prod.lifecycle;
    if (state?.historical_recorded_at || ["arquivados", "cancelados"].includes(lifecycleView(prod))) continue;
    const manufactured = state?.manufacturing_state === "concluida";
    manufacturing.push({
      planned: dayOf(prod.planned_end_date), actual: manufactured ? dayOf(state.manufactured_at) : null,
      finished: manufactured,
    });
    const shipped = state?.expedition_state === "total";
    const last = departures.get(prod.id);
    const allDispatched = shipped && last && last.quantity === state.total_quantity - state.cancelled_quantity;
    shipping.push({
      planned: dayOf(prod.shipping_plan?.planned_departure), actual: allDispatched ? last.day : null,
      finished: shipped,
    });
  }
  const range = periodRange(period, now);
  return { manufacturing: monthlySeries(manufacturing, range), shipping: monthlySeries(shipping, range) };
}
