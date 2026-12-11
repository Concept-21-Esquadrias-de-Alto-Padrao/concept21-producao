"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { applyPilot } from "./actions";
import { pilotComposition, remainingItems } from "./pilot-model";
import type { PilotCommand, PilotItems, PilotScenario, PilotState } from "./pilot-model";
import "./pilot.css";

type Trip = PilotState["emitted"][number];
type PartKey = keyof PilotItems;
const parts: { key: PartKey; label: string; one: string; many: string }[] = [
  { key: "frame", label: "Marco", one: "marco", many: "marcos" },
  { key: "leaves", label: "Folhas de correr", one: "folha de correr", many: "folhas de correr" },
  { key: "fixed", label: "Quadro fixo inferior", one: "quadro fixo inferior", many: "quadros fixos inferiores" },
];
const emptySelection = (): PilotItems => ({ frame: 0, leaves: 0, fixed: 0 });

function describe(items: PilotItems) {
  return parts.filter(({ key }) => items[key] > 0)
    .map(({ key, one, many }) => `${items[key]} ${items[key] === 1 ? one : many}`).join(" + ");
}

function tripLabel(number: number) {
  return `HML-${String(number).padStart(3, "0")}`;
}

const statusLabels = {
  reserved: "Reservada",
  departed: "Saída confirmada",
  cancelled: "Cancelada",
};

function WindowDrawing() {
  return <Image className="ep-drawing" src="/expedicao-piloto/janela.png"
    width={118} height={110} unoptimized alt="Desenho de referência da janela completa, com duas folhas e quadro fixo inferior" />;
}

