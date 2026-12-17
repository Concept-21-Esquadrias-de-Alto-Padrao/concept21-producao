import "server-only";
import { requireAuthenticatedProfile } from "@/lib/server-access";
import type { DrawingStatus, DrawingSummary } from "@/lib/prod-drawing-source";

export async function readProdDrawingSummary(prodId: string): Promise<DrawingSummary> {
  const { admin, profile } = await requireAuthenticatedProfile();
  const [source, items] = await Promise.all([
    admin.from("production_drawing_sources").select("file_name,source_hash")
      .eq("company_id", profile.company_id).eq("prod_id", prodId).maybeSingle(),
    admin.from("production_piece_drawing_status").select("piece_id,status")
      .eq("company_id", profile.company_id).eq("prod_id", prodId).neq("status", "sem_pdf"),
  ]);
  if (source.error || items.error) return { source: null, byPiece: {}, unavailable: true };
  const byPiece: Record<string, DrawingStatus> = Object.fromEntries(items.data.map(r => [r.piece_id, r.status]));
  return { source: source.data, byPiece };
}
