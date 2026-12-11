import { describe, expect, it } from "vitest";
import {
  advancePilot as advance, emptyItems, emptyPilot, pilotComposition, remainingAfterTrip, remainingItems as balance,
  scopeStatus as status, tripItems,
  type PilotCommand, type PilotState,
} from "./pilot-model";

const scenario = "ensaio-complementos";
const advancePilot = (state: PilotState, command: PilotCommand) => advance(state, command, scenario);
const remainingItems = (state: PilotState) => balance(state, scenario);
const scopeStatus = (state: PilotState, scope: "piece" | "environment" | "work") => status(state, scope, scenario);

const frame: PilotCommand = { kind: "reserve", items: { frame: 1, leaves: 0, fixed: 0 } };
const rest: PilotCommand = { kind: "reserve", items: { ...pilotComposition, frame: 0 } };

describe("Expedição por componente em homologação", () => {
  it("mantém a janela em aberto após a saída do marco e encerra o saldo ao enviar o complemento", () => {
    const original = emptyPilot();
    const reserved = advancePilot(original, frame);
    expect(remainingItems(reserved)).toEqual(pilotComposition);
    const first = advancePilot(reserved, { kind: "depart", number: 1 });
    expect(remainingItems(first)).toEqual(rest.items);
    expect(() => advancePilot(first, frame)).toThrow(/saldo/);
    const reservedAgain = advancePilot(first, rest);
    expect(remainingItems(reservedAgain)).toEqual(remainingItems(first));
    const final = advancePilot(reservedAgain, { kind: "depart", number: 2 });
    expect(final.version).toBe(4);
    expect(remainingItems(final)).toEqual(emptyItems());
    expect(final.emitted.map(trip => [trip.number, trip.status])).toEqual([[1, "departed"], [2, "departed"]]);
    expect(() => advancePilot(final, rest)).toThrow(/saldo/);
    expect(original).toEqual(emptyPilot());
    expect(reserved.emitted[0].status).toBe("reserved");
  });

  it("trata o duplo toque como uma única reserva ou saída e recusa duas reservas diferentes", () => {
    const reserved = advancePilot(emptyPilot(), frame);
    expect(advancePilot(reserved, frame)).toBe(reserved);
    expect(() => advancePilot(reserved, rest)).toThrow(/Já existe/);
    const departed = advancePilot(reserved, { kind: "depart", number: 1 });
    expect(advancePilot(departed, { kind: "depart", number: 1 })).toBe(departed);
    expect(() => advancePilot(departed, { kind: "cancel", number: 1 })).toThrow(/encerrada/);
  });

  it("preserva o histórico cancelado, libera a carga e não reutiliza seu número", () => {
    const reserved = advancePilot(emptyPilot(), frame);
    const cancelled = advancePilot(reserved, { kind: "cancel", number: 1 });
    expect(advancePilot(cancelled, { kind: "cancel", number: 1 })).toBe(cancelled);
    expect(() => advancePilot(cancelled, { kind: "depart", number: 1 })).toThrow(/encerrada/);
    expect(remainingItems(cancelled)).toEqual(pilotComposition);
    const next = advancePilot(cancelled, frame);
    expect(next.emitted.map(row => [row.number, row.status])).toEqual([[1, "cancelled"], [2, "reserved"]]);
  });

  it("permite dividir as duas folhas entre viagens e protege o saldo de cada componente", () => {
    const leaf: PilotCommand = { kind: "reserve", items: { frame: 0, leaves: 1, fixed: 0 } };
    const first = advancePilot(advancePilot(emptyPilot(), leaf), { kind: "depart", number: 1 });
    expect(remainingItems(first)).toEqual({ ...pilotComposition, leaves: 1 });
    expect(() => advancePilot(first, rest)).toThrow(/saldo/);
    expect(advancePilot(first, leaf).emitted[1].items.leaves).toBe(1);
  });

  it("copia a seleção da carga antes de guardá-la no histórico", () => {
    const items = { frame: 1, leaves: 0, fixed: 0 };
    const state = advancePilot(emptyPilot(), { kind: "reserve", items });
    items.frame = 0;
    expect(state.emitted[0].items.frame).toBe(1);
  });

  it("fecha a janela ao sair o motor em caixa e mantém aberto o arremate do ambiente", () => {
    const first = advancePilot(advancePilot(emptyPilot(), frame), { kind: "depart", number: 1 });
    expect(scopeStatus(first, "piece")).toBe("partial");
    expect(scopeStatus(first, "environment")).toBe("open");
    const second = advancePilot(first, {
      kind: "reserve", items: { ...emptyItems(), leaves: 2, fixed: 1, motor: 1, trim: 1 },
    });
    expect(remainingAfterTrip(second, second.emitted[1])).toEqual({ ...emptyItems(), trim: 1 });
    expect(remainingItems(second)).toEqual(rest.items);
    const departed = advancePilot(second, { kind: "depart", number: 2 });
    expect(scopeStatus(departed, "piece")).toBe("complete");
    expect(scopeStatus(departed, "environment")).toBe("partial");
    expect(scopeStatus(departed, "work")).toBe("partial");
    expect(remainingItems(departed)).toEqual({ ...emptyItems(), trim: 1 });
    expect(remainingAfterTrip(departed, departed.emitted[0])).toEqual(rest.items);
    expect(() => advancePilot(departed, { kind: "reserve", items: { ...emptyItems(), motor: 1 } })).toThrow(/saldo/);
    const final = advancePilot(
      advancePilot(departed, { kind: "reserve", items: { ...emptyItems(), trim: 1 } }), { kind: "depart", number: 3 },
    );
    expect(scopeStatus(final, "environment")).toBe("complete");
    expect(scopeStatus(final, "work")).toBe("complete");
  });

  it("expede um avulso sem dar baixa na janela e mantém o motor pendente após todas as partes fabricadas", () => {
    const shared = advancePilot(emptyPilot(), { kind: "reserve", items: { ...emptyItems(), trim: 2 } });
    const environment = advancePilot(shared, { kind: "depart", number: 1 });
    expect(scopeStatus(environment, "piece")).toBe("open");
    expect(scopeStatus(environment, "environment")).toBe("complete");
    const fabricated = advancePilot(environment, { kind: "reserve", items: { frame: 1, leaves: 2, fixed: 1 } });
    const pendingMotor = advancePilot(fabricated, { kind: "depart", number: 2 });
    expect(scopeStatus(pendingMotor, "piece")).toBe("partial");
    expect(remainingItems(pendingMotor)).toEqual({ ...emptyItems(), motor: 1 });
  });

  it.each(["ensaio", "tablet"] as const)("preserva composição, documentos e saldo da ficha antiga %s", legacy => {
    const old: PilotState = { version: 3, emitted: [
      { number: 1, status: "departed", items: { frame: 1, leaves: 0, fixed: 0 } },
      { number: 2, status: "reserved", items: { frame: 0, leaves: 2, fixed: 1 } },
    ] };
    expect(tripItems(old.emitted[0])).toEqual({ ...emptyItems(), frame: 1 });
    const completed = advance(old, { kind: "depart", number: 2 }, legacy);
    expect(remainingAfterTrip(completed, completed.emitted[0])).toEqual({ ...emptyItems(), leaves: 2, fixed: 1 });
    expect(remainingAfterTrip(completed, completed.emitted[1])).toEqual(emptyItems());
    expect(balance(completed, legacy)).toEqual(emptyItems());
    expect(status(completed, "piece", legacy)).toBe("complete");
    expect(() => advance(completed, { kind: "reserve", items: { ...emptyItems(), motor: 1 } }, legacy)).toThrow(/saldo/);
    const reserved = advance(emptyPilot(), frame, legacy);
    expect(reserved.emitted[0]).toEqual({ number: 1, status: "reserved", items: { frame: 1, leaves: 0, fixed: 0 } });
  });

  it.each([
    null, undefined, {}, { kind: "reset" }, { kind: "reserve" },
    { kind: "reserve", items: { frame: 0, leaves: 0, fixed: 0 } },
    { kind: "reserve", items: { frame: "1", leaves: 0, fixed: 0 } },
    { kind: "reserve", items: { frame: 1, leaves: -1, fixed: 0 } },
    { kind: "reserve", items: { frame: 0, leaves: 1.5, fixed: 0 } },
    { kind: "reserve", items: { frame: 0, leaves: 3, fixed: 0 } },
    { kind: "reserve", items: { frame: 0, leaves: 0, fixed: 2 } },
    { kind: "reserve", items: { ...emptyItems(), motor: 2 } },
    { kind: "reserve", items: { ...emptyItems(), trim: 3 } },
    { kind: "reserve", items: { ...emptyItems(), motor: -1, trim: 1 } },
    { kind: "reserve", items: { ...emptyItems(), trim: 1.5 } },
    { kind: "reserve", items: { frame: 0, leaves: 0, fixed: 0, motor: 1 } },
    { kind: "reserve", items: { frame: 1, leaves: 1 } },
    { kind: "reserve", items: { frame: 0, leaves: 1, fixed: 0, other: 1 } },
    { kind: "depart", number: 0 }, { kind: "depart", number: 1 },
    { kind: "cancel", number: "1" },
  ])("rejeita comandos e quantidades inválidos (%#)", command => {
    expect(() => advancePilot(emptyPilot(), command as PilotCommand)).toThrow();
  });
});
