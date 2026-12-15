import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { HttpError } from "@/lib/server-access";
import { isPilotEnvironment } from "../piloto-parcial/environment";
import { acessoCargas, lerCarga } from "./servidor";
import { CargasCompartilhadas } from "./compartilhadas";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Cargas compartilhadas | Expedição Concept21",
  robots: {
    index: false,
    follow: false
  }
};
export default async function Cargas({
  searchParams
}: {
  searchParams: Promise<{
    prod?: string;
    doc?: string;
    carga?: string;
    via?: string;
  }>;
}) {
  if (!isPilotEnvironment()) notFound();
  const q = await searchParams;
  let ctx;
  try {
    ctx = await acessoCargas();
  } catch (e) {
    if (e instanceof HttpError && e.status === 401) redirect("/login");
    if (e instanceof HttpError && e.status === 403) return <section className="p-6">
      <h1>Acesso à Expedição</h1>
      <p>{e.message}</p>
      <Link href="/expedicao/montar-carga" className="underline">Abrir exemplo fictício</Link>
    </section>;
    throw e;
  }
  const {
    sessao
  } = await lerCarga(ctx);
  const hoje = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date());
  return <CargasCompartilhadas inicial={sessao} prod={q.prod} doc={q.doc} carga={q.carga ? Number(q.carga) : undefined} roteiroInicial={q.via === "roteiro"} hoje={hoje} />;
}
