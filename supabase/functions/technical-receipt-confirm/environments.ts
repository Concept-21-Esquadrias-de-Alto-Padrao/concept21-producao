const pairs = [
  {
    technical: "https://rnuanogfbhhphnnqxugf.supabase.co",
    production: "https://wtwypcjpnvedpbaluzzr.supabase.co",
    portal: "https://concept21-portal-homologacao.vercel.app",
  },
  {
    technical: "https://jothuhbhlnazyobobtnn.supabase.co",
    production: "https://loqmvdiegizwmpzjthhm.supabase.co",
    portal: "https://concept21-portal.vercel.app",
  },
] as const;

export function receiptEnvironment(technicalUrl?: string) {
  return pairs.find(pair => pair.technical === technicalUrl?.replace(/\/$/, ""));
}
