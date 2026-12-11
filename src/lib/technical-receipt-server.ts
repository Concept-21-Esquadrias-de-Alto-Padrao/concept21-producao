import "server-only";
import { hasRecordedConfirmation, type LinkedReceipt, type TechnicalOrder } from "./technical-receipt";

type Scope = { company: string; contract: string; prod: string };

async function exchange(scope: Scope, extra: Record<string, string> = {}) {
  const origin = process.env.TECHNICAL_RECEIPT_URL;
  const key = process.env.TECHNICAL_RECEIPT_PUBLIC_KEY;
  const token = process.env.TECHNICAL_RECEIPT_TOKEN;
  if (!origin || !key || !token) throw new Error("Integração técnica indisponível.");
  const response = await fetch(new URL("/rest/v1/rpc/technical_receipt_exchange", origin), {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(10000),
    headers: { apikey: key, "Content-Type": "application/json" },
    body: JSON.stringify({ p_token: token, p_company: scope.company, p_contract: scope.contract, p_prod: scope.prod, ...extra }),
  });
  if (!response.ok) throw new Error("O Técnico não confirmou a operação. Confira a disponibilidade e a revisão da ordem.");
  return response.json();
}

export function readTechnicalOrders(scope: Scope): Promise<TechnicalOrder[]> {
  return exchange(scope);
}

export async function readPendingConfirmation(scope: Scope, receipt: LinkedReceipt) {
  try {
    const orders = await readTechnicalOrders(scope);
    return hasRecordedConfirmation(receipt, orders) ? "recorded" : "pending";
  } catch {
    return "unavailable";
  }
}

export function acknowledgeDelivery(scope: Scope, receipt: LinkedReceipt & {linked_by: string}): Promise<{confirmed: boolean}> {
  return exchange(scope, { p_ack_delivery: receipt.delivery_id, p_version: receipt.version, p_actor: receipt.linked_by });
}
