"use server";

import { applyLivre as advanceLivre, type LivreCommand, type LivreScenario, type LivreState } from "./livre-model";
import { livreAccess, pilotTable, readLivre } from "./store";

export async function applyLivre(scenario: LivreScenario, version: number, command: LivreCommand):
  Promise<{ state: LivreState; error?: string }> {
  const context = await livreAccess(scenario);
  const { state, exists } = await readLivre(context, scenario);
  const conflict = "A ficha foi atualizada. Confira as quantidades antes de continuar.";
  if (state.version !== version) return { state, error: conflict };

  const { profile } = context;
  const at = new Date().toISOString();
  let next: LivreState;
  try {
    next = advanceLivre(state, command, profile.name || profile.id, at, profile.id);
  } catch (error) {
    return { state, error: error instanceof Error ? error.message : "Operação inválida." };
  }
  if (next === state) return { state };

  const table = context.admin.from(pilotTable);
  const patch = { state: next, version: next.version, updated_by: profile.id, updated_at: at };
  const saved = exists
    ? await table.update(patch).eq("company_id", profile.company_id)
        .eq("scenario", scenario).eq("version", version).select("version").maybeSingle()
    : await table.insert({ ...patch, company_id: profile.company_id, scenario }).select("version").single();
  if (!saved.error && saved.data) return { state: next };

  const latest = await readLivre(context, scenario);
  return {
    state: latest.state,
    error: latest.state.version !== version ? conflict : "Não foi possível salvar. Confira a ficha antes de tentar novamente.",
  };
}
