import { describe, expect, it } from "vitest";
import { exemplo } from "./exemplo";
import { aplicar, fabrica, itensParaRetorno, lembrete, paraEmbarcar, podeConcluirEntregas, saldo, situacaoViagem, volumesParada, type Acao, type DadosRetorno, type Estado } from "./modelo";
const s0 = () => exemplo();
const bal = (s: Estado, id: string) => saldo(s, lembrete(s, id));
function partir(s: Estado, viagem = 1) {
  const v = s.viagens.find(v => v.id === viagem)!;
  return aplicar(s, {
    tipo: "partir",
    viagem,
    conferidos: paraEmbarcar(s, v).map(i => i.id)
  });
}
function nova(s: Estado) {
  return aplicar(s, {
    tipo: "nova",
    viagem: 0,
    dados: s.viagens[0]
  });
}
const reservar = (s: Estado, viagem: number, id: string, quantidade: number | null) =>
  aplicar(s, { tipo: "reservar", viagem, id, quantidade, local: "", volumes: 0, linha: "" });
function retorno(s: Estado, viagem: number, itens: DadosRetorno["itens"], outros?: Partial<DadosRetorno>) {
  return aplicar(s, { tipo: "receber", viagem, dados: { itens, avulso: null, observacao: "", ...outros } });
}
const recolher = (quantidade: number, faltaBuscar = false) => ({ id: "l2", quantidade, faltaBuscar });
describe("Montagem da carga em homologação", () => {
  const concluir = { tipo: "concluir", viagem: 1 } as const;
  it("conclui uma viagem de entregas após a saída, sem criar retorno nem alterar paradas ou saldos", () => {
    let s = aplicar(s0(), { tipo: "tirarParada", viagem: 1, local: "Pintura Aurora" });
    expect(() => aplicar(s, concluir)).toThrow();
    s = partir(s);
    const instante = "2026-12-18T14:00:00Z";
    const final = aplicar(s, concluir, instante);
    expect(final.viagens[0]).toEqual({ ...s.viagens[0], fase: "concluida", concluidaEm: instante });
    expect(situacaoViagem(final.viagens[0])).toBe("Concluída");
    expect(bal(final, "l1")).toEqual(bal(s, "l1"));
    expect(() => aplicar(final, concluir)).toThrow();
    expect(() => retorno(final, 1, [], { observacao: "Repetição" })).toThrow();
  });
  it("reconhece entregas só com romaneios e só com itens avulsos nas viagens já em rota", () => {
    const s = partir(s0());
    const v = s.viagens[0];
    const [obraComRomaneios, obraComAvulsos] = v.paradas;
    expect(podeConcluirEntregas(s, { ...v, paradas: [{ ...obraComRomaneios, reservas: [] }] })).toBe(true);
    expect(podeConcluirEntregas(s, { ...v, paradas: [obraComAvulsos] })).toBe(true);
    expect(podeConcluirEntregas(s, { ...v, paradas: [] })).toBe(false);
  });
  it("exige o fluxo de retorno para coletas e tarefas, inclusive quando uma reserva antiga já foi conferida", () => {
    const s = partir(s0());
    expect(() => aplicar(s, concluir)).toThrow();
    const reserva = s.viagens[0].paradas.flatMap(p => p.reservas).find(r => r.id === "l2")!;
    reserva.feito = reserva.recebido = 1;
    expect(itensParaRetorno(s, s.viagens[0])).toHaveLength(0);
    expect(() => aplicar(s, concluir)).toThrow();
    reserva.id = "l6";
    expect(() => aplicar(s, concluir)).toThrow();
  });
  it("agrupa dois romaneios na primeira parada e não duplica os kits nem conta a coleta na saída", () => {
    const s = s0(),
      v = s.viagens[0];
    expect(v.paradas.map(p => p.local)).toEqual(["Residencial Ipê", "Casa Horizonte", "Pintura Aurora"]);
    expect(v.paradas[0].romaneios).toHaveLength(2);
    expect(v.paradas.map(p => volumesParada(s, p))).toEqual([4, 1, 1]);
    expect(paraEmbarcar(s, v)).toHaveLength(4);
    expect(bal(s, "l1")).toMatchObject({
      livre: 2,
      feito: 0,
      reservado: 2
    });
    expect(s.locais.find(l => l.nome === "Casa Horizonte")?.encerrada).toBe(true);
  });
  it("mantém saldo da obra encerrada e só baixa material depois da saída", () => {
    let s = nova(s0());
    const a = {
      tipo: "reservar",
      viagem: 2,
      id: "l1",
      local: "",
      quantidade: 2,
      volumes: 1,
      linha: ""
    } as const;
    s = aplicar(s, a);
    expect(bal(s, "l1")).toMatchObject({
      livre: 0,
      reservado: 4,
      feito: 0
    });
    expect(() => aplicar(s, a)).toThrow();
    const original = s;
    expect(() => aplicar(s, {
      tipo: "partir",
      viagem: 1,
      conferidos: []
    })).toThrow();
    expect(s).toBe(original);
    s = partir(s);
    expect(bal(s, "l1")).toMatchObject({
      livre: 0,
      reservado: 2,
      feito: 2
    });
    expect(() => partir(s)).toThrow();
    s = partir(s, 2);
    expect(bal(s, "l1").feito).toBe(4);
  });
  it("reserva a coleta sem previsão em uma única viagem e registra a quantidade apenas na volta", () => {
    let s = nova(s0());
    expect(bal(s, "l2")).toMatchObject({ livre: null, feito: 0, disponivel: false, concluido: false });
    expect(() => reservar(s, 2, "l2", null)).toThrow();
    expect(() => retorno(s, 1, [recolher(3)])).toThrow();
    s = partir(s);
    expect(s.viagens[0].saidaEm).toBeTruthy();
    expect(s.viagens[0].paradas.every(p => !p.visitada)).toBe(true);
    expect(situacaoViagem(s.viagens[0])).toBe("Saída registrada");
    s = retorno(s, 1, [recolher(3)]);
    expect(bal(s, "l2")).toMatchObject({ feito: 3, disponivel: false, concluido: true });
    expect(situacaoViagem(s.viagens[0])).toBe("Retorno registrado");
    expect(() => retorno(s, 1, [recolher(3)])).toThrow();
  });
  it("deixa uma coleta sem previsão pendente após retorno parcial ou zero, até a próxima carga", () => {
    let s = nova(partir(s0()));
    s = retorno(s, 1, [recolher(4, true)]);
    expect(bal(s, "l2")).toMatchObject({ feito: 4, disponivel: true, livre: null });
    s = partir(reservar(s, 2, "l2", null), 2);
    expect(bal(s, "l2").disponivel).toBe(false);
    s = retorno(s, 2, [recolher(0)]);
    expect(bal(s, "l2")).toMatchObject({ feito: 4, disponivel: true, concluido: false });
    s = nova(s);
    s = partir(reservar(s, 3, "l2", null), 3);
    s = retorno(s, 3, [recolher(2)]);
    expect(bal(s, "l2")).toMatchObject({ feito: 6, disponivel: false, concluido: true });
  });
  it("mantém o saldo de uma previsão conhecida e aceita a contagem física acima da estimativa", () => {
    let s = s0();
    lembrete(s, "l2").quantidade = 6;
    s.viagens[0].paradas[2].reservas.find(r => r.id === "l2")!.quantidade = 6;
    s = retorno(partir(s), 1, [recolher(4)]);
    expect(bal(s, "l2")).toMatchObject({ feito: 4, reservado: 0, livre: 2 });
    s = partir(reservar(nova(s), 2, "l2", null), 2);
    expect(bal(s, "l2")).toMatchObject({ livre: 0, reservado: 2 });
    s = retorno(s, 2, [recolher(3)]);
    expect(bal(s, "l2")).toMatchObject({ feito: 7, livre: 0, concluido: true });
  });
  it("conserva a retirada e o recebimento parcial feitos em roteiros anteriores", () => {
    let s = partir(s0());
    lembrete(s, "l2").quantidade = 6;
    const parada = s.viagens[0].paradas[2];
    parada.visitada = true;
    Object.assign(parada.reservas.find(r => r.id === "l2")!, { quantidade: 6, feito: 4, recebido: 2 });
    expect(() => retorno(s, 1, [recolher(3)])).toThrow();
    s = retorno(s, 1, [recolher(1)]);
    expect(itensParaRetorno(s, s.viagens[0])).toHaveLength(1);
    s = retorno(s, 1, [recolher(1)]);
    expect(bal(s, "l2")).toMatchObject({ feito: 4, livre: 2 });
    expect(itensParaRetorno(s, s.viagens[0])).toHaveLength(0);
  });
  it("permite só saída e registra depois um material que voltou, mesmo fora do roteiro", () => {
    let s = aplicar(s0(), { tipo: "tirarParada", viagem: 1, local: "Pintura Aurora" });
    s = partir(s);
    expect(s.viagens[0].retornos).toBeUndefined();
    expect(itensParaRetorno(s, s.viagens[0])).toHaveLength(0);
    expect(() => retorno(s, 1, [])).toThrow();
    const avulso = { nome: "Ventosa", quantidade: 1, unidade: "un." };
    s = retorno(s, 1, [], { avulso });
    expect(s.viagens[0].retornos?.[0].avulso).toEqual(avulso);
    expect(s.viagens[0].paradas.every(p => !p.visitada)).toBe(true);
  });
  it("deixar uma coleta em branco mantém a reserva, com atomicidade para contagens inválidas ou repetidas", () => {
    let s = partir(s0());
    s = retorno(s, 1, [], { observacao: "Voltou uma via; a pintura ainda está conferindo." });
    expect(bal(s, "l2")).toMatchObject({ feito: 0, disponivel: false, concluido: false });
    for (const n of [-1, 0.5, 100000]) expect(() => retorno(s, 1, [recolher(n)])).toThrow();
    expect(() => retorno(s, 1, [recolher(2), recolher(2)])).toThrow();
    expect(bal(s, "l2").feito).toBe(0);
  });
  it("aceita cadastro de coleta sem quantidade e exige quantidade para expedir uma entrega", () => {
    const s = s0();
    const a: Acao = { tipo: "lembrete", dados: { tipo: "coleta", nome: "Buscar pacotes", local: "Pintura",
      destino: fabrica, referencia: "", unidade: "volumes", quantidade: null } };
    const novo = aplicar(s, a);
    expect(bal(novo, novo.lembretes.at(-1)!.id).disponivel).toBe(true);
    expect(() => aplicar(s, { ...a, dados: { ...a.dados, tipo: "entrega" } })).toThrow();
    expect(() => reservar(nova(s0()), 2, "l1", null)).toThrow();
  });
  it("retira um romaneio e seus vínculos; pode ser reusado em outra carga", () => {
    let s = s0();
    expect(() => aplicar(s, {
      tipo: "rom",
      viagem: 1,
      doc: "HML-022"
    })).toThrow();
    s = aplicar(s, {
      tipo: "tirarRom",
      viagem: 1,
      doc: "HML-022"
    });
    expect(bal(s, "l4").livre).toBe(2);
    s = nova(s);
    s = aplicar(s, {
      tipo: "rom",
      viagem: 2,
      doc: "HML-022"
    });
    expect(() => aplicar(s, {
      tipo: "reservar",
      viagem: 2,
      id: "l4",
      local: "",
      quantidade: 1,
      volumes: 0,
      linha: "HML-021/J01M"
    })).toThrow();
    s = aplicar(s, {
      tipo: "reservar",
      viagem: 2,
      id: "l4",
      local: "",
      quantidade: 2,
      volumes: 0,
      linha: "HML-022/KIT"
    });
    expect(volumesParada(s, s.viagens[1].paradas[0])).toBe(2);
  });
  it("cadastra lembrete geral, escolhe a parada depois e adia a tarefa", () => {
    let s = s0();
    s = aplicar(s, {
      tipo: "lembrete",
      dados: {
        tipo: "tarefa",
        nome: "Conferir amostra",
        local: "",
        destino: "",
        referencia: "",
        quantidade: 1,
        unidade: "vez"
      }
    });
    const id = s.lembretes.at(-1)!.id;
    s = nova(s);
    s = aplicar(s, {
      tipo: "reservar",
      viagem: 2,
      id,
      local: "Laboratório de teste",
      quantidade: 1,
      volumes: 0,
      linha: ""
    });
    s = partir(s, 2);
    s = retorno(s, 2, [{ id, quantidade: 0, faltaBuscar: false }]);
    expect(bal(s, id)).toMatchObject({
      feito: 0,
      reservado: 0,
      livre: 1
    });
    expect(s.locais.at(-1)?.nome).toBe("Laboratório de teste");
  });
  it("inverte as paradas e libera as reservas ao retirar uma parada; rejeita uma parada vazia", () => {
    let s = s0();
    s = aplicar(s, {
      tipo: "mover",
      viagem: 1,
      local: "Pintura Aurora",
      passo: -1
    });
    expect(s.viagens[0].paradas[1].local).toBe("Pintura Aurora");
    s = aplicar(s, {
      tipo: "tirarParada",
      viagem: 1,
      local: "Pintura Aurora"
    });
    expect(bal(s, "l2")).toMatchObject({ livre: null, disponivel: true });
    s = aplicar(s, {
      tipo: "parada",
      viagem: 1,
      local: fabrica,
      classe: "Fábrica"
    });
    expect(() => partir(s)).toThrow();
  });
});
