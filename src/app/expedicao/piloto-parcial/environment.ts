import "server-only";

export function isPilotEnvironment(): boolean {
  return process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "") === "https://wtwypcjpnvedpbaluzzr.supabase.co"
    && (!process.env.VERCEL_PROJECT_ID || process.env.VERCEL_PROJECT_ID === "prj_rSuzbHdPOnW9khfdarP2uJvhAQD8");
}
