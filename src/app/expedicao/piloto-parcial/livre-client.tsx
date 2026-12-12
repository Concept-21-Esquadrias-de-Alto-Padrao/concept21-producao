"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { applyLivre } from "./livre-actions";
import {
  materialCatalog, toolCatalog, remainingQty, shippedQty, outstandingTool,
  type LivreCommand, type LivreScenario, type LivreState, type Material, type Scope,
  type ToolSelection, type Trip,
} from "./livre-model";
import "./livre.css";

const scopeLabels: Record<Scope, string> = {
  piece: "J01_HML · Janela de correr",
  room: "Sala de homologação",
  work: "Obra HML Expedição",
};
const statusLabels = { reserved: "Reservada", departed: "Saída confirmada", cancelled: "Cancelada" };
const scopes: Scope[] = ["piece", "room", "work"];
const normalize = (text: string) => text.trim().replace(/\s+/g, " ").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
function tripLabel(scenario: LivreScenario, number: number) {
  return `${scenario === "tablet-avulsos" ? "HML-A" : "HML-E-A"}-${String(number).padStart(3, "0")}`;
}
function formatDate(value: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo",
  }).format(new Date(value));
}
function Drawing() {
  return <Image src="/expedicao-piloto/janela.png" width={100} height={96} unoptimized
    className="lv-drawing" alt="Desenho da janela de correr de referência" />;
}

type ExtraInput = { choice: string; name?: string; qty: number; scope: Scope };
function AddItemForm({ equipment = false, busy, add }: {
  equipment?: boolean; busy: boolean; add: (value: ExtraInput) => Promise<boolean>;
}) {
  const [choice, setChoice] = useState("other");
  const [name, setName] = useState("");
  const [qty, setQty] = useState("1");
  const [scope, setScope] = useState<Scope>("piece");
  const [error, setError] = useState("");
  const nameInput = useRef<HTMLInputElement>(null);
  const previousChoice = useRef(choice);
  const custom = choice === "other";
  useEffect(() => {
    if (custom && previousChoice.current !== choice) nameInput.current?.focus();
    previousChoice.current = choice;
  }, [choice, custom]);
  const noun = equipment ? "equipamento" : "item";
  async function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (custom && (!trimmed || ["outro", "outro item", "outro equipamento"].includes(normalize(trimmed)))) {
      setError(`Escreva o nome do ${noun}.`); nameInput.current?.focus(); return;
    }
    const accepted = await add({ choice, ...(custom ? { name: trimmed } : {}), qty: Number(qty), scope });
    if (accepted) { setName(""); setQty("1"); setError(""); }
  }
  return <form className="lv-add-form" onSubmit={submit}>
    <h3>{equipment ? "Vincular equipamento à viagem" : "Adicionar item à entrega"}</h3>
    <fieldset disabled={busy}>
      <label>{equipment ? "Equipamento de descarga" : "Item de entrega"}
        <select value={choice} onChange={e => { setChoice(e.target.value); setError(""); }}>
          <option value="other">{equipment ? "Outro equipamento" : "Outro item"}</option>
          {(equipment ? toolCatalog : materialCatalog).map(label => <option key={label} value={label}>{label}</option>)}
        </select>
      </label>
      {custom && <label className="lv-custom">{equipment ? "Nome do equipamento" : "Nome do item"} (obrigatório)
        <input ref={nameInput} required maxLength={60} value={name}
          placeholder={equipment ? "Ex. Cavalete dobrável" : "Ex. Guia lateral da persiana"}
          onChange={e => { setName(e.target.value); setError(""); }} />
      </label>}
      {!equipment && <label>Destino<select value={scope} onChange={e => setScope(e.target.value as Scope)}>
        {scopes.map(key => <option key={key} value={key}>{scopeLabels[key]}</option>)}
      </select></label>}
      <label>{equipment ? "Quantidade para levar" : "Quantidade prevista"}
        <input type="number" min={1} max={999} step={1} required value={qty} onChange={e => setQty(e.target.value)} />
      </label>
      {error && <p role="alert" className="lv-error">{error}</p>}
      <button className="lv-secondary">{equipment ? "Vincular à viagem" : "Incluir na previsão"}</button>
    </fieldset>
  </form>;
}

