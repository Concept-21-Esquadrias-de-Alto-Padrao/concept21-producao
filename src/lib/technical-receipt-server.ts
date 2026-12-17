import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { createSupabaseServerClient } from "./supabase/server";
import type { AuthenticatedProfileContext } from "./server-access";
import { confirmationProblem, ReceiptConfirmationError, validateConfirmationAccess } from "./technical-confirmation";
import { receiptEnvironment } from "../../supabase/functions/technical-receipt-confirm/environments";
import { hasRecordedConfirmation, type LinkedReceipt, type ReceiptOrderKey, type TechnicalOrder } from "./technical-receipt";

type Scope = { company: string; contract: string; prod: string };

async function exchange(scope: Scope) {
  const origin = process.env.TECHNICAL_RECEIPT_URL;
  const key = process.env.TECHNICAL_RECEIPT_PUBLIC_KEY;
  const token = process.env.TECHNICAL_RECEIPT_TOKEN;
  if (!origin || !key || !token) throw new Error("Integração técnica indisponível.");
  const response = await fetch(new URL("/rest/v1/rpc/technical_receipt_exchange", origin), {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(10000), redirect: "error",
    headers: { apikey: key, "Content-Type": "application/json" },
    body: JSON.stringify({ p_token: token, p_company: scope.company, p_contract: scope.contract, p_prod: scope.prod }),
  });
  if (!response.ok) throw new Error("O Técnico não confirmou a operação. Confira a disponibilidade e a revisão da ordem.");
  return response.json();
}

export function readTechnicalOrders(scope: Scope): Promise<TechnicalOrder[]> {
  return exchange(scope);
}

export async function readAvailableTechnicalOrders(company: string, requests: ReceiptOrderKey[]) {
  const available: ReceiptOrderKey[] = [];
  let unavailable = false;
  // Reuse the same read-only exchange as the fiche. Only matching keys leave the server.
  for (let i = 0; i < requests.length; i += 3) {
    const results = await Promise.allSettled(requests.slice(i, i + 3).map(async request => {
      const orders = await readTechnicalOrders({ company, ...request });
      return orders.some(order => order.contract === request.contract && order.prod === request.prod
        && (order.deliveryStatus === "entregue" || order.deliveryStatus === "confirmado")) ? request : null;
    }));
    for (const result of results) {
      if (result.status === "rejected") unavailable = true;
      else if (result.value) available.push(result.value);
    }
  }
  return { available, unavailable };
}

export async function readPendingConfirmation(scope: Scope, receipt: LinkedReceipt) {
  try {
    const orders = await readTechnicalOrders(scope);
    return hasRecordedConfirmation(receipt, orders) ? "recorded" : "pending";
  } catch {
    return "unavailable";
  }
}

export async function acknowledgeDelivery(
  context: Pick<AuthenticatedProfileContext, "admin" | "authUserId" | "profile">,
  prodId: string,
  receipt: LinkedReceipt,
): Promise<void> {
  const environment = receiptEnvironment(process.env.TECHNICAL_RECEIPT_URL);
  const peer = process.env.TECHNICAL_RECEIPT_TOKEN;
  const technicalKey = process.env.TECHNICAL_RECEIPT_PUBLIC_KEY;
  const productionKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!environment || environment.production !== process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "") ||
      !peer || !technicalKey || !productionKey) throw new ReceiptConfirmationError("channel");

  const auth = await createSupabaseServerClient();
  const { data, error: sessionError } = await auth.auth.getSession();
  const session = data.session;
  if (sessionError || !session || session.user.id !== context.authUserId) throw new ReceiptConfirmationError("session");
  await validateConfirmationAccess(environment.portal, session.access_token);

  const ticket = randomBytes(32).toString("hex");
  const hash = (value: string) => createHash("sha256").update(value).digest("hex");
  const issued = await context.admin.rpc("production_issue_receipt_confirmation", {
    p_prod: prodId, p_actor: context.profile.id, p_delivery: receipt.delivery_id, p_version: receipt.version,
    p_digest: hash(ticket), p_peer_digest: hash(peer),
  });
  if (issued.error) throw new ReceiptConfirmationError("source");
  if (issued.data !== true) throw new ReceiptConfirmationError("authorization");

  // Only a short-lived ticket and the existing peer credential travel to Technical.
  let response: Response;
  let reply;
  try {
    response = await fetch(environment.technical + "/functions/v1/technical-receipt-confirm", {
      method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(22000),
      headers: { apikey: technicalKey, "Content-Type": "application/json",
        "x-concept21-receipt-peer": peer, "x-production-apikey": productionKey },
      body: JSON.stringify({ ticket }),
    });
    reply = await response.json();
  } catch { throw new ReceiptConfirmationError("technical"); }
  if (response.ok && reply?.confirmed === true) return;
  throw new ReceiptConfirmationError(confirmationProblem(reply?.code));
}
