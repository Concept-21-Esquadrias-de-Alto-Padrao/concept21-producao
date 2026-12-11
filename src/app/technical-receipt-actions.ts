"use server";

import { revalidatePath } from "next/cache";
import { requirePermissionAccess } from "@/lib/server-access";
import { hasRecordedConfirmation, matchOrder, receiptPermission, type ReceiptState } from "@/lib/technical-receipt";

import { acknowledgeDelivery, readPendingConfirmation, readTechnicalOrders } from "@/lib/technical-receipt-server";

async function context(id: string) {
  const { admin, profile } = await requirePermissionAccess(receiptPermission, "Sem permissão para receber ordens técnicas.");
  const result = await admin.from("production_prods")
    .select("id,prod_number,technical_order_received_on,external_source,external_id,contract:production_contracts!inner(contract_number,active)")
    .eq("id",id).eq("company_id",profile.company_id).single();
  if (result.error || !result.data) throw new Error("PROD indisponível.");
  const lot=result.data;
  const contract=Array.isArray(lot.contract) ? lot.contract[0] : lot.contract;
  if (!contract?.active) throw new Error("Contrato indisponível.");
  return { admin, profile, lot, scope: { company: profile.company_id, contract: contract.contract_number, prod: String(lot.prod_number) } };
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
  if (row.confirmed_at) return "Ordem vinculada e recebimento confirmado.";
  const pending="Ordem vinculada na Produção. Confirmação pendente no Técnico.";
  try {
    if (existingOnly) {
      const status = await readPendingConfirmation(ctx.scope, row);
      if (status !== "recorded") return "Não foi possível comprovar a confirmação desta entrega e versão no Técnico.";
    } else {
      const reply = await acknowledgeDelivery(ctx.scope, row);
      if (!reply.confirmed) return pending;
    }
    const update=await ctx.admin.from("production_technical_receipts").update({confirmed_at:new Date().toISOString()})
      .eq("prod_id",id).eq("company_id",ctx.profile.company_id).eq("source",row.source).eq("order_id",row.order_id).eq("delivery_id",row.delivery_id).eq("version",row.version).is("confirmed_at",null)
      .select("prod_id").maybeSingle();
    if (update.error) return pending;
    if (!update.data) {
      const current = await ctx.admin.from("production_technical_receipts").select("confirmed_at")
        .eq("prod_id",id).eq("company_id",ctx.profile.company_id).eq("source",row.source)
        .eq("order_id",row.order_id).eq("delivery_id",row.delivery_id).eq("version",row.version).maybeSingle();
      if (current.error || !current.data?.confirmed_at) return pending;
    }
    return "Ordem vinculada e recebimento confirmado.";
  } catch {return pending;}
}

export async function receiveTechnicalOrder(id:string,delivery:string,version:string,date:string) {
  try {
    const {ctx,state}=await inspect(id);
    const order=state.orders.find(item=>item.deliveryId===delivery && item.version===version);
    if (!order || !matchOrder(order,state.parts)) throw new Error("A revisão, as peças ou as medidas exigem conferência. Atualize a consulta.");
    const {error}=await ctx.admin.rpc("production_receive_technical_order",{p_prod:id,p_actor:ctx.profile.id,p_manifest:order,p_received:date||null});
    if(error) throw new Error(error.code==="23505"?"Ordem já vinculada a outra PROD.":error.message);
    const message=await acknowledge(ctx,id);
    revalidatePath(`/prods/${id}`);
    return {message};
  } catch(error) {return {error:error instanceof Error?error.message:"Falha ao receber a ordem."};}
}

export async function retryTechnicalConfirmation(id:string, existingOnly = false) {
  try {const message=await acknowledge(await context(id),id,existingOnly);revalidatePath(`/prods/${id}`);return {message};}
  catch(error){return {error:error instanceof Error?error.message:"Falha ao confirmar."};}
}
