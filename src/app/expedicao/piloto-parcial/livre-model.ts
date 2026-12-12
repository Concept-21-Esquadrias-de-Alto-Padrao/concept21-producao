export type LivreScenario = "tablet-avulsos" | "ensaio-avulsos";
export type Scope = "piece" | "room" | "work";

export const materialCatalog = [
  "Vidros", "Marcos", "Folhas", "Acessórios (torres, bottons)", "Esperas de aço",
  "Arremates", "Peças avulsas (tubos e etc.)", "Presilhas", "Esteiras de persiana (palhetas)", "Motor",
] as const;
export const toolCatalog = ["Carrinho de transporte", "Ventosa", "Corda"] as const;

export type Material = { id: string; name: string; scope: Scope; planned: number | null };
export type ToolSelection = { choice: string; name?: string; qty: number };
type Line = Pick<Material, "id" | "name" | "scope">;
type LoadItem = Line & { qty: number };
type Pending = Line & { qty: number | null };
type Tool = { name: string; qty: number };
type ReturnEvent = Tool & { actor: string; actorId?: string; at: string };

export type Trip = {
  number: number;
  status: "reserved" | "departed" | "cancelled";
  items: LoadItem[];
  tools: Tool[];
  pending: Pending[];
  volumes: number;
  observations: string;
  returns: ReturnEvent[];
  createdBy: string;
  createdAt: string;
  createdById?: string;
  departedBy?: string;
  departedAt?: string;
  departedById?: string;
  cancelledBy?: string;
  cancelledAt?: string;
  cancelledById?: string;
};

export type LivreState = { version: number; materials: Material[]; emitted: Trip[] };
export type LivreCommand =
  | { kind: "addMaterial"; choice: string; name?: string; scope: Scope; qty: number }
  | { kind: "plan"; id: string; qty: number | null }
  | { kind: "reserve"; items: { id: string; qty: number }[]; tools: ToolSelection[]; volumes: number; observations?: string }
  | { kind: "depart" | "cancel"; number: number }
  | { kind: "return"; number: number; name: string; qty: number };

export function isLivreScenario(value: unknown): value is LivreScenario {
  return value === "tablet-avulsos" || value === "ensaio-avulsos";
}

export function initialLivre(): LivreState {
  return {
    version: 0, emitted: [],
    materials: [
      { id: "frame", name: "Marco", scope: "piece", planned: 1 },
      { id: "leaves", name: "Folhas", scope: "piece", planned: 2 },
      { id: "trim", name: "Arremates", scope: "piece", planned: null },
    ],
  };
}

export function shippedQty(state: LivreState, id: string): number {
  return state.emitted.reduce((total, trip) => {
    if (trip.status !== "departed") return total;
    return total + (trip.items.find(item => item.id === id)?.qty ?? 0);
  }, 0);
}

export function remainingQty(state: LivreState, material: Material): number | null {
  return material.planned === null ? null : material.planned - shippedQty(state, material.id);
}

export function outstandingTool(trip: Trip, name: string): number {
  if (trip.status !== "departed") return 0;
  const initial = trip.tools.find(tool => tool.name === name)?.qty ?? 0;
  return trip.returns.reduce((left, entry) => entry.name === name ? left - entry.qty : left, initial);
}

function cleanName(input: unknown, error: string): string {
  if (typeof input !== "string" || input.length > 120 || /[\p{Cc}\p{Cf}]/u.test(input)) throw new Error(error);
  const name = input.trim().replace(/\s+/gu, " ");
  if (!name || name.length > 60) throw new Error(error);
  return name;
}

function normalized(name: string): string {
  return name.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");
}

function nameFromChoice(choice: unknown, freeName: unknown, catalog: readonly string[], error: string): string {
  if (choice === "other") {
    const name = cleanName(freeName, error);
    if (["outro", "outro item", "outro equipamento"].includes(normalized(name))) throw new Error(error);
    return name;
  }
  if (typeof choice !== "string" || !catalog.includes(choice)) throw new Error("Escolha uma opção da lista ou informe o nome.");
  return choice;
}

function materialKey(name: string): string {
  const key = normalized(name);
  return key === "marcos" ? "marco" : key;
}

function checkQty(value: unknown, min = 1): asserts value is number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > 999) {
    throw new Error(`Informe uma quantidade inteira entre ${min} e 999.`);
  }
}

function lookupMaterial(state: LivreState, id: string): Material {
  const material = state.materials.find(item => item.id === id);
  if (!material) throw new Error("Material não encontrado nesta obra.");
  return material;
}

