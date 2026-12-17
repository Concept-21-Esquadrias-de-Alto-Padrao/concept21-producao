"use client";

import { useActionState } from "react";
import { saveProdDrawingSource } from "@/app/prod-drawing-actions";

export function TestDrawingSource({ prodId, pdf }: { prodId: string; pdf: string }) {
  const [message, submit, pending] = useActionState(async () => {
    try {
      const response = await fetch(pdf);
      if (!response.ok) return "Não foi possível abrir o PDF de teste.";
      const form = new FormData();
      form.set("file", new File([await response.blob()], "itens-da-obra-exemplo.pdf", { type: "application/pdf" }));
      return (await saveProdDrawingSource(prodId, form)).message;
    } catch {
      return "A conexão foi interrompida. Confira a ficha da PROD antes de repetir.";
    }
  }, "");
  return <form action={submit} className="space-y-2">
    <button disabled={pending} className="min-h-11 rounded-md bg-charcoal px-4 text-sm font-semibold text-white">
      {pending ? "Vinculando…" : "Vincular o PDF à PROD de teste"}
    </button>
    {message && <p role="status">{message}</p>}
  </form>;
}
