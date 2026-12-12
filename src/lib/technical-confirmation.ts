const messages = {
  session: "Entre novamente pelo Portal e reenvie a confirmação.",
  portal_denied: "O Portal não autorizou o reenvio. Confira o primeiro acesso e o vínculo com a Produção no Portal.",
  portal_unavailable: "O Portal está indisponível para validar o acesso. Tente reenviar em instantes.",
  maintenance: "O sistema está em manutenção. Reenvie após a liberação.",
  authorization: "A autorização expirou ou o vínculo mudou. Reabra a ficha e reenvie a confirmação.",
  source: "A Produção não conseguiu validar a autorização desta ordem. Tente reenviar em instantes.",
  channel: "O canal de confirmação entre Produção e Técnico está indisponível. Informe o administrador.",
  technical_first_access: "O Técnico recusou a confirmação na verificação de primeiro acesso. Confira a ativação no Portal e reenvie.",
  technical_access: "O Técnico recusou o acesso da integração. Informe o administrador.",
  revision: "A entrega ou a revisão mudou. Use Buscar ordem do Técnico para conferir a versão.",
  confirmation_record: "O status da entrega e o comprovante do Técnico divergem. Confira a ordem com o Técnico.",
  technical: "O Técnico não respondeu com a confirmação. Consulte a ordem e tente reenviar.",
} as const;
export type ConfirmationProblem = keyof typeof messages;

export class ReceiptConfirmationError extends Error {
  constructor(readonly problem: ConfirmationProblem) { super(messages[problem]); }
}

export function confirmationProblem(code: unknown): ConfirmationProblem {
  return typeof code === "string" && Object.hasOwn(messages, code) ? code as ConfirmationProblem : "technical";
}

export async function validateConfirmationAccess(portal: string, accessToken: string, request = fetch) {
  if (!accessToken) throw new ReceiptConfirmationError("session");
  let response: Response;
  let body;
  try {
    response = await request(portal + "/api/internal/module-access", {
      method: "POST", headers: { Authorization: "Bearer " + accessToken, "Content-Type": "application/json" },
      body: JSON.stringify({ moduleKey: "production" }), redirect: "error", cache: "no-store", signal: AbortSignal.timeout(8000),
    });
    body = await response.json();
  } catch { throw new ReceiptConfirmationError("portal_unavailable"); }
  if (response.ok && body?.allowed === true && body.pilot !== false) return;
  if (body?.maintenance === true) throw new ReceiptConfirmationError("maintenance");
  if (response.status === 401) throw new ReceiptConfirmationError("session");
  if (response.status === 403 || response.ok) throw new ReceiptConfirmationError("portal_denied");
  throw new ReceiptConfirmationError("portal_unavailable");
}
