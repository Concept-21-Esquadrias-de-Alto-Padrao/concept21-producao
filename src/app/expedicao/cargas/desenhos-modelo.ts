import { lifecycleView, type ContractLifecycle, type ProdLifecycle } from "@/lib/lifecycle";
import type { DrawingStatus } from "@/lib/prod-drawing-source";

export const filtroDesenhos = "/expedicao/cargas?filtro=desenhos";
export function comCarga(caminho: string, carga?: string | number) {
  const id = Number(carga);
  return Number.isSafeInteger(id) && id > 0 ? caminho + (caminho.includes("?") ? "&" : "?") + "carga=" + id : caminho;
}
export type MotivoDesenho = Exclude<DrawingStatus, "vinculado">;

type DatasCiclo = Pick<ContractLifecycle, "archived_at" | "completed_at" | "historical_recorded_at">;
export type PecaManual = {
  id: string;
  disposition: { cancelled_at: string | null } | null;
  prod: {
    id: string;
    prod_number: string;
    delivery_forecast: string | null;
    lifecycle: (DatasCiclo & Pick<ProdLifecycle, "state" | "expedition_state">) | null;
    contract: { contract_number: string; work_name: string | null; lifecycle: DatasCiclo | null };
  };
};

export type PendenciaDesenho = {
  id: string; numero: string; obra: string | null; contrato: string; entrega: string | null;
  quantidade: number; motivos: Set<MotivoDesenho>;
};

export function pecaEmAberto({ disposition, prod }: PecaManual) {
  return !disposition?.cancelled_at && prod.lifecycle?.expedition_state !== "total"
    && lifecycleView(prod) === "em_andamento" && lifecycleView(prod.contract) === "em_andamento";
}

export function agruparDesenhos(
  pecas: { prod: PecaManual["prod"]; status: MotivoDesenho }[],
): PendenciaDesenho[] {
  const grupos = new Map<string, PendenciaDesenho>();
  for (const { prod, status } of pecas) {
    let grupo = grupos.get(prod.id);
    if (!grupo) {
      grupo = { id: prod.id, numero: prod.prod_number, obra: prod.contract.work_name,
        contrato: prod.contract.contract_number, entrega: prod.delivery_forecast, quantidade: 0, motivos: new Set() };
      grupos.set(prod.id, grupo);
    }
    grupo.quantidade++;
    grupo.motivos.add(status);
  }
  const comparar = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" });
  return [...grupos.values()].sort((a, b) =>
    Number(a.entrega === null) - Number(b.entrega === null) || (a.entrega ?? "").localeCompare(b.entrega ?? "")
    || comparar.compare(a.contrato, b.contrato) || comparar.compare(a.numero, b.numero) || a.id.localeCompare(b.id));
}
