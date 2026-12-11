export type PilotScenario = "tablet" | "ensaio";
export type PilotItems = { frame: number; leaves: number; fixed: number };
export type PilotTrip = {
  number: number;
  items: PilotItems;
  status: "reserved" | "departed" | "cancelled";
};
export type PilotState = { version: number; emitted: PilotTrip[] };
export type PilotCommand =
  | { kind: "reserve"; items: PilotItems }
  | { kind: "depart" | "cancel"; number: number };

const components = ["frame", "leaves", "fixed"] as const;
export const pilotComposition = { frame: 1, leaves: 2, fixed: 1 } as const;

export function emptyPilot(): PilotState {
  return { version: 0, emitted: [] };
}

export function remainingItems(state: PilotState): PilotItems {
  const remaining: PilotItems = { ...pilotComposition };
  for (const trip of state.emitted) {
    if (trip.status !== "departed") continue;
    for (const key of components) remaining[key] -= trip.items[key];
  }
  return remaining;
}

function validItems(items: PilotItems): boolean {
  return items !== null
    && typeof items === "object"
    && !Array.isArray(items)
    && Object.keys(items).length === components.length
    && components.every(key => Object.hasOwn(items, key) && Number.isSafeInteger(items[key]) && items[key] >= 0)
    && components.some(key => items[key] > 0);
}

export function advancePilot(state: PilotState, command: PilotCommand): PilotState {
  if (!command || typeof command !== "object") throw new Error("Ação de expedição inválida.");

  if (command.kind === "reserve") {
    const items = command.items;
    if (!validItems(items)) throw new Error("Selecione ao menos um componente e informe quantidades inteiras.");

    const current = state.emitted.find(trip => trip.status === "reserved");
    if (current) {
      if (components.every(key => current.items[key] === items[key])) return state;
      throw new Error("Já existe uma viagem reservada. Confirme a saída ou cancele a reserva.");
    }
    const remaining = remainingItems(state);
    if (components.some(key => items[key] > remaining[key])) {
      throw new Error("A quantidade escolhida excede o saldo a expedir.");
    }
    const number = state.emitted.length + 1;
    return {
      version: state.version + 1,
      emitted: [...state.emitted, { number, items: { ...items }, status: "reserved" }],
    };
  }

  if (command.kind !== "depart" && command.kind !== "cancel") throw new Error("Ação de expedição inválida.");
  if (!Number.isSafeInteger(command.number) || command.number < 1) throw new Error("Viagem inválida.");
  const trip = state.emitted.find(candidate => candidate.number === command.number);
  if (!trip) throw new Error("Viagem não encontrada.");
  const status = command.kind === "depart" ? "departed" : "cancelled";
  if (trip.status === status) return state;
  if (trip.status !== "reserved") throw new Error("Esta viagem já foi encerrada.");

  return {
    version: state.version + 1,
    emitted: state.emitted.map(candidate => candidate.number === trip.number ? { ...trip, status } : candidate),
  };
}
