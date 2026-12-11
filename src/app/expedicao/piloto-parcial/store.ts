import "server-only";
import { HttpError, requirePermissionAccess } from "@/lib/server-access";
import { isPilotEnvironment } from "./environment";
import { emptyPilot, type PilotScenario, type PilotState } from "./pilot-model";

export const pilotTable = "production_hml_component_pilots";

export async function pilotAccess(scenario: PilotScenario) {
  if (!isPilotEnvironment() || (scenario !== "tablet" && scenario !== "ensaio")) {
    throw new HttpError(404, "Piloto indisponível.");
  }
  try {
    return await requirePermissionAccess("production.pointing.perform");
  } catch (error) {
    if (!(error instanceof HttpError) || error.status !== 403) throw error;
    return requirePermissionAccess("production.shipping.manage", "Este perfil não tem acesso à Expedição.");
  }
}

export async function readPilot(context: Awaited<ReturnType<typeof pilotAccess>>, scenario: PilotScenario) {
  const { data, error } = await context.admin.from(pilotTable).select("state")
    .eq("company_id", context.profile.company_id).eq("scenario", scenario).maybeSingle();
  if (error) throw new Error("Não foi possível carregar a ficha de teste.");
  return { state: data ? data.state as PilotState : emptyPilot(), exists: !!data };
}