function ChangePlan({ item, sent, busy, save }: {
  item: Material; sent: number; busy: boolean; save: (qty: number | null) => Promise<boolean>;
}) {
  const [value, setValue] = useState(item.planned === null ? "" : String(item.planned));
  const [editing, setEditing] = useState(false);
  if (!editing) return <button type="button" className="lv-link" disabled={busy}
    aria-label={`Ajustar previsão de ${item.name}`} onClick={() => {
      setValue(item.planned === null ? "" : String(item.planned)); setEditing(true);
    }}>Ajustar previsão</button>;
  return <form className="lv-edit" onSubmit={async e => {
    e.preventDefault();
    if (await save(value === "" ? null : Number(value))) setEditing(false);
  }}>
    <label>Previsão de {item.name}<input type="number" value={value} min={sent} max={999} step={1}
      required={sent > 0} placeholder="A conferir" onChange={e => setValue(e.target.value)} /></label>
    {sent === 0 && <small>Em branco para conferir depois. Zero para dispensar.</small>}
    <div className="lv-actions"><button className="lv-secondary" disabled={busy}>Salvar previsão</button>
      <button type="button" className="lv-link" disabled={busy} onClick={() => setEditing(false)}>Fechar ajuste</button></div>
  </form>;
}

function Receipt({ trip, scenario, close }: { trip: Trip; scenario: LivreScenario; close: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current; dialog?.showModal(); return () => dialog?.close();
  }, []);
  return <dialog className="lv-dialog" aria-labelledby="lv-rt" ref={dialogRef} onCancel={close}>
    <article className="lv-paper">
      <header><p className="lv-overline">CONCEPT21 · HOMOLOGAÇÃO</p><h2 id="lv-rt">Romaneio de entrega</h2>
        <p>{tripLabel(scenario, trip.number)} · {statusLabels[trip.status]}</p></header>
      <div className="lv-ident">{trip.items.some(i => i.scope === "piece") && <Drawing />}
        <div><strong>Obra HML Expedição · PROD TESTE</strong><p>Sala de homologação</p>
          {trip.items.some(i => i.scope === "piece") && <p>J01_HML · Janela de correr de 2 folhas</p>}</div></div>
      <h3>Conferir nesta viagem</h3>
      {trip.items.length > 0 ? <><p>Volumes de entrega: {trip.volumes || "A conferir"}</p>
        <ul className="lv-lines">{trip.items.map(item => <li key={item.id}>
          <div><strong>{item.qty} × {item.name}</strong><small>{scopeLabels[item.scope]}</small></div>
          <span>☐ Conferido</span></li>)}</ul>
        {trip.observations && <p className="lv-observation">{trip.observations}</p>}
        <div className="lv-sign"><span>Ressalvas da carga</span><span>Data e nome de quem recebeu</span>
          <span>Assinatura de recebimento dos materiais desta viagem</span></div></> :
        <p>Esta viagem contém somente equipamentos internos de descarga.</p>}
      <h3>Fica pendente após esta viagem</h3>
      {trip.pending.length ? <ul className="lv-pending">{trip.pending.map(item => <li key={item.id}>
        {item.qty === null ? `${item.name} · quantidade a conferir` : `${item.qty} × ${item.name}`} · {scopeLabels[item.scope]}
      </li>)}</ul> : <p>Saldo de materiais zerado.</p>}
    </article>
    <div className="lv-actions lv-dialog-actions"><button className="lv-secondary" onClick={close}>Fechar</button>
      <button className="lv-primary" onClick={() => window.print()}>Imprimir / salvar PDF</button></div>
  </dialog>;
}

function ReturnLine({ name, qty, left, busy, confirm }: {
  name: string; qty: number; left: number; busy: boolean; confirm: (qty: number) => Promise<boolean>;
}) {
  const [amount, setAmount] = useState("1");
  return <li><div><strong>{name}</strong><small>{qty} saiu · {qty - left} devolvido(s) · {left} a retornar</small></div>
    {left > 0 && <form className="lv-return-form" onSubmit={async e => {
      e.preventDefault(); if (await confirm(Number(amount))) setAmount("1");
    }}><label>Quantidade devolvida de {name}<input type="number" min={1} max={left} step={1} value={amount} required
      onChange={e => setAmount(e.target.value)} /></label><button className="lv-secondary" disabled={busy}>Confirmar retorno</button></form>}
  </li>;
}

