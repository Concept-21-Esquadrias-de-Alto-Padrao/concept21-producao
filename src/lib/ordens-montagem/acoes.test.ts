import { beforeEach, describe, expect, it, vi } from "vitest";
import { publicarSequencia } from "./acoes";
import { assinatura, chaves, type Quadro } from "./modelo";
import { acessoPlanejamento, lerQuadro } from "./servidor";
import { HttpError } from "@/lib/server-access";

vi.mock("./servidor", () => ({ acessoPlanejamento: vi.fn(), acessoOperacao: vi.fn(), lerQuadro: vi.fn() }));
vi.mock("@/lib/server-access", () => ({ HttpError: class extends Error { constructor(public status: number, message: string) { super(message); } } }));
const inserir = vi.fn();
const ordem = ["ipe", "cedro", "horizonte"];
const q = { ordem: [...chaves], revisao: 1, publicado: "", servicos: chaves.map(chave => ({ chave, situacao:"liberada" })) } as Quadro;
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(acessoPlanejamento).mockResolvedValue({ profile:{ id: "gestor", company_id:"empresa" }, admin:{ from:() => ({ insert: inserir }) } } as unknown as Awaited<ReturnType<typeof acessoPlanejamento>>);
  vi.mocked(lerQuadro).mockResolvedValue(q);
  inserir.mockReturnValue({select:() => ({ single: async () => ({data:{published_at:"2026-12-16T18:00:00Z"},error:null}) })});
});
describe("publicação da sequência", () => {
  it("revalida o perfil e mantém um operador sem acesso à publicação", async () => {
    vi.mocked(acessoPlanejamento).mockRejectedValue(new HttpError(403, "Sem acesso"));
    expect((await publicarSequencia(1,ordem,assinatura(q))).ok).toBe(false);
    expect(inserir).not.toHaveBeenCalled();
  });
  it("grava uma revisão com o responsável e a empresa somente na confirmação", async () => {
    const r = await publicarSequencia(1,ordem,assinatura(q));
    expect(r.quadro?.ordem).toEqual(ordem);
    expect(inserir).toHaveBeenCalledWith({company_id:"empresa",revision:2,job_keys:ordem,published_by:"gestor"});
  });
  it("rejeita posição duplicada, fila desatualizada e mudança no apontamento", async () => {
    for (const r of [await publicarSequencia(0,ordem,assinatura(q)),await publicarSequencia(1,["ipe","ipe","cedro"],assinatura(q)),await publicarSequencia(1,ordem,"antiga")]) expect(r.ok).toBe(false);
    expect(inserir).not.toHaveBeenCalled();
  });
  it("devolve a fila vigente quando outra pessoa confirma ao mesmo tempo", async () => {
    inserir.mockReturnValue({select:() => ({single:async () => ({error:{code:"23505"}})})});
    const r = await publicarSequencia(1,ordem,assinatura(q));
    expect(r.ok).toBe(false);
    expect(r.quadro).toEqual(q);
  });
});
