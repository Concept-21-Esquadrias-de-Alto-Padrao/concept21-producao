const scenarios = ["tablet", "ensaio", "tablet-complementos", "ensaio-complementos"] as const;
export type PilotScenario = typeof scenarios[number];

export function isPilotScenario(value: unknown): value is PilotScenario {
  return scenarios.some(scenario => scenario === value);
}
type OriginalItems = { frame: number; leaves: number; fixed: number };
export type PilotItems = OriginalItems & { motor: number; trim: number };
export type PilotTrip = {
  number: number;
  items: OriginalItems | PilotItems;
  catalogVersion?: 2;
  status: "reserved" | "departed" | "cancelled";
};
export type PilotState = { version: number; emitted: PilotTrip[] };
export type PilotCommand =
  | { kind: "reserve"; items: PilotItems | OriginalItems }
  | { kind: "depart" | "cancel"; number: number };

const originalComponents = ["frame", "leaves", "fixed"] as const;
export const pilotScopes = {
  piece: [...originalComponents, "motor"],
  environment: ["trim"],
} as const;
const components = [...pilotScopes.piece, ...pilotScopes.environment] as const;
export const pilotComposition = { frame: 1, leaves: 2, fixed: 1, motor: 1, trim: 2 } as const;
const originalComposition = { frame: 1, leaves: 2, fixed: 1, motor: 0, trim: 0 } as const;

export function isComplementScenario(scenario: PilotScenario) {
  return scenario === "tablet-complementos" || scenario === "ensaio-complementos";
}

export function pilotCompositionFor(scenario: PilotScenario): Readonly<PilotItems> {
  return isComplementScenario(scenario) ? pilotComposition : originalComposition;
}

export function emptyItems(): PilotItems {
  return { frame: 0, leaves: 0, fixed: 0, motor: 0, trim: 0 };
}

export function tripItems(trip: PilotTrip): PilotItems {
  return { ...emptyItems(), ...trip.items };
}

export function emptyPilot(): PilotState {
  return { version: 0, emitted: [] };
}

export function remainingItems(state: PilotState, scenario: PilotScenario): PilotItems {
  const remaining: PilotItems = { ...pilotCompositionFor(scenario) };
  for (const trip of state.emitted) {
    if (trip.status !== "departed") continue;
    subtractTrip(remaining, trip);
  }
  return remaining;
}

function subtractTrip(balance: PilotItems, trip: PilotTrip) {
  const items = tripItems(trip);
  for (const key of components) balance[key] -= items[key];
}

/** Project the balance on that document without including later trips or later catalog additions. */
export function remainingAfterTrip(state: PilotState, trip: PilotTrip): PilotItems {
  const balance: PilotItems = { ...pilotComposition };
  for (const previous of state.emitted) {
    if (previous.number < trip.number && previous.status === "departed") subtractTrip(balance, previous);
  }
  if (trip.status !== "cancelled") subtractTrip(balance, trip);
  if (!trip.catalogVersion) {
    balance.motor = 0;
    balance.trim = 0;
  }
  return balance;
}

export function scopeStatus(state: PilotState, scope: keyof typeof pilotScopes | "work", scenario: PilotScenario): "open" | "partial" | "complete" {
  const keys = scope === "work" ? components : pilotScopes[scope];
  const composition = pilotCompositionFor(scenario);
  const balance = remainingItems(state, scenario);
  if (keys.every(key => balance[key] === 0)) return "complete";
  if (keys.some(key => balance[key] < composition[key])) return "partial";
  return "open";
}

function validateSelection(items: PilotItems | OriginalItems): PilotItems {
  const error = "Selecione ao menos um item e informe quantidades inteiras.";
  if (!items || typeof items !== "object" || Array.isArray(items)) throw new Error(error);
  // The previous tablet release sent exactly three fields. A partially transmitted new selection is invalid.
  const keys = Object.hasOwn(items, "motor") || Object.hasOwn(items, "trim") ? components : originalComponents;
  if (Object.keys(items).length !== keys.length || !keys.every(key => Object.hasOwn(items, key))) throw new Error(error);
  const selection = { ...emptyItems(), ...items };
  if (!keys.every(key => Number.isSafeInteger(selection[key]) && selection[key] >= 0)
      || !keys.some(key => selection[key] > 0)) throw new Error(error);
  return selection;
}

export function advancePilot(state: PilotState, command: PilotCommand, scenario: PilotScenario): PilotState {
  if (!command || typeof command !== "object") throw new Error("Ação de expedição inválida.");

  if (command.kind === "reserve") {
    const items = validateSelection(command.items);

    const current = state.emitted.find(trip => trip.status === "reserved");
    if (current) {
      const reserved = tripItems(current);
      if (components.every(key => reserved[key] === items[key])) return state;
      throw new Error("Já existe uma viagem reservada. Confirme a saída ou cancele a reserva.");
    }
    const remaining = remainingItems(state, scenario);
    if (components.some(key => items[key] > remaining[key])) {
      throw new Error("A quantidade escolhida excede o saldo a expedir.");
    }
    const number = state.emitted.length + 1;
    const trip: PilotTrip = { number, status: "reserved", items };
    if (isComplementScenario(scenario)) {
      trip.catalogVersion = 2;
    } else {
      trip.items = { frame: items.frame, leaves: items.leaves, fixed: items.fixed };
    }
    return {
      version: state.version + 1,
      emitted: [...state.emitted, trip],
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
