import { describe, expect, it } from "vitest";
import {
  applyLivre, initialLivre, isLivreScenario, materialCatalog, outstandingTool,
  remainingQty, shippedQty, toolCatalog, type LivreCommand, type LivreState,
} from "./livre-model";

const at = "2026-12-12T11:00:00.000Z";
const receiveAt = "2026-12-12T14:00:00.000Z";
const change = (state: LivreState, cmd: LivreCommand) => applyLivre(state, cmd, "Conferente HML", at, "auth-1");
const cargo = {
  kind: "reserve" as const, volumes: 1, items: [{ id: "frame", qty: 1 }],
  tools: [{ choice: "Carrinho de transporte", qty: 1 }, { choice: "Ventosa", qty: 2 }],
};
const balance = (state: LivreState, id: string) => remainingQty(state, state.materials.find(material => material.id === id)!);

describe("romaneio livre de homologação", () => {
  it("aceita exclusivamente os novos cenários", () => {
    for (const id of ["tablet-avulsos", "ensaio-avulsos"]) expect(isLivreScenario(id)).toBe(true);
    for (const id of ["tablet", "ensaio", "tablet-complementos", "main", null, {}]) expect(isLivreScenario(id)).toBe(false);
  });

  it("cobre as categorias de conferência, distinguindo material e ferramenta", () => {
    expect(materialCatalog).toHaveLength(10);
    expect(toolCatalog).toContain("Carrinho de transporte");
    expect(materialCatalog).not.toContain("Carrinho de transporte");
    const state = initialLivre();
    expect(state.materials.map(({ planned }) => planned)).toEqual([1, 2, null]);
  });

  it("reserva marco, carrinho e duas ventosas e só movimenta ao confirmar a saída", () => {
    const reserved = change(initialLivre(), cargo);
    expect(shippedQty(reserved, "frame")).toBe(0);
    expect(outstandingTool(reserved.emitted[0], "Ventosa")).toBe(0);
    const sent = change(reserved, { kind: "depart", number: 1 });
    expect(sent.emitted[0].items).toEqual([{ id: "frame", name: "Marco", scope: "piece", qty: 1 }]);
    expect(sent.emitted[0].pending.map(({ qty }) => qty)).toEqual([2, null]);
    expect([balance(sent, "frame"), balance(sent, "leaves"), balance(sent, "trim")]).toEqual([0, 2, null]);
    expect(sent.emitted[0].departedById).toBe("auth-1");
    expect(outstandingTool(sent.emitted[0], "Ventosa")).toBe(2);
    expect(change(sent, { kind: "depart", number: 1 })).toBe(sent);
  });

  it("preserva nomes informados, unidades destinadas à obra e devolução parcial só no controle interno", () => {
    const material = change(initialLivre(), { kind: "addMaterial", scope: "room", choice: "other", name: "  Guia   lateral ", qty: 3 });
    const id = material.materials.at(-1)!.id;
    const reserved = change(material, {
      kind: "reserve", volumes: 2, observations: " Manusear com cuidado. ", items: [{ id, qty: 2 }],
      tools: [{ choice: "other", name: " Cavalete  dobrável ", qty: 2 }],
    });
    const sent = change(reserved, { kind: "depart", number: 1 });
    const returned = applyLivre(sent, { kind: "return", number: 1, name: "Cavalete dobrável", qty: 1 }, "Produção HML", receiveAt, "auth-2");
    const trip = returned.emitted[0];
    expect(trip.items).toEqual([{ id, name: "Guia lateral", scope: "room", qty: 2 }]);
    expect(trip.tools).toEqual([{ name: "Cavalete dobrável", qty: 2 }]);
    expect(trip.pending).toContainEqual({ id, name: "Guia lateral", scope: "room", qty: 1 });
    expect(trip).toMatchObject({ volumes: 2, observations: "Manusear com cuidado." });
    expect(trip.returns).toEqual([{ name: "Cavalete dobrável", qty: 1, actor: "Produção HML", at: receiveAt, actorId: "auth-2" }]);
    expect(outstandingTool(trip, "Cavalete dobrável")).toBe(1);
    expect(returned.version).toBe(4);
    expect(() => change(returned, { kind: "return", number: 1, name: "Cavalete dobrável", qty: 2 })).toThrow();
    const finished = change(returned, { kind: "return", number: 1, name: "Cavalete dobrável", qty: 1 });
    expect(outstandingTool(finished.emitted[0], "Cavalete dobrável")).toBe(0);
    expect(() => change(finished, { kind: "return", number: 1, name: "Cavalete dobrável", qty: 1 })).toThrow();
  });

  it("salva saldo e nome no romaneio original mesmo após revisão da composição", () => {
    const sent = change(change(initialLivre(), cargo), { kind: "depart", number: 1 });
    const updated = change(sent, { kind: "plan", id: "trim", qty: 4 });
    const more = change(updated, { kind: "addMaterial", choice: "Motor", scope: "work", qty: 1 });
    const next = change(more, { kind: "reserve", items: [{ id: "trim", qty: 3 }], tools: [], volumes: 0 });
    expect(next.emitted[0].pending).toContainEqual({ id: "trim", name: "Arremates", qty: null, scope: "piece" });
    expect(next.emitted[0].pending.some(item => item.name === "Motor")).toBe(false);
    expect(next.emitted[1].pending).toContainEqual({ id: "trim", name: "Arremates", qty: 1, scope: "piece" });
    expect(next.emitted[1].number).toBe(2);
  });

  it("dispensa a sugestão a confirmar sem prejudicar as demais pendências", () => {
    const first = initialLivre();
    const revised = change(first, { kind: "plan", id: "trim", qty: 0 });
    expect(balance(revised, "trim")).toBe(0);
    expect(balance(first, "trim")).toBeNull();
    expect(change(revised, { kind: "plan", id: "trim", qty: 0 })).toBe(revised);
    expect(change(revised, cargo).emitted[0].pending.map(item => item.id)).toEqual(["leaves"]);
  });

  it("impede alterações na reserva até cancelamento e não movimenta os equipamentos cancelados", () => {
    const reserved = change(initialLivre(), cargo);
    expect(() => change(reserved, cargo)).toThrow();
    expect(() => change(reserved, { kind: "plan", id: "frame", qty: 2 })).toThrow();
    expect(() => change(reserved, { kind: "addMaterial", choice: "Motor", scope: "piece", qty: 1 })).toThrow();
    const cancelled = change(reserved, { kind: "cancel", number: 1 });
    expect(change(cancelled, { kind: "cancel", number: 1 })).toBe(cancelled);
    expect(() => change(cancelled, { kind: "depart", number: 1 })).toThrow();
    expect(() => change(cancelled, { kind: "return", number: 1, name: "Ventosa", qty: 1 })).toThrow();
    const second = change(cancelled, cargo);
    expect(second.emitted[1].number).toBe(2);
    expect(balance(cancelled, "frame")).toBe(1);
    expect(outstandingTool(cancelled.emitted[0], "Ventosa")).toBe(0);
  });

  it("mantém balanços de viagens diferentes independentes", () => {
    const first = change(change(initialLivre(), cargo), { kind: "depart", number: 1 });
    const other = change(change(first, { ...cargo, items: [], tools: [{ choice: "Ventosa", qty: 1 }] }), { kind: "depart", number: 2 });
    const returned = change(other, { kind: "return", number: 2, name: "Ventosa", qty: 1 });
    expect(outstandingTool(returned.emitted[0], "Ventosa")).toBe(2);
    expect(outstandingTool(returned.emitted[1], "Ventosa")).toBe(0);
  });

  it("não autoriza remessa de material indefinido, repetido ou acima do saldo", () => {
    for (const items of [
      [{ id: "trim", qty: 1 }], [{ id: "frame", qty: 2 }], [{ id: "frame", qty: 1 }, { id: "frame", qty: 1 }],
      [{ id: "absent", qty: 1 }], [{ id: "frame", qty: 0 }], [{ id: "frame", qty: 0.5 }],
    ]) expect(() => change(initialLivre(), { ...cargo, items })).toThrow();
    const sent = change(change(initialLivre(), cargo), { kind: "depart", number: 1 });
    for (const qty of [null, 0]) expect(() => change(sent, { kind: "plan", id: "frame", qty })).toThrow();
    expect(() => change(sent, cargo)).toThrow();
  });

  it("impede repetição de material no mesmo destino e de equipamento na mesma carga", () => {
    const first = initialLivre();
    expect(() => change(first, { kind: "addMaterial", choice: "Marcos", scope: "piece", qty: 1 })).toThrow();
    expect(() => change(first, { ...cargo, tools: [{ choice: "Ventosa", qty: 1 }, { choice: "other", name: "ventósa", qty: 1 }] })).toThrow();
    const room = change(first, { kind: "addMaterial", choice: "Arremates", scope: "room", qty: 3 });
    expect(room.materials.at(-1)).toMatchObject({ name: "Arremates", scope: "room", planned: 3 });
  });

  it.each(["", "   ", "Outro item", "Outro equipamento", "X".repeat(61), "Nome\nilegível", "\u200B"])("rejeita nome livre inválido nos dois fluxos (%j)", name => {
    expect(() => change(initialLivre(), { kind: "addMaterial", choice: "other", name, scope: "piece", qty: 1 })).toThrow();
    expect(() => change(initialLivre(), { ...cargo, tools: [{ choice: "other", name, qty: 1 }] })).toThrow();
  });

  it.each([
    null, {}, { kind: "reserve", tools: [], items: [], volumes: 0 },
    { ...cargo, tools: [null] }, { ...cargo, items: [null] }, { ...cargo, tools: {} },
    { ...cargo, volumes: -1 }, { ...cargo, volumes: "1" }, { ...cargo, observations: 42 },
    { kind: "addMaterial", scope: "__proto__", choice: "Motor", qty: 1 },
    { kind: "addMaterial", scope: "piece", choice: "inventada", qty: 1 },
    { kind: "addMaterial", scope: "piece", choice: "Motor", qty: NaN },
    { kind: "return", number: Number.MAX_VALUE, qty: 1, name: "Corda" },
  ])("recusa comando malformado (%j)", cmd => {
    expect(() => change(initialLivre(), cmd as LivreCommand)).toThrow();
  });
});
