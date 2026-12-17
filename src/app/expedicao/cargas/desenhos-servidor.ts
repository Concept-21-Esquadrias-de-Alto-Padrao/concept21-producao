import "server-only";
import type { AuthenticatedProfileContext } from "@/lib/server-access";
import { agruparDesenhos, pecaEmAberto, type MotivoDesenho, type PecaManual } from "./desenhos-modelo";

export async function lerDesenhosPendentes({ admin, profile }: AuthenticatedProfileContext) {
  const empresa = profile.company_id;
  const pendentes: { prod: PecaManual["prod"]; status: MotivoDesenho }[] = [];
  const tamanhoPagina = 100;
  let cursor: string | null = null;
  for (;;) {
    let consulta = admin.from("production_prod_pieces")
      .select(`id,disposition:production_piece_dispositions(cancelled_at),
        prod:production_prods!inner(id,prod_number,delivery_forecast,
          lifecycle:production_prod_lifecycle(state,expedition_state,archived_at,completed_at,historical_recorded_at),
          contract:production_contracts!inner(contract_number,work_name,
            lifecycle:production_contract_lifecycle(archived_at,completed_at,historical_recorded_at)))`)
      .eq("company_id", empresa).eq("source", "manual")
      .eq("prod.company_id", empresa).eq("prod.contract.company_id", empresa).eq("prod.contract.active", true)
      .order("id").limit(tamanhoPagina);
    if (cursor) consulta = consulta.gt("id", cursor);
    const pagina = await consulta.overrideTypes<PecaManual[], { merge: false }>();
    if (pagina.error) throw pagina.error;
    if (!pagina.data.length) break;
    const ativas = pagina.data.filter(pecaEmAberto);
    if (ativas.length) {
      const situacoes = await admin.from("production_piece_drawing_status").select("piece_id,prod_id,status")
        .eq("company_id", empresa).in("piece_id", ativas.map(p => p.id)).neq("status", "vinculado")
        .overrideTypes<{ piece_id: string; prod_id: string; status: MotivoDesenho }[], { merge: false }>();
      if (situacoes.error) throw situacoes.error;
      const porPeca = new Map(ativas.map(p => [p.id, p.prod]));
      for (const linha of situacoes.data) {
        const prod = porPeca.get(linha.piece_id);
        if (prod?.id === linha.prod_id) pendentes.push({ prod, status: linha.status });
      }
    }
    if (pagina.data.length < tamanhoPagina) break;
    cursor = pagina.data[pagina.data.length - 1].id;
  }
  return agruparDesenhos(pendentes);
}
