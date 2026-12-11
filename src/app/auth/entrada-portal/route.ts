import { type NextRequest, NextResponse } from "next/server";
import { portalPilotUser } from "@/lib/corporate-access-server";
import { getPublicAppOrigin, assertSupabasePublicConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const pilot = request.nextUrl.searchParams.get("piloto");
  if (!pilot || !portalPilotUser(pilot) || process.env.CENTRAL_LOGIN_PILOT_ENABLED !== "true" ||
      process.env.CORPORATE_GATE_ENABLED !== "true")
    return new NextResponse("Entrada de homologação indisponível.", { status: 404 });

  const origin = getPublicAppOrigin();
  if (request.nextUrl.origin !== origin || !origin.startsWith("https://"))
    return new NextResponse("Origem de homologação inválida.", { status: 400 });
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "custom:concept21",
    options: { redirectTo: new URL("/auth/complete?next=%2F", origin).href, scopes: "openid email profile", skipBrowserRedirect: true },
  });
  if (error || !data.url || new URL(data.url).origin !== new URL(assertSupabasePublicConfig().url).origin)
    return new NextResponse("Identidade central indisponível.", { status: 503 });
  const response = NextResponse.redirect(data.url, { status: 303 });
  response.headers.set("Cache-Control", "no-store");
  response.cookies.set("__Host-c21-piloto-entrada", pilot, { secure: true, httpOnly: true, sameSite: "lax", path: "/", maxAge: 900 });
  return response;
}
