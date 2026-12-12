type ReceiverOptions = {
  technical: string;
  production: string;
  serviceKey: string;
  request?: typeof fetch;
};

type Scope = { company: string; contract: string; prod: string; actor: string; delivery: string; version: string };
const uuid = /^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const digest = /^[a-f\d]{64}$/;

function isScope(value: unknown): value is Scope {
  if (!value || typeof value !== "object") return false;
  const fields = value as Record<string, unknown>;
  return ["company", "actor", "delivery"].every(k => typeof fields[k] === "string" && uuid.test(fields[k] as string))
    && ["contract", "prod"].every(k => typeof fields[k] === "string" && (fields[k] as string).length > 0)
    && typeof fields.version === "string" && digest.test(fields.version);
}
function isPublicGatewayKey(key: string) {
  if (key.startsWith("sb_publishable_")) return true;
  try {
    const encoded = key.split(".");
    return encoded.length === 3 && JSON.parse(atob(encoded[1].replace(/-/g, "+").replace(/_/g, "/"))).role === "anon";
  } catch { return false; }
}
function response(status: number, payload: object) {
  return Response.json(payload, { status, headers: { "Cache-Control": "no-store" } });
}

export function confirmationHandler(options: ReceiverOptions) {
  const request = options.request ?? fetch;
  const post = (url: string, headers: Record<string, string>, data: object) => request(url, {
    method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(data),
    redirect: "error", signal: AbortSignal.timeout(8000),
  });

  return async function confirm(req: Request): Promise<Response> {
    if (req.method !== "POST") return response(405, { code: "method" });
    const peer = req.headers.get("x-concept21-receipt-peer");
    const publicKey = req.headers.get("x-production-apikey");
    if (!peer || peer.length > 1024 || !publicKey || publicKey.length > 4096 || !isPublicGatewayKey(publicKey)) return response(401, { code: "channel" });
    const input = await req.json().catch(() => null);
    if (typeof input?.ticket !== "string" || !digest.test(input.ticket)) return response(400, { code: "authorization" });
    try {
      // Only the originating server can issue a ticket. Its one-time redemption supplies all business fields.
      const redeemed = await post(options.production + "/rest/v1/rpc/production_redeem_receipt_confirmation",
        { apikey: publicKey }, { p_ticket: input.ticket, p_peer: peer });
      if (!redeemed.ok) return response(503, { code: "source" });
      const scope: unknown = await redeemed.json();
      if (!isScope(scope)) return response(403, { code: "authorization" });
      const saved = await post(options.technical + "/rest/v1/rpc/technical_confirm_production_receipt",
        { apikey: options.serviceKey, Authorization: "Bearer " + options.serviceKey }, {
          p_token: peer, p_company: scope.company, p_contract: scope.contract, p_prod: scope.prod,
          p_ack_delivery: scope.delivery, p_version: scope.version, p_actor: scope.actor,
        });
      const result = await saved.json();
      if (saved.ok && result?.confirmed === true) return response(200, { confirmed: true });
      if (saved.ok) return response(409, { code: "confirmation_record" });
      if (result?.code === "55000") return response(503, { code: "maintenance" });
      if (result?.code === "42501") {
        const firstAccess = /primeiro acesso/i.test(String(result.message));
        return response(403, { code: firstAccess ? "technical_first_access" : "technical_access" });
      }
      if (result?.code === "P0001" && /revisão|entrega/i.test(String(result.message))) {
        return response(409, { code: "revision" });
      }
    } catch { /* The caller can verify the existing receipt and retry after an interrupted response. */ }
    return response(503, { code: "technical" });
  };
}
