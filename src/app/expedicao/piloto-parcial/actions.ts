"use server";

import { advancePilot, type PilotCommand, type PilotScenario, type PilotState } from "./pilot-model";
import { pilotAccess, pilotTable, readPilot } from "./store";

export async function applyPilot(scenario: PilotScenario, version: number, command: PilotCommand):
  Promise<{ state: PilotState; error?: string }> {
  const context = await pilotAccess(scenario);
  const { exists, state } = await readPilot(context, scenario);
  const conflict = "A carga foi atualizada. Confira o saldo antes de continuar.";
  if (version !== state.version) return { state, error: conflict };
  let next: PilotState;
  try {
    next = advancePilot(state, command, scenario);
  } catch (error) {
    return { state, error: error instanceof Error ? error.message : "Operação inválida." };
  }
  if (next === state) return { state };
  const patch = {
    state: next, version: next.version, updated_by: context.profile.id,
    updated_at: new Date().toISOString(),
  };
  const table = context.admin.from(pilotTable);
  const result = exists
    ? await table.update(patch).eq("company_id", context.profile.company_id)
        .eq("scenario", scenario).eq("version", version).select("state").maybeSingle()
    : await table.insert({ ...patch, company_id: context.profile.company_id, scenario }).select("state").single();
  if (!result.error && result.data) return { state: result.data.state as PilotState };
  const latest = await readPilot(context, scenario);
  return { state: latest.state, error: latest.state.version !== version ? conflict : "Não foi possível salvar a carga. Confira o estado e tente novamente." };
}
