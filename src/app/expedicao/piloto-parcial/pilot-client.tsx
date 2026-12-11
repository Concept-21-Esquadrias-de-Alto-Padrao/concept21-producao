"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { applyPilot } from "./actions";
import { emptyItems, isComplementScenario, pilotCompositionFor, pilotScopes, remainingAfterTrip, remainingItems, scopeStatus, tripItems } from "./pilot-model";
import type { PilotCommand, PilotItems, PilotScenario, PilotState } from "./pilot-model";
import "./pilot.css";

type Trip = PilotState["emitted"][number];
type PartKey = keyof PilotItems;
const parts = {
  frame: { label: "Marco", one: "marco", many: "marcos" },
  leaves: { label: "Folhas de correr", one: "folha de correr", many: "folhas de correr" },
  fixed: { label: "Quadro fixo inferior", one: "quadro fixo inferior", many: "quadros fixos inferiores" },
  motor: { label: "Motor em caixa", one: "motor em caixa", many: "motores em caixa" },
  trim: { label: "Arremate em barra", one: "barra de arremate", many: "barras de arremate" },
} satisfies Record<PartKey, { label: string; one: string; many: string }>;
const piece = "J01_HML";
const room = "Sala de homologação";
const allKeys = [...pilotScopes.piece, ...pilotScopes.environment];

function describe(items: PilotItems, keys: readonly PartKey[] = allKeys) {
  return keys.filter(key => items[key] > 0).map(key =>
    `${items[key]} ${items[key] === 1 ? parts[key].one : parts[key].many}`).join(" + ");
}

function tripLabel(number: number, scenario: PilotScenario) {
  const prefix = scenario === "tablet-complementos" ? "HML-C" : scenario === "ensaio-complementos" ? "HML-E-C" : "HML";
  return `${prefix}-${String(number).padStart(3, "0")}`;
}

function destination(key: PartKey, tripNumber: number, scenario: PilotScenario) {
  if (!isComplementScenario(scenario)) return piece;
  if (key === "motor") return `Caixa ${tripLabel(tripNumber, scenario)}/CX01 · ${piece} · ${room}`;
  if (key === "trim") return `Uso compartilhado · ${room}`;
  return `${piece} · ${room}`;
}

const statusLabels = { reserved: "Reservada", departed: "Saída confirmada", cancelled: "Cancelada" };
const scopeLabels = { open: "A expedir", partial: "Expedição parcial", complete: "Expedição concluída" };

function ScopeBadge({ status }: { status: keyof typeof scopeLabels }) {
  return <span className={`ep-tag ep-scope-${status}`}>{scopeLabels[status]}</span>;
}

function WindowDrawing() {
  return <Image className="ep-drawing" src="/expedicao-piloto/janela.png"
    width={118} height={110} unoptimized alt="Desenho de referência da janela completa, com duas folhas e quadro fixo inferior" />;
}

function Balance({ title, items }: { title: string; items: PilotItems }) {
  const perPiece = describe(items, pilotScopes.piece);
  const perRoom = describe(items, pilotScopes.environment);
  return <section className="ep-remainder">
    <h3>{title}</h3>
    {perPiece && <p><strong>{piece}</strong><span>{perPiece}</span></p>}
    {perRoom && <p><strong>{room} · compartilhado</strong><span>{perRoom}</span></p>}
    {!perPiece && !perRoom && <p>Todos os itens previstos estão contemplados.</p>}
  </section>;
}