export default function LivreClient({ initial, scenario }: {initial: LivreState; scenario: LivreScenario}) {
  const [state, setState] = useState(initial);
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [tools, setTools] = useState<ToolSelection[]>([]);
  const [volumes, setVolumes] = useState("");
  const [observations, setObservations] = useState("");
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<number | null>(null);
  const locked = useRef(false);
  const reserved = state.emitted.find(t => t.status === "reserved");
  const departed = state.emitted.filter(t => t.status === "departed");
  const history = [...state.emitted].reverse();
  const receipt = shown === null ? undefined : state.emitted.find(t => t.number === shown);
  const toolTrips = history.filter(t => t.status === "departed" && t.tools.length > 0);
  const materialBalance = state.materials.filter(m => remainingQty(state, m) !== 0);
  const pendingTools = departed.reduce((sum,t) => sum + t.tools.reduce((n,tool) => n + outstandingTool(t,tool.name),0),0);

  function clearLoad() { setSelected({}); setTools([]); setVolumes(""); setObservations(""); }
  async function run(command: LivreCommand, success: string) {
    if (locked.current) return false;
    locked.current = true; setBusy(true); setError(""); setFeedback("");
    try {
      const result = await applyLivre(scenario, state.version, command);
      setState(result.state);
      if (result.error) {
        if (result.state.version !== state.version) clearLoad();
        setError(result.error); return false;
      }
      setFeedback(success); return true;
    } catch {
      setError("Não foi possível conferir a operação. Recarregue a ficha antes de tentar novamente."); return false;
    } finally { locked.current = false; setBusy(false); }
  }
  function toolName(tool: ToolSelection) { return tool.choice === "other" ? (tool.name ?? "") : tool.choice; }
  async function addTool(value: ExtraInput) {
    const candidate: ToolSelection = {choice: value.choice, ...(value.name ? {name: value.name} : {}), qty: value.qty};
    if (tools.some(t => normalize(toolName(t)) === normalize(toolName(candidate)))) {
      setError("Este equipamento já está na viagem. Remova a linha para ajustar a quantidade."); return false;
    }
    setTools(current => [...current, candidate]); setError(""); setFeedback(`${toolName(candidate)} vinculado à carga em preparo.`); return true;
  }
  async function reserve() {
    const items = state.materials.map(item => ({id: item.id, qty: Number(selected[item.id] || 0)})).filter(row => row.qty > 0);
    const success = await run({kind:"reserve", items, tools, volumes:Number(volumes || 0), observations},
      "Romaneio preparado. Confira os materiais e confirme a saída física.");
    if (success) clearLoad();
  }
  function displayBalance(item: Material) {
    const balance = remainingQty(state, item);
    return balance === null ? "A conferir" : String(balance);
  }
  const selectedCount = state.materials.reduce((n,m) => n + (Number(selected[m.id]) || 0),0);

  return <main className="lv-pilot">
    <header className="lv-head"><div><p className="lv-overline">PRODUÇÃO / EXPEDIÇÃO</p>
      <h1>Romaneio por peça</h1><p>Obra HML Expedição · PROD TESTE</p></div>
      <span className="lv-badge">{scenario === "tablet-avulsos" ? "Homologação · Tablet" : "Homologação · Ensaio"}</span></header>
    <div aria-live="polite">{feedback && <p className="lv-notice">{feedback}</p>}</div>
    {error && <p role="alert" className="lv-error">{error}</p>}
    <section className="lv-card"><div className="lv-ident"><Drawing /><div><p className="lv-overline">SALA DE HOMOLOGAÇÃO</p>
      <h2>J01_HML</h2><p>Janela de correr de 2 folhas</p></div></div>
      <div className="lv-balances"><div><h3>Materiais a expedir</h3>{materialBalance.length
        ? <ul>{materialBalance.map(m=><li key={m.id}>{m.name} · {displayBalance(m)}{m.scope !== "piece" && ` · ${scopeLabels[m.scope]}`}</li>)}</ul>
        : <p>Entrega de materiais concluída.</p>}</div>
        <div><h3>Equipamentos a retornar</h3><p>{pendingTools ? `${pendingTools} unidade(s) em aberto` : "Nenhum equipamento pendente."}</p></div></div>
    </section>
    {!reserved && <section className="lv-card"><h2>Preparar próxima carga</h2>
      <div className="lv-form-grid">
        <AddItemForm busy={busy} add={v => run({kind:"addMaterial", ...v}, "Item incluído. Marque a quantidade que vai nesta carga.")} />
        <AddItemForm equipment busy={busy} add={addTool} />
      </div>
      <h3>Materiais da obra</h3>
      <div className="lv-actions">
        {state.materials.some(m => m.id === "frame" && (remainingQty(state,m) ?? 0)>0) &&
          <button type="button" className="lv-secondary" disabled={busy} onClick={() => setSelected({frame:"1"})}>Somente o marco</button>}
      </div>
      {scopes.filter(scope => state.materials.some(m => m.scope===scope)).map(scope => <div key={scope} className="lv-materials">
        <h4>{scopeLabels[scope]}</h4>
        {state.materials.filter(m => m.scope===scope).map(item => {
          const balance = remainingQty(state,item);
          const sent = shippedQty(state,item.id);
          return <div key={item.id} className="lv-material"><div><strong>{item.name}</strong>
            <small>Previsto {item.planned ?? "a conferir"} · Já saiu {sent} · A expedir {displayBalance(item)}</small>
            <ChangePlan item={item} sent={sent} busy={busy} save={async qty => {
              const ok=await run({kind:"plan",id:item.id,qty}, "Previsão atualizada.");
              if(ok) setSelected(current=>({...current,[item.id]:String(Math.min(Number(current[item.id])||0, Math.max(0,(qty??0)-sent)))}));
              return ok;
            }} /></div>
            <label>Nesta carga<input aria-label={`Nesta carga: ${item.name}`} type="number" min={0} max={balance ?? 0} step={1}
              value={selected[item.id] ?? ""} placeholder="0" disabled={busy || !balance}
              form="lv-reserve" onChange={e=>setSelected(current=>({...current,[item.id]:e.target.value}))} /></label>
          </div>;})}</div>)}
      <h3>Equipamentos para a descarga</h3>
      {tools.length ? <ul className="lv-lines">{tools.map(t=><li key={toolName(t)}><strong>{t.qty} × {toolName(t)}</strong>
        <button type="button" className="lv-link" aria-label={`Remover ${toolName(t)}`} disabled={busy}
          onClick={()=>setTools(current=>current.filter(row=>row!==t))}>Remover</button></li>)}</ul> : <p>Nenhum equipamento vinculado a esta carga.</p>}
      <form id="lv-reserve" onSubmit={e=>{e.preventDefault(); void reserve()}}>
        <div className="lv-form-grid"><label>Volumes de entrega<input type="number" min={0} max={999} step={1} value={volumes}
          placeholder="A conferir" onChange={e=>setVolumes(e.target.value)} /></label>
          <label>Observação da entrega (opcional)<input maxLength={300} value={observations} onChange={e=>setObservations(e.target.value)} /></label></div>
        <button className="lv-primary" disabled={busy || (!selectedCount && !tools.length)}>Preparar romaneio</button>
      </form>
    </section>}
    {reserved && <section className="lv-card"><p className="lv-overline">CARGA RESERVADA</p><h2>{tripLabel(scenario,reserved.number)}</h2>
      <h3>Materiais nesta viagem</h3><ul>{reserved.items.map(i=><li key={i.id}>{i.qty} × {i.name} · {scopeLabels[i.scope]}</li>)}</ul>
      {!reserved.items.length && <p>Nenhum material para recebimento.</p>}
      <h3>Equipamentos internos nesta viagem</h3><ul>{reserved.tools.map(t=><li key={t.name}>{t.qty} × {t.name}</li>)}</ul>
      {!reserved.tools.length && <p>Nenhum equipamento vinculado.</p>}
      <div className="lv-actions">
        <button className="lv-secondary" onClick={()=>setShown(reserved.number)}>Ver romaneio</button>
        <button className="lv-primary" disabled={busy} onClick={()=>run({kind:"depart",number:reserved.number},
          "Saída física confirmada. Saldos de entrega e retorno atualizados.")}>Confirmar saída física</button>
        <button className="lv-link" disabled={busy} onClick={()=>run({kind:"cancel",number:reserved.number}, "Reserva cancelada.")}>Cancelar reserva</button>
      </div>
    </section>}
    {toolTrips.length>0 && <section className="lv-card"><h2>Retornos à Produção</h2>
      {toolTrips.map(t=><div key={t.number} className="lv-return"><h3>{tripLabel(scenario,t.number)} · Obra HML Expedição</h3>
        {t.departedAt && <small>Saída confirmada por {t.departedBy} · {formatDate(t.departedAt)}</small>}
        <ul className="lv-lines">{t.tools.map(tool=><ReturnLine key={tool.name} name={tool.name} qty={tool.qty}
          left={outstandingTool(t,tool.name)} busy={busy} confirm={qty=>run({kind:"return",number:t.number,name:tool.name,qty},
            `Retorno confirmado: ${qty} × ${tool.name}.`)} />)}</ul>
        {t.returns.length>0 && <details><summary>Histórico de devoluções</summary><ul>{t.returns.map((r,index)=><li key={index}>
          {formatDate(r.at)} · {r.qty} × {r.name} · {r.actor}</li>)}</ul></details>}
      </div>)}
    </section>}
    {history.length>0 && <section className="lv-card"><h2>Histórico de viagens</h2><ul className="lv-lines">{history.map(t=>
      <li key={t.number}><div><strong>{tripLabel(scenario,t.number)} · {statusLabels[t.status]}</strong>
        <small>{t.items.map(i=>`${i.qty} × ${i.name}`).join(" · ") || "Somente equipamentos"}</small></div>
        {t.status!=="cancelled" && <button className="lv-secondary" aria-label={`Abrir romaneio ${tripLabel(scenario,t.number)}`}
          onClick={()=>setShown(t.number)}>Ver romaneio</button>}</li>)}</ul></section>}
    {receipt && <Receipt scenario={scenario} trip={receipt} close={()=>setShown(null)} />}
  </main>;
}
