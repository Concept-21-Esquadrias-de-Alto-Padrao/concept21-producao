import { aplicar, fabrica, type Estado, type Lembrete } from "./modelo";
export function exemplo(): Estado {
  const itens: Lembrete[] = [{
    id: "l1",
    tipo: "entrega",
    nome: "Arremates do quarto",
    quantidade: 4,
    unidade: "un.",
    local: "Casa Horizonte",
    destino: "",
    referencia: "Obra finalizada · complemento"
  }, {
    id: "l2",
    tipo: "coleta",
    nome: "Perfis pintados preto fosco",
    quantidade: null,
    unidade: "fardos",
    local: "Pintura Aurora",
    destino: fabrica,
    referencia: "Pedido de pintura 018"
  }, {
    id: "l3",
    tipo: "entrega",
    nome: "Perfis brutos para pintura",
    quantidade: 1,
    unidade: "fardo",
    local: "Pintura Aurora",
    destino: "",
    referencia: "Pedido de pintura 021"
  }, {
    id: "l4",
    tipo: "entrega",
    nome: "Kits de fixação",
    quantidade: 2,
    unidade: "kits",
    local: "Residencial Ipê",
    destino: "",
    referencia: "PROD 2"
  }, {
    id: "l5",
    tipo: "coleta",
    nome: "Buscar ventosas na obra",
    quantidade: 2,
    unidade: "un.",
    local: "Casa do Cedro",
    destino: fabrica,
    referencia: "Equipamentos de apoio"
  }, {
    id: "l6",
    tipo: "tarefa",
    nome: "Avisar a portaria antes da chegada",
    quantidade: 1,
    unidade: "vez",
    local: "",
    destino: "",
    referencia: ""
  }];
  let s: Estado = {
    versao: 1,
    locais: [{
      nome: fabrica,
      tipo: "Fábrica"
    }, {
      nome: "Residencial Ipê",
      endereco: "Rua dos Ipês, 120 · portaria de serviço",
      tipo: "Obra"
    }, {
      nome: "Casa Horizonte",
      endereco: "Alameda Horizonte, quadra 4, lote 8",
      tipo: "Obra",
      encerrada: true
    }, {
      nome: "Pintura Aurora",
      endereco: "Rua das Oficinas, 50 · galpão 2",
      tipo: "Fornecedor"
    }, {
      nome: "Casa do Cedro",
      tipo: "Obra"
    }],
    lembretes: itens,
    viagens: []
  };
  s = aplicar(s, {
    tipo: "nova",
    viagem: 0,
    dados: {
      motorista: "Motorista de teste",
      veiculo: "Caminhão leve 02",
      dia: "2026-12-15",
      hora: "08:00"
    }
  });
  for (const doc of ["HML-021", "HML-022"]) s = aplicar(s, {
    tipo: "rom",
    viagem: 1,
    doc
  });
  for (const [id, qtd, vol, linha] of [["l4", 2, 0, "HML-022/KIT"], ["l1", 2, 1, ""], ["l3", 1, 1, ""], ["l2", null, 0, ""]] as const) s = aplicar(s, {
    tipo: "reservar",
    viagem: 1,
    id,
    local: "",
    quantidade: qtd,
    volumes: vol,
    linha
  });
  return s;
}
