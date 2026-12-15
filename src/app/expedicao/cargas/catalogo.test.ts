import { describe, it, expect } from "vitest";
import { aplicar, disponivel, volumesParada, type Estado } from "../montar-carga/modelo";
import { doRegistro, estadoVazio, paraSalvar, type Registro } from "./catalogo";
import { comando } from "./comandos";
const registro: Registro = {
  id: "b",
  number: "ROM-2026-000010",
  prod_id: "p",
  work_name: "Edifício",
  contract_number: "T-1",
  prod_number: "1",
  total_volumes: 1,
  situation: "reservado",
  has_copy: true,
  lines: [{
    pieceCode: "J01",
    quantity: 1,
    volumes: 1,
    materials: [{
      label: "Marco",
      quantity: 1,
      volumes: 1
    }, {
      label: "Kit",
      quantity: 2,
      sharedWith: "Marco"
    }]
  }],
  extras: []
};
function nova(situacao: Registro["situation"] = "reservado"): Estado {
  return aplicar({
    ...estadoVazio(),
    documentos: [doRegistro({
      ...registro,
      situation: situacao
    })]
  }, {
    tipo: "nova",
    viagem: 0,
    dados: {
      motorista: "Motorista",
      veiculo: "V01",
      dia: "2026-12-15",
      hora: "08:00"
    }
  });
}
describe("romaneios emitidos nas cargas compartilhadas", () => {
  it("carrega o total da emissão e inclui as peças que compartilham o mesmo volume", () => {
    let s = aplicar(nova(), {
      tipo: "rom",
      viagem: 1,
      doc: registro.number
    });
    expect(s.viagens[0].paradas[0].local).toBe("Edifício · T-1");
    s = aplicar(s, {
      tipo: "lembrete",
      dados: {
        tipo: "entrega",
        nome: "Kit",
        quantidade: 2,
        unidade: "un.",
        local: "",
        destino: "",
        referencia: ""
      }
    });
    s = aplicar(s, {
      tipo: "reservar",
      viagem: 1,
      id: "l1",
      quantidade: 2,
      local: "Edifício · T-1",
      linha: registro.number + "/0-1",
      volumes: 0
    });
    expect(volumesParada(s, s.viagens[0].paradas[0])).toBe(1);
    expect(paraSalvar(s)).not.toHaveProperty("documentos");
  });
  it("recusa documentos já expedidos, cancelados, incompletos e os da antiga demonstração", () => {
    for (const status of ["expedido", "cancelado", "indisponivel"] as const) expect(() => aplicar(nova(status), {
      tipo: "rom",
      viagem: 1,
      doc: registro.number
    })).toThrow();
    expect(disponivel(doRegistro({
      ...registro,
      has_copy: false
    }))).toBeFalsy();
    expect(() => aplicar(nova(), {
      tipo: "rom",
      viagem: 1,
      doc: "HML-021"
    })).toThrow();
    expect(comando.safeParse({
      tipo: "reiniciar"
    }).success).toBe(false);
  });
  it("aceita coletas sem previsão e recebe no retorno com o mesmo comando usado pela equipe", () => {
    expect(comando.safeParse({ tipo: "lembrete", dados: { tipo: "coleta", nome: "Perfis",
      local: "Pintura", destino: "Fábrica", referencia: "", unidade: "volumes", quantidade: null } }).success).toBe(true);
    expect(comando.safeParse({ tipo: "reservar", viagem: 2, local: "Pintura", id: "l2",
      quantidade: null, linha: "", volumes: 0 }).success).toBe(true);
    expect(comando.safeParse({ tipo: "receber", viagem: 2, dados: {
      itens: [{ id: "l2", quantidade: 4, faltaBuscar: false }], avulso: null, observacao: "" } }).success).toBe(true);
    expect(comando.safeParse({ tipo: "visitar", viagem: 2, local: "Pintura", contagens: {} }).success).toBe(false);
  });
  it("permite desassociar romaneio cancelado depois de montar a carga", () => {
    const s = aplicar(nova(), {
      tipo: "rom",
      viagem: 1,
      doc: registro.number
    });
    s.documentos![0].situacao = "cancelado";
    expect(aplicar(s, {
      tipo: "tirarRom",
      viagem: 1,
      doc: registro.number
    }).viagens[0].paradas[0].romaneios).toEqual([]);
  });
});
