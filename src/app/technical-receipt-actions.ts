"use server";

import { ReceiptConfirmationError } from "@/lib/technical-confirmation";
import { revalidatePath } from "next/cache";
import { requirePermissionAccess } from "@/lib/server-access";
import { hasRecordedConfirmation, matchOrder, receiptPermission, type ReceiptState } from "@/lib/technical-receipt";

import { acknowledgeDelivery, readPendingConfirmation, readTechnicalOrders } from "@/lib/technical-receipt-server";

type ReceiptActionResult =
  | { message: string; warning: boolean; error?: never }
  | { error: string; message?: never; warning?: never };

async function context(id: string) {
  const { admin, profile, authUserId } = await requirePermissionAccess(receiptPermission, "Sem permissão para receber ordens técnicas.");
  const result = await admin.from("production_prods")
    .select("id,prod_number,technical_order_received_on,external_source,external_id,contract:production_contracts!inner(contract_number,active)")
    .eq("id",id).eq("company_id",profile.company_id).single();
  if (result.error || !result.data) throw new Error("PROD indisponível.");
  const lot=result.data;
  const contract=Array.isArray(lot.contract) ? lot.contract[0] : lot.contract;
  if (!contract?.active) throw new Error("Contrato indisponível.");
  return { admin, profile, authUserId, lot, scope: { company: profile.company_id, contract: contract.contract_number, prod: String(lot.prod_number) } };
}

async function inspect(id:string) {
  const ctx=await context(id);
  const [local,receipt,orders]=await Promise.all([
    ctx.admin.from("production_prod_pieces").select("code:piece_code,qty:quantity,w:width_mm,h:height_mm").eq("company_id",ctx.profile.company_id).eq("prod_id",id),
    ctx.admin.from("production_technical_receipts").select("source,order_id,version,delivery_id,confirmed_at").eq("company_id",ctx.profile.company_id).eq("prod_id",id).maybeSingle(),
    readTechnicalOrders(ctx.scope),
  ]);
  if (local.error || receipt.error) throw new Error("Falha na leitura da programação.");
  const state:ReceiptState={date:ctx.lot.technical_order_received_on,orderId:ctx.lot.external_id,
    linkedVersion:receipt.data?.version ?? null,linkedDelivery:receipt.data?.delivery_id ?? null,confirmed:!!receipt.data?.confirmed_at,pending:!!receipt.data && !receipt.data.confirmed_at,
    remoteConfirmed: !!receipt.data && hasRecordedConfirmation(receipt.data, orders), parts:local.data,orders};
  return {ctx,state};
}

export async function searchTechnicalOrders(id:string) {
  try {return {data:(await inspect(id)).state};}
  catch(error) {return {error:error instanceof Error?error.message:"Falha ao buscar a ordem."};}
}

async function acknowledge(ctx:Awaited<ReturnType<typeof context>>, id:string, existingOnly = false) {
  const {data:row,error}=await ctx.admin.from("production_technical_receipts").select("*")
    .eq("company_id",ctx.profile.company_id).eq("prod_id",id).single();
  if (error || !row) throw new Error("Vínculo indisponível.");
  const confirmed = { message: "Ordem vinculada e recebimento confirmado.", warning: false };
  if (row.confirmed_at) return confirmed;
  try {
    if (existingOnly) {
      const status = await readPendingConfirmation(ctx.scope, row);
      if (status !== "recorded") return { message: status === "unavailable"
        ? "Não foi possível consultar o Técnico. Tente sincronizar em instantes."
        : "A entrega e a revisão vinculadas ainda não têm confirmação no Técnico.", warning: true };
    } else {
      await acknowledgeDelivery(ctx, id, row);
    }
    const synchronization = { message: "O Técnico confirmou. Use Sincronizar confirmação na Produção para atualizar o registro local.", warning: true };
    const update=await ctx.admin.from("production_technical_receipts").update({confirmed_at:new Date().toISOString()})
      .eq("prod_id",id).eq("company_id",ctx.profile.company_id).eq("source",row.source).eq("order_id",row.order_id).eq("delivery_id",row.delivery_id).eq("version",row.version).is("confirmed_at",null)
      .select("prod_id").maybeSingle();
    if (update.error) return synchronization;
    if (!update.data) {
      const current = await ctx.admin.from("production_technical_receipts").select("confirmed_at")
        .eq("prod_id",id).eq("company_id",ctx.profile.company_id).eq("source",row.source)
        .eq("order_id",row.order_id).eq("delivery_id",row.delivery_id).eq("version",row.version).maybeSingle();
      if (current.error || !current.data?.confirmed_at) return synchronization;
    }
    return confirmed;
  } catch (error) {
    const reason = error instanceof ReceiptConfirmationError ? error.message : "Não foi possível verificar a resposta da integração. Consulte a ordem no Técnico.";
    return { message: "Ordem vinculada na Produção. " + reason, warning: true };
  }
}

export async function receiveTechnicalOrder(id:string,delivery:string,version:string,date:string): Promise<ReceiptActionResult> {
  try {
    const {ctx,state}=await inspect(id);
    const order=state.orders.find(item=>item.deliveryId===delivery && item.version===version);
    if (!order || !matchOrder(order,state.parts)) throw new Error("A revisão, as peças ou as medidas exigem conferência. Atualize a consulta.");
    const {error}=await ctx.admin.rpc("production_receive_technical_order",{p_prod:id,p_actor:ctx.profile.id,p_manifest:order,p_received:date||null});
    if(error) throw new Error(error.code==="23505"?"Ordem já vinculada a outra PROD.":error.message);
    const result=await acknowledge(ctx,id);
    revalidatePath(`/prods/${id}`);
    return result;
  } catch(error) {return {error:error instanceof Error?error.message:"Falha ao receber a ordem."};}
}

export async function retryTechnicalConfirmation(id:string, existingOnly = false): Promise<ReceiptActionResult> {
  try {const result=await acknowledge(await context(id),id,existingOnly);revalidatePath(`/prods/${id}`);return result;}
  catch(error){return {error:error instanceof Error?error.message:"Falha ao confirmar."};}
}