function Romaneio({ trip, state, close }: { trip: Trip; state: PilotState; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const previous = state.emitted.filter(other => other.number < trip.number && other.status === "departed");
  // Only one load can be reserved at a time. Earlier trips are final by issuance of this trip.
  const balance: PilotItems = { ...pilotComposition };
  for (const { key } of parts) {
    balance[key] = pilotComposition[key] - trip.items[key] -
      previous.reduce((total, other) => total + other.items[key], 0);
  }

  return <dialog className="ep-sheet" ref={ref} onCancel={close} aria-labelledby="ep-document-title">
    <div className="ep-paper">
      <header className="ep-sheet-head">
        <div><p className="ep-kicker">Concept21 · Homologação</p><h2 id="ep-document-title">Romaneio de entrega</h2></div>
        <div><strong>{tripLabel(trip.number)}</strong><p>{statusLabels[trip.status]}</p></div>
      </header>
      <div className="ep-summary"><WindowDrawing /><div><p className="ep-kicker">Obra HML Expedição · PROD TESTE</p>
        <h3>J01_HML</h3><p>Janela de correr · Desenho do conjunto</p></div></div>
      <h3>Conferir nesta viagem</h3>
      {parts.filter(({ key }) => trip.items[key] > 0).map(({ key, label }) =>
        <div className="ep-sheet-row" key={key}><strong>{trip.items[key]} × {label}</strong><span>☐ Conferido</span></div>)}
      <h3>Saldo previsto após esta carga</h3>
      <p>{describe(balance) || "Sem componentes pendentes."}</p>
      {previous.length > 0 && <p className="ep-hint">Saídas anteriores: {previous.map(other =>
        `${tripLabel(other.number)} (${describe(other.items)})`).join(" · ")}</p>}
      <div className="ep-sign"><p>Ressalvas sobre os componentes desta viagem</p><div>Data e nome de quem recebeu</div></div>
      <p className="ep-hint">Documento demonstrativo de homologação · Sem valor de entrega real.</p>
    </div>
    <div className="ep-actions"><button type="button" className="ep-secondary" onClick={close}>Fechar</button>
      <button type="button" className="ep-primary" onClick={() => window.print()}>Imprimir / salvar PDF</button></div>
  </dialog>;
}

export default function PilotClient({ initial, scenario }: { initial: PilotState; scenario: PilotScenario }) {
  const [state, setState] = useState(initial);
  const [opened, setOpened] = useState(false);
  const [selection, setSelection] = useState<PilotItems>(emptySelection);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [shownTrip, setShownTrip] = useState<Trip | null>(null);
  const locked = useRef(false);
  const balance = remainingItems(state);
  const balanceText = describe(balance);
  const selectedText = describe(selection);
  const reserved = state.emitted.find(trip => trip.status === "reserved");
  const hasDeparture = state.emitted.some(trip => trip.status === "departed");
  const badge = !balanceText ? "Expedição concluída" : hasDeparture ? "Expedição parcial" : "A expedir";

  async function submit(command: PilotCommand) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const result = await applyPilot(scenario, state.version, command);
      setState(result.state);
      if (result.error) {
        setError(result.error);
        setSelection(emptySelection());
        return;
      }
      setSelection(emptySelection());
      if (command.kind === "depart") {
        setOpened(false);
        setFeedback(`Saída física confirmada · ${tripLabel(command.number)}.`);
      } else if (command.kind === "cancel") {
        setFeedback("Reserva cancelada. Os componentes voltaram a ficar disponíveis.");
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

  return <main className="ep-pilot">
    <div className="ep-topline"><p className="ep-kicker">Produção / Expedição</p>
      <span className="ep-tag">{scenario === "tablet" ? "Homologação · Tablet" : "Homologação · Ensaio"}</span></div>
    <div className="ep-heading"><h1>Expedição por componente</h1><p>Obra HML Expedição · PROD TESTE</p></div>
    <div aria-live="polite">{feedback && <p className="ep-notice">{feedback}</p>}</div>
    {error && <p className="ep-error" role="alert">{error}</p>}

    <section className="ep-card" aria-label="Fila de expedição">
      <div className="ep-section-head"><h2>{opened ? "Ficha da peça" : "Fila de expedição"}</h2>
        <span className={`ep-tag ${hasDeparture && balanceText ? "is-partial" : !balanceText ? "is-done" : ""}`}>{badge}</span></div>
      <div className="ep-summary"><WindowDrawing />
        <div><p className="ep-name">J01_HML</p><p className="ep-meta">Janela de correr com quadro fixo inferior</p>
          <div className="ep-balance"><strong>A expedir</strong><p>{balanceText || "Saldo zerado"}</p></div></div></div>
      {reserved && !opened && <p className="ep-hint">Carga reservada · {tripLabel(reserved.number)} · {describe(reserved.items)}</p>}
      {!opened ? <div className="ep-actions"><button className="ep-primary" type="button" onClick={() => setOpened(true)}>
        {hasDeparture ? "Reabrir peça" : "Abrir peça"}</button></div> :
        <div className="ep-actions"><button type="button" className="ep-secondary" disabled={busy}
          onClick={() => { setOpened(false); setSelection(emptySelection()); }}>Voltar à fila</button></div>}
    </section>

    {opened && <section className="ep-card" aria-label="Preparação da carga">
      <div className="ep-section-head"><h2>{reserved ? `Carga reservada · ${tripLabel(reserved.number)}` : balanceText ? "Montar próxima carga" : "Conferência final"}</h2></div>
      {!reserved && balanceText && <div className="ep-buttons">
        {balance.frame > 0 && <button className="ep-secondary" type="button" disabled={busy}
          onClick={() => setSelection({ ...emptySelection(), frame: 1 })}>Somente o marco</button>}
        <button className="ep-secondary" type="button" disabled={busy}
          onClick={() => setSelection({ ...balance })}>Selecionar todo o saldo</button></div>}
      <table className="ep-parts">
        <thead><tr><th scope="col">Componente</th><th scope="col">Já saiu</th><th scope="col">A expedir</th>
          <th scope="col">{reserved ? "Reservado" : "Nesta carga"}</th></tr></thead>
        <tbody>{parts.map(({ key, label }) => <tr key={key}><th scope="row">{label}</th>
          <td>{pilotComposition[key] - balance[key]}</td><td>{balance[key]}</td>
          <td>{reserved ? reserved.items[key] : balance[key] === 0 ? "—" :
            <div className="ep-stepper">
              <button type="button" aria-label={`Diminuir: ${label}`} disabled={busy || selection[key] === 0}
                onClick={() => adjust(key, -1)}>−</button>
              <output aria-label={`Nesta carga: ${label}`}>{selection[key]}</output>
              <button type="button" aria-label={`Aumentar: ${label}`} disabled={busy || selection[key] >= balance[key]}
                onClick={() => adjust(key, 1)}>+</button>
            </div>}</td></tr>)}</tbody>
      </table>
      {reserved ? <>
        <p className="ep-hint">Nesta viagem: {describe(reserved.items)}. A baixa ocorre ao confirmar a saída física.</p>
        <div className="ep-actions">
          <button className="ep-primary" type="button" disabled={busy}
            onClick={() => submit({ kind: "depart", number: reserved.number })}>Confirmar saída física</button>
          <button className="ep-secondary" type="button" onClick={() => setShownTrip(reserved)}>Ver romaneio</button>
          <button className="ep-quiet" type="button" disabled={busy}
            onClick={() => submit({ kind: "cancel", number: reserved.number })}>Cancelar reserva</button></div>
      </> : balanceText && <>
        <p className="ep-hint">{selectedText ? `Nesta viagem: ${selectedText}.` : "Selecione os componentes que vão nesta viagem."}</p>
        <div className="ep-actions"><button type="button" className="ep-primary" disabled={busy || !selectedText}
          onClick={() => submit({ kind: "reserve", items: selection })}>Preparar romaneio</button></div>
      </>}
    </section>}

    {state.emitted.length > 0 && <section className="ep-card" aria-label="Histórico da peça">
      <div className="ep-section-head"><h2>Histórico da peça</h2></div>
      <div className="ep-trips">{[...state.emitted].reverse().map(trip =>
        <div key={trip.number} className="ep-trip"><div><strong>{tripLabel(trip.number)} · {statusLabels[trip.status]}</strong>
          <p>{describe(trip.items)}</p></div>
          {trip.status !== "cancelled" && <button className="ep-secondary" type="button" onClick={() => setShownTrip(trip)}
            aria-label={`Abrir romaneio ${tripLabel(trip.number)}`}>Ver romaneio</button>}</div>)}</div>
    </section>}
    {shownTrip && <Romaneio trip={shownTrip} state={state} close={() => setShownTrip(null)} />}
  </main>;
}
