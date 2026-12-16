import { describe, expect, it } from "vitest";
import { chaves, estimativasPiloto, impacto, moverLiberada, organizar, prever, sequenciaValida, somarTrabalho, type Quadro, type Ordem } from "./modelo";

function turno(): Quadro {
  return { ordem: [...chaves], revisao: 1, publicado: "2026-12-16T17:00:00Z", servicos: chaves.map(chave => ({
    chave, prodId: chave, etapaId: "montagem", etapaPecaId: chave, codigo: chave, quantidade: 1, obra: chave,
    contrato: chave, prod: "1", descricao: "", local: "", situacao: "liberada", bloqueio: null, minutosFeitos: 0,
  } satisfies Ordem)) };
}
describe("ordens de montagem", () => {
  it("compara a sequência publicada e duas propostas sem alterar a fila do operador", () => {
    const q = turno();
    expect(prever(q, q.ordem, estimativasPiloto)).toEqual({ ipe: 600, horizonte: 720, cedro: 900 });
    const primeiro = moverLiberada(q, "cedro", "ipe");
    expect(prever(q, primeiro, estimativasPiloto)).toEqual({ cedro: 600, ipe: 720, horizonte: 900 });
    const segundo = moverLiberada(q, "cedro", "horizonte");
    expect(prever(q, segundo, estimativasPiloto)).toEqual({ ipe: 600, cedro: 720, horizonte: 900 });
    expect(organizar(q).ativos.map(s => s.chave)).toEqual(chaves);
    expect(impacto(600, 720, 660).texto).toBe("Saída em risco");
    expect(impacto(900, 720, 780).texto).toBe("Saída recuperada");
    expect(impacto(720, 900, 960).texto).toBe("Menos folga");
  });
  it("preserva o trabalho iniciado, mostra o bloqueio separado e avança após a conclusão", () => {
    const q = turno();
    q.servicos[1].situacao = "em_andamento";
    q.servicos[0].situacao = "bloqueada";
    expect(organizar(q).ativos.map(s => s.chave)).toEqual(["horizonte","cedro"]);
    expect(moverLiberada(q,"cedro","horizonte")).toEqual(q.ordem);
    q.servicos[1].situacao = "concluida";
    expect(organizar(q).ativos.map(s => s.chave)).toEqual(["cedro"]);
    expect(prever(q,q.ordem,estimativasPiloto).ipe).toBeUndefined();
  });
  it("só admite permutações completas e respeita a pausa do turno", () => {
    expect(sequenciaValida(["ipe","cedro","horizonte"])).toBe(true);
    expect(sequenciaValida(["ipe","ipe","cedro"])).toBe(false);
    expect(sequenciaValida(["ipe","cedro"])).toBe(false);
    expect(somarTrabalho(12 * 60, 20)).toBe(13 * 60 + 20);
    expect(somarTrabalho(17 * 60, 15)).toBe(1440 + 8 * 60);
  });
});
