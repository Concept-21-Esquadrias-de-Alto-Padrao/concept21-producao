"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { buildDrawingIndex } from "@/lib/prod-drawing-source";
import { getCurrentPermissionFlags, requireAuthenticatedProfile } from "@/lib/server-access";
import { isPilotEnvironment } from "@/app/expedicao/piloto-parcial/environment";

const prodCode = (value: string) => String(value).normalize("NFC").trim().toUpperCase().replace(/^PROD\s*/, "").replace(/\s+/g, "").replace(/^0+(?=\d)/, "");

export async function saveProdDrawingSource(prodId: string, form: FormData) {
  if (!isPilotEnvironment() || !z.uuid().safeParse(prodId).success) return { ok: false, message: "PROD indisponível." };
  const { admin, profile } = await requireAuthenticatedProfile();
  const keys = ["production.prods.import_pieces", "production.prods.manage_pieces"];
  const access = await getCurrentPermissionFlags(keys);
  if (!access.isMaster && !keys.some(k => access.permissions[k])) return { ok: false, message: "Seu perfil não pode cadastrar desenhos nesta PROD." };
  const file = form.get("file");
  if (!(file instanceof File) || !file.size || file.size > 3_900_000) {
    return { ok: false, message: "Selecione o PDF Itens da Obra com até 3,9 MB." };
  }
  const companyId = profile.company_id;
  const [prod, previous] = await Promise.all([
    admin.from("production_prods").select("prod_number,production_contracts!inner(contract_number)")
      .eq("company_id", companyId).eq("id", prodId).maybeSingle(),
    admin.from("production_drawing_sources").select("source_hash").eq("company_id", companyId).eq("prod_id", prodId).maybeSingle(),
  ]);
  if (prod.error || previous.error || !prod.data) return { ok: false, message: "Não foi possível consultar a PROD e o PDF atual." };
  const bytes = Buffer.from(await file.arrayBuffer());
  const sourceHash = createHash("sha256").update(bytes).digest("hex");
  if (previous.data?.source_hash === sourceHash) return { ok: true, message: "Este PDF já está vinculado à PROD." };
  const expected = String(form.get("previous_hash") ?? "");
  if (expected !== (previous.data?.source_hash ?? "")) {
    return { ok: false, message: "A PROD já tem outro PDF. Confira o documento atual em Desenhos das peças antes de substituí-lo." };
  }

  try {
    const { extractScopeDrawings } = await import("@/lib/scope-drawings");
    const parsed = await extractScopeDrawings(bytes);
    const related = prod.data.production_contracts;
    const contract = (Array.isArray(related) ? related[0] : related) as { contract_number: string };
    if (!parsed.contractNumber || !parsed.prodNumber || parsed.contractNumber !== String(contract.contract_number).trim()
        || prodCode(parsed.prodNumber) !== prodCode(prod.data.prod_number)) {
      return { ok: false, message: "O contrato ou a PROD deste PDF não corresponde à ficha aberta." };
    }
    if (!parsed.codes.length) return { ok: false, message: "Nenhum código de peça identificável neste PDF." };
    const index = buildDrawingIndex(parsed.codes, parsed.drawings);
    const values = { ...index, file_name: file.name.slice(0, 250), source_hash: sourceHash, updated_by: profile.id, updated_at: new Date().toISOString() };
    const saved = previous.data
      ? await admin.from("production_drawing_sources").update(values).eq("company_id", companyId).eq("prod_id", prodId)
        .eq("source_hash", expected).select("prod_id").maybeSingle()
      : await admin.from("production_drawing_sources").insert({ ...values, prod_id: prodId, company_id: companyId }).select("prod_id").single();
    if (saved.error || !saved.data) {
      if (!saved.data && (!saved.error || saved.error.code === "23505")) {
        const current = await admin.from("production_drawing_sources").select("source_hash")
          .eq("company_id", companyId).eq("prod_id", prodId).maybeSingle();
        if (current.data?.source_hash === sourceHash) return { ok: true, message: "Este PDF já está vinculado à PROD." };
        return { ok: false, message: "Outra pessoa atualizou o PDF. Reabra a ficha para conferir a versão atual." };
      }
      return { ok: false, message: "Não foi possível gravar os desenhos. Reabra a ficha e confira o PDF atual." };
    }
    revalidatePath("/prods/" + prodId);
    revalidatePath("/expedicao/cargas");
    return { ok: true, message: "PDF vinculado. Os desenhos já estão disponíveis nas peças com correspondência única." };
  } catch (error) {
    const msg = error instanceof Error ? error.message : "";
    return { ok: false, message: /^(Confira|Selecione|O PDF|O volume)/.test(msg) ? msg : "Não foi possível ler os desenhos. Confira o PDF Itens da Obra." };
  }
}
