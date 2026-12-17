import { NextResponse } from "next/server";
import { z } from "zod";
import { comDesenhoOriginal, type DesenhoDaObra } from "@/lib/romaneio-original";
import { HttpError } from "@/lib/server-access";
import type { ExpeditionRomaneioReport } from "@/lib/expedition";
import { arquivoViaDoPiloto } from "@/lib/recebimento-obra-piloto";
import { acessoCargas } from "@/app/expedicao/cargas/servidor";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const privado = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex"
};
export async function GET(req: Request, {
  params
}: {
  params: Promise<{
    id: string;
  }>;
}) {
  try {
    const {
      admin,
      profile
    } = await acessoCargas();
    const {
      id
    } = await params;
    if (!z.uuid().safeParse(id).success) throw new HttpError(404, "Romaneio indisponível.");
    const {
      data,
      error
    } = await admin.from("production_romaneios").select("number,prod_id,report").eq("company_id", profile.company_id).eq("id", id).maybeSingle();
    if (error) throw error;
    if (!data) throw new HttpError(404, "Romaneio indisponível.");
    if (!Array.isArray(data.report?.rows)) throw new HttpError(422, "A emissão histórica não contém a composição necessária para imprimir.");
    const report: ExpeditionRomaneioReport = {
      ...data.report,
      romaneioNumber: data.number,
      originalDrawingsOnly: true
    };
    const {
      data: situacao,
      error: erroSituacao
    } = await admin.from("production_hml_load_catalog").select("situation").eq("company_id", profile.company_id).eq("id", id).single();
    if (erroSituacao) throw erroSituacao;
    if (situacao.situation === "cancelado") throw new HttpError(409, "Este romaneio foi cancelado.");
    const existente = arquivoViaDoPiloto(report);
    if (existente) return NextResponse.redirect(new URL("/homologacao/recebimento-obra/" + existente, req.url), {
      status: 307,
      headers: privado
    });
    const {
      data: desenhos,
      error: erroDesenhos
    } = await admin.from("production_piece_drawing_status").select("piece_id,piece_code,location,dimensions,image").eq("status", "vinculado").eq("company_id", profile.company_id).eq("prod_id", data.prod_id);
    if (erroDesenhos && !["PGRST205", "42P01"].includes(erroDesenhos.code)) throw erroDesenhos;
    if (desenhos?.length) report.rows = report.rows.map(l => comDesenhoOriginal(l, desenhos as DesenhoDaObra[]));
    const {
      buildRomaneioPdf
    } = await import("@/lib/romaneio-document");
    const pdf = buildRomaneioPdf(report).output("arraybuffer");
    const modo = new URL(req.url).searchParams.get("download") === "1" ? "attachment" : "inline";
    return new Response(pdf, {
      headers: {
        ...privado,
        "Content-Type": "application/pdf",
        "Content-Disposition": modo + '; filename="' + data.number + '.pdf"'
      }
    });
  } catch (e) {
    return new Response(e instanceof HttpError ? e.message : "Não foi possível abrir a via do romaneio.", {
      status: e instanceof HttpError ? e.status : 500,
      headers: privado
    });
  }
}
