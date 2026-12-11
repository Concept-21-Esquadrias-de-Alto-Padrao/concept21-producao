import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";

import { checkCorporateAccess, portalPilotUser } from "@/lib/corporate-access-server";
import { assertSupabasePublicConfig } from "@/lib/supabase/config";

export async function GET(request: NextRequest) {
  const errorDestination = new URL("/login?auth_error=callback", request.url);
  const code = request.nextUrl.searchParams.get("code");

  if (
    process.env.CENTRAL_LOGIN_PILOT_ENABLED !== "true" ||
    request.nextUrl.searchParams.get("next") !== "/" ||
    !code
  ) {
    return NextResponse.redirect(errorDestination, { status: 303 });
  }

  const { url, anonKey } = assertSupabasePublicConfig();
  const response = NextResponse.redirect(new URL("/", request.url), { status: 303 });
  response.headers.set("Cache-Control", "private, no-store");

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
        Object.entries(headers).forEach(([name, value]) => {
          response.headers.set(name, value);
        });
      },
    },
  });

  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.session) {
    return NextResponse.redirect(errorDestination, { status: 303 });
  }

  const expectedPilot = request.cookies.get("__Host-c21-piloto-entrada")?.value;
  if (expectedPilot) {
    const expectedUser = portalPilotUser(expectedPilot);
    const { data: verified, error: verifyError } = await supabase.auth.getUser(data.session.access_token);
    const oidc = verified.user?.identities?.some(identity => identity.provider === "custom:concept21");
    if (!expectedUser || verifyError || verified.user?.id !== expectedUser || !oidc ||
        await checkCorporateAccess(data.session.access_token) !== "allowed") {
      const denied = new NextResponse("O login central não corresponde a um vínculo ativo deste piloto. Volte ao Portal de homologação.", {
        status: 403, headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" },
      });
      denied.cookies.delete("__Host-c21-piloto-entrada");
      return denied;
    }
    response.cookies.delete("__Host-c21-piloto-entrada");
  }
  return response;
}
