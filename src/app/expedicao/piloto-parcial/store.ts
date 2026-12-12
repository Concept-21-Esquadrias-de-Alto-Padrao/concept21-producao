import "server-only";
import { HttpError, requirePermissionAccess } from "@/lib/server-access";
import { isPilotEnvironment } from "./environment";
import { emptyPilot, isPilotScenario, type PilotScenario, type PilotState } from "./pilot-model";
import { initialLivre, isLivreScenario, type LivreScenario, type LivreState } from "./livre-model";

export const pilotTable = "production_hml_component_pilots";

async function requirePilotPermission() {
  if (!isPilotEnvironment()) throw new HttpError(404, "Piloto indisponível.");
  try {
    return await requirePermissionAccess("production.pointing.perform");
  } catch (error) {
    if (!(error instanceof HttpError) || error.status !== 403) throw error;
    return requirePermissionAccess("production.shipping.manage", "Este perfil não tem acesso à Expedição.");
  }
}

export async function pilotAccess(scenario: PilotScenario) {
  if (!isPilotScenario(scenario)) throw new HttpError(404, "Piloto indisponível.");
  return requirePilotPermission();
}

export async function livreAccess(scenario: LivreScenario) {
  if (!isLivreScenario(scenario)) throw new HttpError(404, "Piloto indisponível.");
  return requirePilotPermission();
}

type PilotContext = Awaited<ReturnType<typeof requirePilotPermission>>;

async function readState<State>(context: PilotContext, scenario: PilotScenario | LivreScenario, initial: () => State) {
  const { data, error } = await context.admin.from(pilotTable).select("state")
    .eq("company_id", context.profile.company_id).eq("scenario", scenario).maybeSingle();
  if (error) throw new Error("Não foi possível carregar a ficha de teste.");
  return { state: data ? data.state as State : initial(), exists: !!data };
}

export function readPilot(context: PilotContext, scenario: PilotScenario) {
  return readState<PilotState>(context, scenario, emptyPilot);
}

export function readLivre(context: PilotContext, scenario: LivreScenario) {
  return readState<LivreState>(context, scenario, initialLivre);
}
