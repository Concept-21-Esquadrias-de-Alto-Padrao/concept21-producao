"use client";

import { DrawingLabel } from "@/components/prod-drawings";
import type { DrawingSummary } from "@/lib/prod-drawing-source";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { issueRomaneioAction, type IssuedRomaneio } from "@/app/romaneio-actions";
import { RomaneioPdfButton } from "@/components/romaneio-pdf-button";
import { downloadExpeditionRomaneioPdf } from "@/lib/expedition-romaneio-pdf";
import { formatDateTime } from "@/lib/utils";

export function ProdRomaneiosPanel({
  prodId, romaneios, canIssue, pendingPieces, cargasHml=false, drawings, manualPieces = [], conferirDesenhos = false,
}: {
  cargasHml?:boolean;
  drawings?: DrawingSummary | null;
  manualPieces?: { id: string; code: string }[];
  conferirDesenhos?: boolean;
  prodId: string;
  romaneios: IssuedRomaneio[];
  canIssue: boolean;
  pendingPieces: number;
}) {
  const router = useRouter();
  const [issuing, setIssuing] = useState(false);
  const [message, setMessage] = useState("");
  const pecasPendentes = manualPieces.filter(p => drawings?.byPiece[p.id] !== "vinculado");

  async function issue() {
    setIssuing(true);
    setMessage("");
    try {
      const result = await issueRomaneioAction(prodId);
      if (!result.ok) { setMessage(result.message); return; }
      router.refresh();
      try {
        if(cargasHml) {
          const link=document.createElement("a");
          link.href="/api/expedicao/romaneios/"+result.romaneio.id+"/pdf?download=1";
          link.download=result.romaneio.number+".pdf";
          link.click();
        } else await downloadExpeditionRomaneioPdf(result.romaneio.report);
        setMessage(`${result.romaneio.number} emitido e baixado.`);
      } catch {
        setMessage(`${result.romaneio.number} emitido. Use o botão no histórico para baixar o PDF.`);
      }
    } catch {
      setMessage("Não foi possível emitir o romaneio. Atualize a página e tente novamente.");
    } finally {
      setIssuing(false);
    }
  }

  return <section id="romaneios" className="space-y-4 rounded-md border border-border bg-white p-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="font-semibold">Romaneios da PROD</h2>
        <p className="text-sm text-muted-foreground">Documentos numerados por ano. O PDF e os dados da emissão permanecem disponíveis após a conclusão da carga.</p>
      </div>
      {canIssue && pendingPieces > 0 ? <button type="button" onClick={issue} disabled={issuing} className="min-h-10 rounded-md bg-charcoal px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
        {issuing ? "Emitindo..." : `Emitir romaneio · ${pendingPieces} peça(s)`}
      </button> : null}
    </div>
    {drawings && (manualPieces.length > 0 || conferirDesenhos) && (drawings.unavailable
      ? <p id="desenhos-manuais" role="status" className="text-sm">Não foi possível conferir os desenhos das peças manuais.</p>
      : <details id="desenhos-manuais" open={conferirDesenhos || undefined} className="rounded-md border border-border p-3 text-sm"><summary className="cursor-pointer font-semibold">
          Desenhos das peças manuais · {pecasPendentes.length} a conferir
        </summary>{conferirDesenhos && !pecasPendentes.length && <p className="mt-2">Nenhuma peça manual com desenho a conferir nesta PROD.</p>}
        <ul className="mt-2 space-y-2">{(conferirDesenhos ? pecasPendentes : manualPieces).map(p => <li key={p.id}>
          <strong>{p.code}</strong> · <DrawingLabel prodId={prodId} pieceId={p.id} status={drawings.byPiece[p.id] ?? "sem_pdf"}/>
        </li>)}</ul></details>)}
    {message && <p role="status" className="rounded-md bg-muted p-3 text-sm">{message}</p>}
    {!romaneios.length && <p className="text-sm text-muted-foreground">Nenhum romaneio numerado emitido nesta PROD.</p>}
    {romaneios.map(document => <article key={document.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-3">
      <div>
        <p className="font-semibold">{document.number}</p>
        <p className="text-sm text-muted-foreground">{formatDateTime(document.created_at)} · {Array.isArray(document.report?.rows) ? `${document.report.totalItems} item(ns) · ${document.report.totalVolumes} volume(s)` : "Histórico sem composição digital"}</p>
      </div>
      {cargasHml ? <div className="flex flex-wrap items-center gap-3">
        {Array.isArray(document.report?.rows) && <a href={"/api/expedicao/romaneios/"+document.id+"/pdf"} className="font-semibold underline" target="_blank" rel="noopener">Abrir PDF</a>}
        <a className="font-semibold underline" href={"/expedicao/cargas?prod="+prodId+"&doc="+document.id}>Ver na montagem de carga</a>
      </div> : <RomaneioPdfButton report={document.report} />}
    </article>)}
    <p className="text-xs text-muted-foreground">{cargasHml
      ? "A emissão guarda o romaneio. Na montagem da carga, use Revisar saída para confirmar o embarque."
      : "Emitir o romaneio não confirma saída física. Essa confirmação continua na seção de conclusão da PROD."}</p>
  </section>;
}
