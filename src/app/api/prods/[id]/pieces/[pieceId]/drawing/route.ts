import { z } from "zod";
import { getCurrentPermissionFlags, HttpError, requireAuthenticatedProfile } from "@/lib/server-access";
import { isPilotEnvironment } from "@/app/expedicao/piloto-parcial/environment";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ id: string; pieceId: string }> }) {
  const { id, pieceId } = await params;
  if (!isPilotEnvironment() || !z.uuid().safeParse(id).success || !z.uuid().safeParse(pieceId).success) return new Response(null, { status: 404 });
  try {
    const { admin, profile } = await requireAuthenticatedProfile();
    const keys = ["production.prods.view", "production.pointing.view", "production.shipping.manage"];
    const flags = await getCurrentPermissionFlags(keys);
    if (!flags.isMaster && !keys.some(key => flags.permissions[key])) return new Response(null, { status: 403 });
    const { data, error } = await admin.from("production_piece_drawing_status").select("image")
      .eq("company_id", profile.company_id).eq("prod_id", id).eq("piece_id", pieceId).eq("status", "vinculado").maybeSingle();
    if (error) throw error;
    if (!data?.image?.startsWith("data:image/png;base64,")) return new Response("Desenho a conferir.", { status: 404 });
    return new Response(Buffer.from(data.image.slice("data:image/png;base64,".length), "base64"), {
      headers: { "Content-Type": "image/png", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
    });
  } catch (error) {
    return new Response(null, { status: error instanceof HttpError ? error.status : 500 });
  }
}
