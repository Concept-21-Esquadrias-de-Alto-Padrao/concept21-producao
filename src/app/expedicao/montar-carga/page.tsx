import { notFound } from "next/navigation";
import { isPilotEnvironment } from "../piloto-parcial/environment";
import { PainelCargas } from "./painel";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Montar carga | Expedição Concept21",
  robots: {
    index: false,
    follow: false
  }
};
export default async function MontarCarga({
  searchParams
}: {
  searchParams: Promise<{
    temporario?: string;
    origem?: string;
    via?: string;
  }>;
}) {
  if (!isPilotEnvironment()) notFound();
  const consulta = await searchParams;
  return <PainelCargas temporario={consulta.temporario === "1"} porProd={consulta.origem === "prod"} roteiroInicial={consulta.via === "roteiro"} />;
}
