import { notFound, redirect } from "next/navigation";
import { HttpError } from "@/lib/server-access";
import { isPilotEnvironment } from "./environment";
import { livreAccess, pilotAccess, readLivre, readPilot } from "./store";
import { isPilotScenario } from "./pilot-model";
import { isLivreScenario } from "./livre-model";
import PilotClient from "./pilot-client";
import LivreClient from "./livre-client";

export const dynamic = "force-dynamic";

export default async function ComponentPilot({ searchParams }: {
  searchParams: Promise<{ cenario?: string | string[] }>;
}) {
  if (!isPilotEnvironment()) notFound();
  const scenario = (await searchParams).cenario ?? "tablet";
  if (!isLivreScenario(scenario) && !isPilotScenario(scenario)) notFound();
  const access = isLivreScenario(scenario) ? livreAccess(scenario) : pilotAccess(scenario);
  const context = await access.catch(error => {
    if (error instanceof HttpError && error.status === 401) redirect("/login");
    if (error instanceof HttpError && error.status === 403) notFound();
    throw error;
  });
  if (isLivreScenario(scenario)) {
    const { state } = await readLivre(context, scenario);
    return <LivreClient key={scenario} initial={state} scenario={scenario} />;
  }
  const { state } = await readPilot(context, scenario);
  return <PilotClient key={scenario} initial={state} scenario={scenario} />;
}
