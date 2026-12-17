"use client";

import { useActionState, useEffect } from "react";
import { saveProdDrawingSource } from "@/app/prod-drawing-actions";
import { drawingReasons, type DrawingStatus, type DrawingSummary } from "@/lib/prod-drawing-source";

export function FocoDesenhosExpedicao({ pdf }: { pdf: boolean }) {
  useEffect(() => {
    const id = pdf ? "vincular-pdf-desenhos" : "desenhos-manuais";
    if (window.location.hash !== "#" + id) return;
    // A ficha aparece depois da autenticação. Nesse momento o navegador já tentou seguir a âncora.
    const frame = requestAnimationFrame(() => {
      const secao = document.getElementById(id);
      const alvo = secao?.querySelector<HTMLElement>('input[type="file"], summary') ?? secao;
      alvo?.focus({ preventScroll: true });
      alvo?.scrollIntoView({ block: "center", behavior: "instant" });
    });
    return () => cancelAnimationFrame(frame);
  }, [pdf]);
  return null;
}

export function DrawingLabel({ prodId, pieceId, status }: { prodId: string; pieceId: string; status: DrawingStatus }) {
  if (status === "vinculado") return <a className="font-semibold text-emerald-800 underline underline-offset-2"
    href={`/api/prods/${prodId}/pieces/${pieceId}/drawing`} target="_blank" rel="noopener">Ver desenho vinculado</a>;
  return <span className="text-amber-900"><strong>Desenho a conferir</strong> · {drawingReasons[status]}</span>;
}

export function DrawingSourceForm({ prodId, summary, aberto }: { prodId: string; summary: DrawingSummary; aberto?: boolean }) {
  const [state, action, pending] = useActionState(async (_previous: { message: string }, data: FormData) => {
    try { return await saveProdDrawingSource(prodId, data); }
    catch { return { message: "A conexão foi interrompida. Confira o PDF atual ao reabrir a ficha." }; }
  }, { message: "" });
  return <section className="space-y-2 rounded-md border border-border bg-white p-4" id="desenhos-pecas">
    <h3 className="font-semibold text-charcoal">Desenhos das peças</h3>
    {summary.unavailable ? <p role="status">Não foi possível consultar os desenhos. Atualize a ficha.</p> : <>
      <p className="text-sm text-muted-foreground">{summary.source
        ? "PDF atual · " + summary.source.file_name
        : "Vincule o PDF Itens da Obra uma vez para usar os desenhos nas peças desta PROD."}</p>
      <details open={aberto || undefined}><summary className="cursor-pointer py-2 text-sm font-semibold">{summary.source ? "Substituir o PDF de desenhos" : "Vincular PDF Itens da Obra"}</summary>
        <form id="vincular-pdf-desenhos" action={action} className="space-y-3 pt-2">
          {summary.source && <p className="text-sm">As peças serão conferidas com a versão selecionada.</p>}
          <input type="hidden" name="previous_hash" value={summary.source?.source_hash ?? ""}/>
          <label className="block space-y-1 text-sm font-semibold">Arquivo Itens da Obra (PDF)
            <input className="block w-full rounded-md border border-border p-2" type="file" name="file" accept="application/pdf" required/>
          </label>
          <button disabled={pending} className="min-h-11 rounded-md bg-charcoal px-4 font-semibold text-white">
            {pending ? "Lendo desenhos…" : "Vincular desenhos deste PDF"}
          </button>
        </form>
      </details>
    </>}
    {state.message && <p role="status" className="rounded-md bg-muted p-2 text-sm">{state.message}</p>}
  </section>;
}
