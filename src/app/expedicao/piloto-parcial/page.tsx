import { notFound, redirect } from "next/navigation";
import { HttpError } from "@/lib/server-access";
import { isPilotEnvironment } from "./environment";
import { pilotAccess, readPilot } from "./store";
import { isPilotScenario } from "./pilot-model";
import PilotClient from "./pilot-client";

export const dynamic = "force-dynamic";

export default async function ComponentPilot({ searchParams }: {
  searchParams: Promise<{ cenario?: string | string[] }>;
}) {
  if (!isPilotEnvironment()) notFound();
  const scenario = (await searchParams).cenario ?? "tablet";
  if (!isPilotScenario(scenario)) notFound();
  const context = await pilotAccess(scenario).catch(error => {
    if (error instanceof HttpError && error.status === 401) redirect("/login");
    if (error instanceof HttpError && error.status === 403) notFound();
    throw error;
  });
  const { state } = await readPilot(context, scenario);
  return <PilotClient key={scenario} initial={state} scenario={scenario} />;
}
