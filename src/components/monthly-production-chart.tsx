"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { MonthlySeries } from "@/lib/monthly-production";

const titles = {
  manufacturing: {
    heading: "Fabricação prevista e realizada por mês", planned: "Término previsto", actual: "Fabricação concluída",
    definition: "Cada PROD conta uma vez no mês do término planejado e uma vez no mês em que a última peça ficou pronta.",
    missingPlan: "sem término planejado", missingActual: "com fabricação concluída sem data registrada",
  },
  shipping: {
    heading: "Expedição prevista e realizada por mês", planned: "Saída prevista", actual: "Saída realizada",
    definition: "Cada PROD conta uma vez no mês da saída programada e uma vez no mês em que a última parte saiu da fábrica.",
    missingPlan: "sem saída programada", missingActual: "com expedição total sem data de saída comprovada",
  },
} as const;
const plannedColor = "#30343a";
const actualColor = "#df650c";

export function MonthlyProductionChart({ kind, series }: { kind: keyof typeof titles; series: MonthlySeries }) {
  const copy = titles[kind];
  const unit = (count: number) => count + (count === 1 ? " PROD" : " PRODs");
  return (
    <section aria-labelledby={kind + "-monthly-heading"} className="min-w-0 rounded-md border border-border bg-card p-4 shadow-sm xl:col-span-2">
      <h2 id={kind + "-monthly-heading"} className="text-base font-semibold text-charcoal">{copy.heading}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{copy.definition}</p>
      <div className="my-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-charcoal">
        <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="h-3 w-3 rounded-sm" style={{ backgroundColor: plannedColor }} />{copy.planned}</span>
        <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="h-3 w-3 rounded-sm" style={{ backgroundColor: actualColor }} />{copy.actual}</span>
      </div>
      {series.months.length ? (
        <>
          <div className="overflow-x-auto" tabIndex={0} role="group" aria-label={"Gráfico em PRODs. " + copy.heading}>
            <div className="h-60" style={{ minWidth: Math.max(280, series.months.length * 68) }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={series.months} barGap={4} margin={{ top: 8, left: 0, right: 10, bottom: 0 }} accessibilityLayer>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
                  <XAxis dataKey="label" tick={{ fontSize: 12 }} tickLine={false} interval={0} />
                  <YAxis allowDecimals={false} width={36} tickLine={false} />
                  <Tooltip formatter={value => unit(Number(value))} cursor={{ fill: "#f4f4f5" }} />
                  <Bar dataKey="planned" name={copy.planned} fill={plannedColor} radius={[3, 3, 0, 0]} maxBarSize={34} isAnimationActive={false} />
                  <Bar dataKey="actual" name={copy.actual} fill={actualColor} radius={[3, 3, 0, 0]} maxBarSize={34} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <details className="mt-2 text-sm">
            <summary className="w-fit cursor-pointer py-2 font-medium text-charcoal">Ver números por mês</summary>
            <table className="mt-1 w-full max-w-lg text-left">
              <caption className="sr-only">{copy.heading} em PRODs</caption>
              <thead><tr><th scope="col" className="py-1">Mês</th><th scope="col" className="text-right">{copy.planned}</th><th scope="col" className="text-right">{copy.actual}</th></tr></thead>
              <tbody>{series.months.map(row => (
                <tr key={row.month} className="border-t border-border">
                  <th scope="row" className="py-1 font-normal">{row.label}</th>
                  <td className="text-right tabular-nums">{row.planned}</td><td className="text-right tabular-nums">{row.actual}</td>
                </tr>
              ))}</tbody>
            </table>
          </details>
        </>
      ) : <p className="py-4 text-sm text-muted-foreground">Nenhuma previsão ou realização com data neste recorte.</p>}
      {series.missingPlan > 0 && <p className="mt-2 text-sm text-charcoal">{unit(series.missingPlan)} {copy.missingPlan}.</p>}
      {series.missingActual > 0 && <p className="mt-2 text-sm text-charcoal">{unit(series.missingActual)} {copy.missingActual}.</p>}
    </section>
  );
}
