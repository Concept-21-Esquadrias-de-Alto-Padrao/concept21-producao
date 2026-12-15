import { describe, expect, it } from "vitest";
import { exemplo } from "./exemplo";
import { aplicar, fabrica, lembrete, paraEmbarcar, saldo, volumesParada, type Estado } from "./modelo";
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
describe("Montagem da carga em homologação", () => {
  it("agrupa dois romaneios na primeira parada e não duplica os kits nem conta a coleta na saída", () => {
    const s = s0(),
      v = s.viagens[0];
    expect(v.paradas.map(p => p.local)).toEqual(["Residencial Ipê", "Casa Horizonte", "Pintura Aurora"]);
    expect(v.paradas[0].romaneios).toHaveLength(2);
    expect(v.paradas.map(p => volumesParada(s, p))).toEqual([4, 1, 1]);
    expect(paraEmbarcar(s, v)).toHaveLength(4);
    expect(bal(s, "l1")).toEqual({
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
    expect(bal(s, "l1")).toEqual({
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
    expect(bal(s, "l1")).toEqual({
      livre: 0,
      reservado: 2,
      feito: 2
    });
    expect(() => partir(s)).toThrow();
    s = partir(s, 2);
    expect(bal(s, "l1").feito).toBe(4);
  });
  it("coleta quatro dos seis, libera os outros dois e confirma recebimento em duas parcelas", () => {
    let s = partir(s0());
    expect(bal(s, "l2").feito).toBe(0);
    for (const local of ["Residencial Ipê", "Casa Horizonte"]) s = aplicar(s, {
      tipo: "visitar",
      viagem: 1,
      local,
      contagens: {}
    });
    const a = {
      tipo: "visitar",
      viagem: 1,
      local: "Pintura Aurora",
      contagens: {
        l2: 4
      }
    } as const;
    s = aplicar(s, a);
    expect(bal(s, "l2")).toEqual({
      feito: 4,
      reservado: 0,
      livre: 2
    });
    expect(() => aplicar(s, a)).toThrow();
    const rec = {
      tipo: "receber",
      viagem: 1,
      local: "Pintura Aurora",
      id: "l2",
      quantidade: 2
    } as const;
    expect(() => aplicar(s, {
      tipo: "concluir",
      viagem: 1
    })).toThrow();
    s = aplicar(s, rec);
    expect(() => aplicar(s, {
      ...rec,
      quantidade: 3
    })).toThrow();
    s = aplicar(s, rec);
    expect(() => aplicar(s, rec)).toThrow();
    s = aplicar(s, {
      tipo: "concluir",
      viagem: 1
    });
    expect(s.viagens[0].fase).toBe("concluida");
    s = nova(s);
    s = aplicar(s, {
      tipo: "reservar",
      viagem: 2,
      id: "l2",
      local: "",
      quantidade: 2,
      volumes: 0,
      linha: ""
    });
    s = partir(s, 2);
    expect(paraEmbarcar(s, s.viagens[1])).toEqual([]);
    expect(bal(s, "l2").reservado).toBe(2);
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
    s = aplicar(s, {
      tipo: "visitar",
      viagem: 2,
      local: "Laboratório de teste",
      contagens: {
        [id]: 0
      }
    });
    expect(bal(s, id)).toEqual({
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
    expect(bal(s, "l2").livre).toBe(6);
    s = aplicar(s, {
      tipo: "parada",
      viagem: 1,
      local: fabrica,
      classe: "Fábrica"
    });
    expect(() => partir(s)).toThrow();
  });
});
