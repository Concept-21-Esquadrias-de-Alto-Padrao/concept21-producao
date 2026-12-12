"use client";

import Image from "next/image";
import { Package } from "lucide-react";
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
  const tripNumber = tripLabel(scenario, trip.number);
  useEffect(() => {
    const dialog = dialogRef.current;
    const originalTitle = document.title;
    document.title = `Romaneio ${tripNumber} - Concept21`;
    dialog?.showModal();
    return () => { dialog?.close(); document.title = originalTitle; };
  }, [tripNumber]);
  const hasMaterials = trip.items.length > 0;
  const pieceOnLoad = trip.items.some(item => item.scope === "piece");
  const onlyPiece = pieceOnLoad && trip.items.every(item => item.scope === "piece");
  const pendingScope = trip.pending[0]?.scope;
  const commonPendingScope = trip.pending.every(item => item.scope === pendingScope) ? pendingScope : undefined;
  const departed = trip.status === "departed";
  const datedEvent = departed ? trip.departedAt : trip.status === "cancelled" ? trip.cancelledAt : trip.createdAt;
  const longList = trip.items.length + trip.pending.length > 7;
  return <dialog className="lv-dialog" aria-labelledby="lv-rt" ref={dialogRef} onCancel={close}>
    <style>{`@page lv-paper { @bottom-left { content: "${tripNumber}   /   HOMOLOGAÇÃO   ·   Documento de teste"; } }`}</style>
    <article className="lv-paper">
      <header className="rm-header">
        <div className="rm-letterhead">
          <Image className="rm-brand" src="/expedicao-piloto/concept21.svg" width={189} height={30}
            loading="eager" unoptimized alt="Concept21 Aluminium" />
          <span className="rm-copy">Expedição <b>/</b> {hasMaterials ? "Via da obra" : "Via interna"}</span>
        </div>
        <div className="rm-mast">
          <div><h2 id="lv-rt">{hasMaterials ? "Romaneio de entrega" : "Transporte interno"}</h2>
            <p className="rm-date">{departed && hasMaterials && trip.pending.length > 0 && <><b>Entrega parcial</b><span aria-hidden="true"> · </span></>}
              {statusLabels[trip.status]}{datedEvent && <><span aria-hidden="true"> · </span>{formatDate(datedEvent)}</>}</p></div>
          <div className="rm-folio"><span className="rm-label">Romaneio nº</span><strong>{tripNumber}</strong></div>
        </div>
      </header>
      <div className="rm-job">
        <div><span className="rm-label">Obra de destino</span><strong>{scopeLabels.work}</strong></div>
        <div><span className="rm-label">Ordem de produção</span><strong>PROD TESTE</strong></div>
        {(pieceOnLoad || trip.items.some(item => item.scope === "room")) &&
          <div><span className="rm-label">Ambiente</span><strong>{scopeLabels.room}</strong></div>}
        {hasMaterials && <div className="rm-vol"><Package className="rm-volume-icon" size={28} strokeWidth={1.3} aria-hidden="true" /><strong>{trip.volumes || "—"}</strong>
          <span>{trip.volumes ? (trip.volumes === 1 ? "volume" : "volumes") : "volumes a conferir"}</span></div>}
      </div>
      <div className={["rm-body", pieceOnLoad ? "rm-with-drawing" : "", longList ? "rm-long" : ""].join(" ")}>
        {pieceOnLoad && <figure className="rm-piece">
          <div className="rm-plate"><Image src="/expedicao-piloto/janela.png" width={328} height={332}
            loading="eager" unoptimized alt="Desenho de referência da janela de correr de duas folhas" /></div>
          <figcaption><span className="rm-label">Desenho do conjunto</span><strong>J01_HML</strong><span>Janela de correr de 2 folhas</span></figcaption>
        </figure>}
        <div className={hasMaterials && !pieceOnLoad && !longList ? "rm-cargo rm-avulsos" : "rm-cargo"}>
          {hasMaterials ? <section className="rm-shipped">
            <h3>{departed ? "Materiais nesta carga" : "Materiais previstos na carga"}</h3>
            <table aria-label="Materiais para conferência"><thead><tr><th scope="col">Qtd.</th>
              <th scope="col">Descrição</th><th scope="col">Conferido</th></tr></thead>
              <tbody>{trip.items.map(item => <tr key={item.id}>
                <td className="rm-qty">{item.qty}</td><td><strong>{item.name}</strong>
                  {!onlyPiece && <span className="rm-dest">{scopeLabels[item.scope]}</span>}</td>
                <td><i className="rm-check" aria-label="Espaço para marcar a conferência" /></td>
              </tr>)}</tbody>
            </table>
          </section> : <p className="rm-internal">Viagem exclusiva para transporte de equipamentos internos de descarga.</p>}
          {trip.pending.length > 0 ? <section className="rm-balance" aria-label="Materiais pendentes">
            <table><thead><tr><th colSpan={2} scope="colgroup">
              <h3>{departed ? "Fica para a próxima carga" : "Saldo previsto após a saída"}</h3>
              {commonPendingScope && !(onlyPiece && commonPendingScope === "piece") &&
                <span className="rm-dest">{scopeLabels[commonPendingScope]}</span>}
            </th></tr></thead>
              <tbody>{trip.pending.map(item => <tr key={item.id}>
                <td>{item.name}{!commonPendingScope && <span className="rm-dest">{scopeLabels[item.scope]}</span>}</td>
                <td className="rm-remain">{item.qty === null ? "Quantidade a conferir" : `${item.qty} ${item.qty === 1 ? "unidade" : "unidades"}`}</td>
              </tr>)}</tbody>
            </table>
          </section> : <p className="rm-settled">Saldo de materiais previsto para outra carga: zero.</p>}
        </div>
      </div>
      {trip.observations && <section className="rm-notes"><h3>Observações da expedição</h3><p>{trip.observations}</p></section>}
      {hasMaterials && trip.status !== "cancelled" && <section className="rm-receive">
        <h3>Recebimento na obra</h3>
        <div className="rm-remarks"><span>Ressalvas da conferência</span><i /></div>
        <div className="rm-fields"><span>Nome de quem recebeu</span><span>Data do recebimento</span><span>Assinatura</span></div>
      </section>}
      <footer className="rm-footer"><span>CONCEPT21 <b> / </b> HOMOLOGAÇÃO</span><span>Documento de teste</span></footer>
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