function buildReservation(state: LivreState, cmd: Extract<LivreCommand, { kind: "reserve" }>, actor: string, at: string, actorId?: string): Trip {
  if (!Array.isArray(cmd.items) || !Array.isArray(cmd.tools) || (!cmd.items.length && !cmd.tools.length)) {
    throw new Error("Selecione ao menos um material ou equipamento para a viagem.");
  }
  if (cmd.items.length > state.materials.length || cmd.tools.length > 100) throw new Error("Confira os itens da carga.");
  checkQty(cmd.volumes, 0);
  if (cmd.observations !== undefined && (typeof cmd.observations !== "string" || cmd.observations.length > 300)) {
    throw new Error("Use até 300 caracteres na observação da viagem.");
  }

  const quantities = new Map<string, number>();
  const items: LoadItem[] = cmd.items.map(selected => {
    if (!selected || typeof selected !== "object") throw new Error("Material inválido na carga.");
    checkQty(selected.qty);
    const material = lookupMaterial(state, selected.id);
    const left = remainingQty(state, material);
    if (left === null) throw new Error(`Confirme a previsão de ${material.name} antes de embarcar o material.`);
    if (selected.qty > left || quantities.has(material.id)) throw new Error(`Confira a quantidade de ${material.name} disponível.`);
    quantities.set(material.id, selected.qty);
    return { id: material.id, name: material.name, scope: material.scope, qty: selected.qty };
  });
  const toolNames = new Set<string>();
  const tools = cmd.tools.map(selected => {
    if (!selected || typeof selected !== "object") throw new Error("Equipamento inválido na carga.");
    checkQty(selected.qty);
    const name = nameFromChoice(selected.choice, selected.name, toolCatalog, "Escreva o nome do equipamento.");
    const key = normalized(name);
    if (toolNames.has(key)) throw new Error("Esse equipamento já está na viagem. Ajuste sua quantidade.");
    toolNames.add(key);
    return { name, qty: selected.qty };
  });

  const pending: Pending[] = [];
  for (const material of state.materials) {
    const left = remainingQty(state, material);
    const qty = left === null ? null : left - (quantities.get(material.id) ?? 0);
    if (qty !== 0) pending.push({ id: material.id, name: material.name, scope: material.scope, qty });
  }
  return {
    number: state.emitted.length + 1, status: "reserved", items, tools, pending,
    volumes: cmd.volumes, observations: cmd.observations?.trim() ?? "", returns: [], createdBy: actor, createdAt: at, createdById: actorId,
  };
}

/** The persistence layer compares and swaps state.version, including for each partial return. */
export function applyLivre(state: LivreState, cmd: LivreCommand, actor: string, at: string, actorId?: string): LivreState {
  if (!cmd || typeof cmd !== "object") throw new Error("Operação inválida.");
  if (typeof actor !== "string" || !actor.trim() || typeof at !== "string" || !Number.isFinite(Date.parse(at))) {
    throw new Error("Responsável ou horário da operação inválido.");
  }
  const version = state.version + 1;
  if (cmd.kind === "addMaterial" || cmd.kind === "plan" || cmd.kind === "reserve") {
    if (state.emitted.some(trip => trip.status === "reserved")) {
      throw new Error("Confirme a saída ou cancele a viagem reservada antes de alterar a carga.");
    }
  }

  if (cmd.kind === "addMaterial") {
    const name = nameFromChoice(cmd.choice, cmd.name, materialCatalog, "Escreva o nome do item.");
    checkQty(cmd.qty);
    if (!["piece", "room", "work"].includes(cmd.scope)) throw new Error("Selecione o destino do material.");
    if (state.materials.some(item => item.scope === cmd.scope && materialKey(item.name) === materialKey(name))) {
      throw new Error("Esse material já está previsto neste destino. Ajuste a quantidade na lista.");
    }
    if (state.materials.length >= 100) throw new Error("A ficha de ensaio comporta até 100 materiais.");
    const material = { id: `material-${state.materials.length + 1}`, name, scope: cmd.scope, planned: cmd.qty };
    return { ...state, version, materials: [...state.materials, material] };
  }
  if (cmd.kind === "plan") {
    const material = lookupMaterial(state, cmd.id);
    if (cmd.qty !== null) checkQty(cmd.qty, 0);
    const sent = shippedQty(state, material.id);
    if (sent > 0 && (cmd.qty === null || cmd.qty < sent)) throw new Error("A previsão deve cobrir o que já saiu.");
    if (material.planned === cmd.qty) return state;
    const materials = state.materials.map(item => item.id === material.id ? { ...item, planned: cmd.qty } : item);
    return { ...state, version, materials };
  }
  if (cmd.kind === "reserve") {
    const trip = buildReservation(state, cmd, actor, at, actorId);
    return { ...state, version, emitted: [...state.emitted, trip] };
  }

  if (cmd.kind !== "depart" && cmd.kind !== "cancel" && cmd.kind !== "return") throw new Error("Operação inválida.");
  if (!Number.isSafeInteger(cmd.number) || cmd.number < 1) throw new Error("Viagem inválida.");
  const trip = state.emitted.find(item => item.number === cmd.number);
  if (!trip) throw new Error("Viagem não encontrada.");
  let updated: Trip;
  if (cmd.kind === "return") {
    if (trip.status !== "departed") throw new Error("A saída da viagem precisa estar confirmada.");
    checkQty(cmd.qty);
    if (cmd.qty > outstandingTool(trip, cmd.name)) throw new Error("A quantidade supera o saldo de equipamentos a devolver.");
    const entry: ReturnEvent = { name: cmd.name, qty: cmd.qty, actor, actorId, at };
    updated = { ...trip, returns: [...trip.returns, entry] };
  } else {
    const target = cmd.kind === "depart" ? "departed" : "cancelled";
    if (trip.status === target) return state;
    if (trip.status !== "reserved") throw new Error("Essa viagem já foi encerrada.");
    updated = target === "departed"
      ? { ...trip, status: target, departedAt: at, departedBy: actor, departedById: actorId }
      : { ...trip, status: target, cancelledAt: at, cancelledBy: actor, cancelledById: actorId };
  }
  return { ...state, version, emitted: state.emitted.map(item => item.number === trip.number ? updated : item) };
}
