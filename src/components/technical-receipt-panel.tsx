"use client";
import { useState, useTransition } from "react";
import { searchTechnicalOrders, receiveTechnicalOrder, retryTechnicalConfirmation } from "@/app/technical-receipt-actions";
import { matchOrder, type ConfirmationState, type ReceiptState } from "@/lib/technical-receipt";

type Props = { id:string; linked:boolean; number:string|null; sync:ConfirmationState|null; date:string|null; today:string;
  initialSearch?: Awaited<ReturnType<typeof searchTechnicalOrders>> };
const fmt=(date:string)=>date.split("-").reverse().join("/");
const button="min-h-11 rounded-md border border-border px-4 py-2 text-sm font-semibold disabled:opacity-50";
export function TechnicalReceiptPanel(props:Props) {
  const [busy,run]=useTransition();
  const [state,setState]=useState<ReceiptState|null>(props.initialSearch?.data ?? null);
  const [date,setDate]=useState(props.initialSearch?.data?.date ?? props.date ?? props.today);
  const [notice,setNotice]=useState<{ text: string; warning: boolean } | null>(
    props.initialSearch?.error ? { text: "Não foi possível consultar o Técnico agora. Use Buscar ordem do Técnico para tentar novamente.", warning: true } : null,
  );
  function showResult(result: { message?: string; warning?: boolean; error?: string }) {
    const text = result.error ?? result.message;
    setNotice(text ? { text, warning: Boolean(result.error || result.warning) } : null);
  }
  const sync = props.sync && props.sync !== "confirmed" && state?.pending
    ? (state.remoteConfirmed ? "recorded" : "pending") : props.sync;
  async function search() {
    const r=await searchTechnicalOrders(props.id);
    if(r.data){setState(r.data);setDate(r.data.date??props.today);}
    else {setState(null);showResult({error:r.error??"Falha na consulta."});}
  }
  return <section id="ordem-tecnica" className="space-y-3 rounded-xl border border-border bg-white p-4" aria-label="Ordem técnica">
    <h2 className="text-lg font-semibold">Ordem técnica</h2>
    {props.linked && <p>Ordem vinculada{props.number?` · ${props.number}`:""}</p>}
    {props.date && <p>Recebimento na fábrica · {fmt(props.date)}</p>}
    {sync && <p>{sync === "pending" ? "Confirmação pendente no Técnico" : sync === "unavailable"
      ? "Não foi possível consultar a confirmação no Técnico." : "Confirmada no Técnico"}</p>}
    <button type="button" disabled={busy} className={button} onClick={()=>run(async()=>{setNotice(null);await search();})}>Buscar ordem do Técnico</button>
    {(sync === "pending" || sync === "recorded") && <button type="button" className={button} disabled={busy} onClick={()=>run(async()=>{
      const r=await retryTechnicalConfirmation(props.id, sync === "recorded");setState(null);showResult(r);
    })}>{sync === "recorded" ? "Sincronizar confirmação na Produção" : "Reenviar confirmação"}</button>}
    {busy && <p role="status">Aguarde…</p>}
    {!busy && notice && <p role={notice.warning ? "alert" : "status"} className={notice.warning
      ? "rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950" : "text-sm"}>{notice.text}</p>}
    {state && !state.orders.length && <p>Nenhuma ordem entregue para este contrato e número de PROD.</p>}
    {state?.orders.map(order=>{
      const matches=matchOrder(order,state.parts);
      const different=!!state.orderId && state.orderId!==order.orderId;
      const revisionChanged=!!state.linkedDelivery && (state.linkedDelivery!==order.deliveryId || state.linkedVersion!==order.version);
      const done=state.confirmed || state.pending;
      return <div key={order.deliveryId} className="space-y-3 border-t border-border pt-3">
        <h3 className="font-semibold">{order.orderNumber} · Revisão {order.revision}</h3>
        <p>Contrato {order.contract} · Medidas de {order.basis}</p>
        <div className="overflow-x-auto"><table className="w-full text-left text-sm">
          <caption className="sr-only">Conferência das peças entre o Técnico e a fábrica</caption>
          <thead><tr><th>Peça</th><th>Técnico · qtd. e medidas</th><th>Produção · qtd. e medidas</th></tr></thead>
          <tbody>{Array.from(new Set([...order.parts,...state.parts].map(p=>p.code))).map(code=>{
            const format=(rows:typeof order.parts)=>rows.filter(p=>p.code===code).map(p=>`${p.qty} un. · ${p.w??"?"} × ${p.h??"?"} mm`).join(" / ")||"Ausente";
            return <tr key={code}><th>{code}</th><td>{format(order.parts)}</td><td>{format(state.parts)}</td></tr>;
          })}</tbody></table></div>
        {!matches && <p role="status">Conferência necessária. Verifique códigos, quantidades, medidas e origem na lista técnica.</p>}
        {different && <p>Esta PROD já possui outra referência.</p>}
        {revisionChanged && <p role="status">A revisão ou a entrega mudou depois do vínculo. Confira com o Técnico.</p>}
        {matches && !different && !revisionChanged && !done && <>
          {!state.date && <label className="block text-sm">Data efetiva de recebimento <input className="min-h-11 rounded border p-2" type="date" required max={props.today} value={date} onChange={e=>setDate(e.target.value)}/></label>}
          <button type="button" className={button} disabled={busy||!date} onClick={()=>run(async()=>{
            const r=await receiveTechnicalOrder(props.id,order.deliveryId,order.version,date);
            showResult(r);if(!r.error)setState(null);
          })}>{state.date?`Vincular e manter recebimento de ${fmt(state.date)}`:"Receber e vincular"}</button>
        </>}
      </div>;
    })}
  </section>;
}