function Romaneio({ trip, state, scenario, close }: { trip: Trip; state: PilotState; scenario: PilotScenario; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const previous = state.emitted.filter(other => other.number < trip.number && other.status === "departed");
  const items = tripItems(trip);
  const hasPiece = pilotScopes.piece.some(key => items[key] > 0);

  return <dialog className="ep-sheet" ref={ref} onCancel={close} aria-labelledby="ep-document-title">
    <div className="ep-paper">
      <header className="ep-sheet-head">
        <div><p className="ep-kicker">Concept21 · Homologação</p><h2 id="ep-document-title">Romaneio de entrega</h2></div>
        <div><strong>{tripLabel(trip.number, scenario)}</strong><p>{statusLabels[trip.status]}</p></div>
      </header>
      <div className="ep-summary">{hasPiece && <WindowDrawing />}<div><p className="ep-kicker">Obra HML Expedição · PROD TESTE</p>
        <h3>{hasPiece ? piece : room}</h3><p>{hasPiece ? (isComplementScenario(scenario) ? `Janela de correr · ${room}` : "Janela de correr · Desenho do conjunto") : "Materiais de uso compartilhado"}</p></div></div>
      <section className="ep-receipt" aria-label="Materiais para conferência e assinatura">
        <h3>Conferir nesta viagem</h3>
        {allKeys.filter(key => items[key] > 0).map(key => <div className="ep-sheet-row" key={key}>
          <div><strong>{describe(items, [key])}</strong><p className="ep-meta">{destination(key, trip.number, scenario)}</p></div>
          <span className="ep-checkbox">☐ Conferido</span></div>)}
        <div className="ep-sign"><p>Ressalvas sobre esta carga</p><p>Data e nome de quem recebeu</p>
          <p className="ep-signature">Assinatura de recebimento dos itens desta viagem</p></div>
      </section>
      <Balance title="Fica pendente após esta viagem" items={remainingAfterTrip(state, trip)} />
      {previous.length > 0 && <div className="ep-prior"><h3>Já saiu em viagens anteriores</h3>{previous.map(other =>
        <p key={other.number}><strong>{tripLabel(other.number, scenario)}</strong> · {describe(tripItems(other))}</p>)}</div>}
      <p className="ep-hint">Simulação de expedição em homologação.</p>
    </div>
    <div className="ep-actions"><button type="button" className="ep-secondary" onClick={close}>Fechar</button>
      <button type="button" className="ep-primary" onClick={() => window.print()}>Imprimir / salvar PDF</button></div>
  </dialog>;
}

export default function PilotClient({ initial, scenario }: { initial: PilotState; scenario: PilotScenario }) {
  const [state, setState] = useState(initial);
  const [opened, setOpened] = useState(false);
  const [selection, setSelection] = useState<PilotItems>(emptyItems);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [shownTrip, setShownTrip] = useState<Trip | null>(null);
  const locked = useRef(false);
  const complementary = isComplementScenario(scenario);
  const composition = pilotCompositionFor(scenario);
  const balance = remainingItems(state, scenario);
  const reserved = state.emitted.find(trip => trip.status === "reserved");
  const shipment = reserved ? tripItems(reserved) : selection;
  const selectedText = describe(shipment);
  const afterShipment = { ...balance };
  for (const key of allKeys) afterShipment[key] -= shipment[key];
  const workStatus = scopeStatus(state, "work", scenario);
  const pieceBalance = describe(balance, pilotScopes.piece);
  const roomBalance = describe(balance, pilotScopes.environment);
  const nextTripNumber = reserved?.number ?? state.emitted.length + 1;

  async function submit(command: PilotCommand) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const result = await applyPilot(scenario, state.version, command);
      setState(result.state);
      setSelection(emptyItems());
      if (result.error) {
        setError(result.error);
        return;
      }
      if (command.kind === "depart") {
        setOpened(false);
        setFeedback(`Saída física confirmada · ${tripLabel(command.number, scenario)}.`);
      } else if (command.kind === "cancel") {
        setFeedback("Reserva cancelada. Os itens voltaram a ficar disponíveis.");
      } else {
        setFeedback("Romaneio preparado. Confirme a saída física quando a carga sair.");
      }
    } catch {
      setError("A conexão foi interrompida. Atualize a página para conferir a última operação.");
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  function adjust(key: PartKey, delta: number) {
    setSelection(current => ({ ...current, [key]: Math.max(0, Math.min(balance[key], current[key] + delta)) }));
  }

  function partRow(key: PartKey) {
    const { label } = parts[key];
    return <tr key={key}><th scope="row">{label}
      {key === "motor" && <small>{shipment.motor ? destination(key, nextTripNumber, scenario) : `Caixa separada da ${piece}`}</small>}
      {key === "trim" && <small>Uso compartilhado do ambiente</small>}</th>
      <td data-label="Já saiu">{composition[key] - balance[key]}</td>
      <td data-label="Nesta carga">{reserved ? shipment[key] : balance[key] === 0 ? "—" :
        <div className="ep-stepper">
          <button type="button" aria-label={`Diminuir: ${label}`} disabled={busy || selection[key] === 0}
            onClick={() => adjust(key, -1)}>−</button>
          <output aria-label={`Nesta carga: ${label}`}>{selection[key]}</output>
          <button type="button" aria-label={`Aumentar: ${label}`} disabled={busy || selection[key] >= balance[key]}
            onClick={() => adjust(key, 1)}>+</button>
        </div>}</td>
      <td data-label="Fica pendente">{afterShipment[key]}</td></tr>;
  }

  return <main className="ep-pilot">
    <div className="ep-topline"><p className="ep-kicker">Produção / Expedição</p>
      <span className="ep-tag">{scenario.startsWith("tablet") ? "Homologação · Tablet" : "Homologação · Ensaio"}</span></div>
    <div className="ep-heading"><h1>Expedição por componente</h1><p>Obra HML Expedição · PROD TESTE</p></div>
    <div aria-live="polite">{feedback && <p className="ep-notice">{feedback}</p>}</div>
    {error && <p className="ep-error" role="alert">{error}</p>}
    <section className="ep-card" aria-label="Fila de expedição">
      <div className="ep-section-head"><h2>Fila da obra</h2><ScopeBadge status={workStatus} /></div>
      <div className={complementary ? "ep-overview" : undefined}>
        <div className="ep-summary"><WindowDrawing /><div><p className="ep-kicker">{complementary ? `Peça · ${room}` : "Peça"}</p>
          <h3 className="ep-name">{piece}</h3><p className="ep-meta">Janela de correr com quadro fixo inferior</p>
          <ScopeBadge status={scopeStatus(state, "piece", scenario)} /></div>
          <p className="ep-scope-balance"><strong>A expedir</strong> {pieceBalance || "Saldo zerado"}</p></div>
        {complementary && <div className="ep-summary ep-room"><div><p className="ep-kicker">Complemento de ambiente</p>
          <h3 className="ep-name">{room}</h3><p className="ep-meta">Arremates de uso compartilhado</p>
          <ScopeBadge status={scopeStatus(state, "environment", scenario)} /></div>
          <p className="ep-scope-balance"><strong>A expedir</strong> {roomBalance || "Saldo zerado"}</p></div>}
      </div>
      {reserved && !opened && <p className="ep-hint">Carga reservada · {tripLabel(reserved.number, scenario)} · {describe(tripItems(reserved))}</p>}
      {!opened ? <div className="ep-actions"><button className="ep-primary" type="button" onClick={() => setOpened(true)}>
        {reserved ? "Reabrir carga reservada" : workStatus === "complete" ? "Conferir saldos finais" : "Montar próxima carga"}</button></div> :
        <div className="ep-actions"><button type="button" className="ep-secondary" disabled={busy}
          onClick={() => { setOpened(false); setSelection(emptyItems()); }}>Voltar à fila</button></div>}
    </section>
    {opened && <section className="ep-card" aria-label="Preparação da carga">
      <div className="ep-section-head"><h2>{reserved ? `Carga reservada · ${tripLabel(reserved.number, scenario)}` : workStatus === "complete" ? "Conferência final" : `Montar carga · ${tripLabel(nextTripNumber, scenario)}`}</h2></div>
      {!reserved && workStatus !== "complete" && <div className="ep-buttons">
        {balance.frame > 0 && <button className="ep-secondary" type="button" disabled={busy}
          onClick={() => setSelection({ ...emptyItems(), frame: 1 })}>Somente o marco</button>}
        {balance.motor > 0 && <button className="ep-secondary" type="button" disabled={busy}
          onClick={() => setSelection({ ...emptyItems(), motor: 1 })}>Somente o motor em caixa</button>}
        <button className="ep-secondary" type="button" disabled={busy}
          onClick={() => setSelection({ ...balance })}>Selecionar todo o saldo da obra</button></div>}
      <table className="ep-parts">
        <thead><tr><th scope="col">Item de entrega</th><th scope="col">Já saiu</th><th scope="col">Nesta carga</th><th scope="col">Fica pendente</th></tr></thead>
        <tbody><tr className="ep-group"><th scope="rowgroup" colSpan={4}>{piece}{complementary && ` · ${room}`}</th></tr>{pilotScopes.piece.filter(key => composition[key] > 0).map(partRow)}</tbody>
        {complementary && <tbody><tr className="ep-group"><th scope="rowgroup" colSpan={4}>{room} · material compartilhado</th></tr>{pilotScopes.environment.map(partRow)}</tbody>}
      </table>
      {reserved ? <>
        <p className="ep-hint">Nesta viagem: {selectedText}. A baixa ocorre ao confirmar a saída física.</p>
        <div className="ep-actions">
          <button className="ep-primary" type="button" disabled={busy}
            onClick={() => submit({ kind: "depart", number: reserved.number })}>Confirmar saída física</button>
          <button className="ep-secondary" type="button" onClick={() => setShownTrip(reserved)}>Ver romaneio</button>
          <button className="ep-quiet" type="button" disabled={busy}
            onClick={() => submit({ kind: "cancel", number: reserved.number })}>Cancelar reserva</button></div>
      </> : workStatus !== "complete" && <>
        <p className="ep-hint" aria-live="polite">{selectedText ? `Nesta viagem: ${selectedText}.` : "Selecione os itens que vão nesta viagem."}</p>
        <div className="ep-actions"><button type="button" className="ep-primary" disabled={busy || !selectedText}
          onClick={() => submit({ kind: "reserve", items: selection })}>Preparar romaneio</button></div>
      </>}
    </section>}
    {state.emitted.length > 0 && <section className="ep-card" aria-label="Histórico da obra">
      <div className="ep-section-head"><h2>Histórico de viagens</h2></div>
      <div className="ep-trips">{[...state.emitted].reverse().map(trip =>
        <div key={trip.number} className="ep-trip"><div><strong>{tripLabel(trip.number, scenario)} · {statusLabels[trip.status]}</strong>
          <p>{describe(tripItems(trip))}</p></div>
          {trip.status !== "cancelled" && <button className="ep-secondary" type="button" onClick={() => setShownTrip(trip)}
            aria-label={`Abrir romaneio ${tripLabel(trip.number, scenario)}`}>Ver romaneio</button>}</div>)}</div>
    </section>}
    {shownTrip && <Romaneio trip={shownTrip} state={state} scenario={scenario} close={() => setShownTrip(null)} />}
  </main>;
}
