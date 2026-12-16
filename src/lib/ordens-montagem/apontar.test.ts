import { beforeEach, describe, expect, it, vi } from "vitest";
import { pointProductionPiecesAction } from "@/app/actions";
import { HttpError } from "@/lib/server-access";
import { apontarMontagem } from "./apontar";
import { chaves, organizar, type Ordem, type Quadro } from "./modelo";
import { acessoOperacao, lerQuadro } from "./servidor";

vi.mock("@/app/actions", () => ({ pointProductionPiecesAction: vi.fn() }));
vi.mock("./servidor", () => ({ acessoOperacao: vi.fn(), lerQuadro: vi.fn() }));
vi.mock("@/lib/server-access", () => ({ HttpError: class extends Error { constructor(public status: number) { super(); } } }));

function fila(): Quadro {
  return { ordem: [...chaves], revisao: 1, publicado: "", servicos: chaves.map(chave => ({
    chave, situacao: "liberada", etapaPecaId: "etapa-" + chave, codigo: chave, obra: chave,
  } as Ordem)) };
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(lerQuadro).mockResolvedValue(fila());
  vi.mocked(pointProductionPiecesAction).mockResolvedValue({ ok: true, message: "Registrado" });
});

describe("apontamento direto na ordem de serviço", () => {
  it("inicia a peça da ordem atual com a identificação informada no formulário", async () => {
    const dados = new FormData();
    dados.set("operator_registration", "operador de teste");
    dados.set("piece_stage_ids_json", '["outra-etapa"]');
    dados.set("stage_not_applicable", "on");
    const r = await apontarMontagem("ipe", "iniciar", dados);
    const form = vi.mocked(pointProductionPiecesAction).mock.calls[0][1];
    expect(r.tipo).toBe("registrado");
    expect(form.get("piece_stage_ids_json")).toBe('["etapa-ipe"]');
    expect(form.get("action_type")).toBe("iniciar");
    expect(form.get("operator_registration")).toBe("operador de teste");
    expect(form.has("stage_not_applicable")).toBe(false);
  });
  it("recusa a ordem que saiu do topo e a ação que já foi registrada", async () => {
    const q = fila();
    q.servicos[0].situacao = "em_andamento";
    vi.mocked(lerQuadro).mockResolvedValue(q);
    expect((await apontarMontagem("horizonte", "iniciar", new FormData())).tipo).toBe("rever");
    expect((await apontarMontagem("ipe", "iniciar", new FormData())).tipo).toBe("rever");
    expect(pointProductionPiecesAction).not.toHaveBeenCalled();
  });
  it("ao concluir, devolve a próxima ordem segundo a última sequência publicada", async () => {
    const antes = fila();
    antes.servicos[0].situacao = "em_andamento";
    const depois = fila();
    depois.servicos[0].situacao = "concluida";
    depois.ordem = ["ipe", "cedro", "horizonte"];
    vi.mocked(lerQuadro).mockResolvedValueOnce(antes).mockResolvedValueOnce(depois);
    const r = await apontarMontagem("ipe", "concluir", new FormData());
    expect(r.tipo).toBe("registrado");
    expect(organizar(r.quadro!).ativos[0].chave).toBe("cedro");
  });
  it("mantém pausa e retomada no mesmo serviço", async () => {
    const q = fila();
    q.servicos[0].situacao = "em_andamento";
    vi.mocked(lerQuadro).mockResolvedValue(q);
    const form = new FormData();
    form.set("pointing_reason_id", "motivo");
    expect((await apontarMontagem("ipe", "pausar", form)).tipo).toBe("registrado");
    expect(vi.mocked(pointProductionPiecesAction).mock.calls[0][1].get("pointing_reason_id")).toBe("motivo");
    q.servicos[0].situacao = "pausada";
    expect((await apontarMontagem("ipe", "retomar", form)).tipo).toBe("registrado");
  });
  it("respeita as permissões e a identificação do apontamento nativo", async () => {
    vi.mocked(acessoOperacao).mockRejectedValueOnce(new HttpError(403, "Sem acesso"));
    expect((await apontarMontagem("ipe", "iniciar", new FormData())).tipo).toBe("erro");
    expect(pointProductionPiecesAction).not.toHaveBeenCalled();
    vi.mocked(pointProductionPiecesAction).mockResolvedValue({ ok: false, message: "Matrícula ou senha inválida." });
    expect(await apontarMontagem("ipe", "iniciar", new FormData())).toEqual({ tipo: "erro", mensagem: "Matrícula ou senha inválida." });
  });
  it("confirma uma gravação mesmo se a releitura seguinte falhar", async () => {
    vi.mocked(lerQuadro).mockResolvedValueOnce(fila()).mockRejectedValueOnce(new Error("Leitura indisponível"));
    const r = await apontarMontagem("ipe", "iniciar", new FormData());
    expect(r.tipo).toBe("registrado");
    expect(r.quadro).toBeUndefined();
    expect(pointProductionPiecesAction).toHaveBeenCalledTimes(1);
  });
});
