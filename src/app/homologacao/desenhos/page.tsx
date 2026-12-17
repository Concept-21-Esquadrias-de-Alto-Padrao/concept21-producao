import Link from "next/link";
import { notFound } from "next/navigation";
import { isPilotEnvironment } from "@/app/expedicao/piloto-parcial/environment";
import { requireAuthenticatedProfile } from "@/lib/server-access";
import { TestDrawingSource } from "./test-drawing-source";

export default async function DrawingExamplePage() {
  if (!isPilotEnvironment()) notFound();
  await requireAuthenticatedProfile();
  const prodId = "9f54ff92-e507-4304-85b4-f6596f484aa6";
  const pdf = "/homologacao/desenhos/itens-da-obra-exemplo.pdf";
  return <main className="mx-auto max-w-2xl space-y-5 p-6">
    <h1 className="text-2xl font-semibold">Desenhos das peças manuais</h1>
    <p>Contrato de teste 99-1217 · PROD 1. O PDF traz a janela J01 uma vez e a J02 duas vezes. A porta P03 está cadastrada apenas na ficha.</p>
    <a className="block font-semibold underline" href={pdf} download>Baixar o PDF Itens da Obra de teste</a>
    <TestDrawingSource prodId={prodId} pdf={pdf} />
    <Link className="block font-semibold underline" href={`/prods/${prodId}#romaneios`}>Conferir os desenhos na ficha da PROD</Link>
  </main>;
}
