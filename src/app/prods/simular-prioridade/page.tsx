import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { HttpError } from "@/lib/server-access";
import { acessoPlanejamento, lerQuadro } from "@/lib/ordens-montagem/servidor";
import { PlanejamentoMontagem } from "@/components/ordens-montagem/planejamento";

export const dynamic = "force-dynamic";
export const metadata = { title: "Prioridades da Montagem | Concept21", robots: { index: false } };

export default async function SimularPrioridade() {
  const ctx = await acessoPlanejamento().catch(error => {
    if (error instanceof HttpError && error.status === 401) redirect("/login");
    if (error instanceof HttpError && error.status === 404) notFound();
    if (error instanceof HttpError && error.status === 403) return null;
    throw error;
  });
  if (!ctx) return <section className="space-y-3 rounded-lg border border-border bg-white p-6">
    <h1 className="text-xl font-semibold">Planejamento restrito</h1>
    <p>A simulação está disponível para Administrador e Gerente de Produção.</p>
    <Link className="underline" href="/pointing#ordens-de-servico">Ir para Apontamentos</Link>
  </section>;
  const quadro = await lerQuadro(ctx);
  return <PlanejamentoMontagem inicial={quadro} />;
}
