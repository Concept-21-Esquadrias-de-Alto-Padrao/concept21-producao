import type { ExpeditionRomaneioReport } from "./expedition";

// As vias emitidas para a obra-piloto são cópias imutáveis, com o QR do próprio documento.
const vias: Readonly<Record<string,string>> = {
  "ROM-2026-000002": "ROM-2026-000002_Marco_Homologacao.pdf",
  "ROM-2026-000003": "ROM-2026-000003_Folhas_Homologacao.pdf"
};
export function arquivoViaDoPiloto(report: ExpeditionRomaneioReport) {
  if (process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,"") !== "https://wtwypcjpnvedpbaluzzr.supabase.co" ||
      report.contractNumber !== "HML-QR-1512" || report.prodNumber !== "1" ||
      report.client !== "Piloto QR · Cliente fictício" || !report.romaneioNumber) return undefined;
  return vias[report.romaneioNumber];
}
export function baixarViaDoPiloto(report: ExpeditionRomaneioReport) {
  const arquivo=arquivoViaDoPiloto(report);
  if(!arquivo) return false;
  const link=document.createElement("a");
  link.href="/homologacao/recebimento-obra/"+arquivo;
  link.download=arquivo;
  document.body.appendChild(link);
  link.click();
  link.remove();
  return true;
}
