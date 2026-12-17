import { notFound, redirect } from "next/navigation";
import { OrdensOperador } from "@/components/ordens-montagem/operacao";
import { acessoOperacao, lerMotivosPausa, lerQuadro } from "@/lib/ordens-montagem/servidor";
import { getCurrentPermissionFlags, HttpError } from "@/lib/server-access";

export const dynamic = "force-dynamic";
export const metadata = { title: "Montagem | Concept21", robots: { index: false } };

export default async function OrdemDaMontagem() {
  const ctx = await acessoOperacao().catch(erro => {
    if (erro instanceof HttpError) {
      if (erro.status === 404) notFound();
      if (erro.status === 401) redirect("/login");
      if (erro.status === 403) redirect("/pointing");
    }
    throw erro;
  });
  const [quadro, acesso, motivos] = await Promise.all([
    lerQuadro(ctx).catch(() => null),
    getCurrentPermissionFlags(["production.pointing.perform"]),
    lerMotivosPausa(ctx).catch(() => []),
  ]);
  return <div data-timing-montagem className="contents"><OrdensOperador inicial={quadro} podeApontar={Boolean(acesso.isMaster || acesso.permissions["production.pointing.perform"])} motivosPausa={motivos}/></div>;
}
