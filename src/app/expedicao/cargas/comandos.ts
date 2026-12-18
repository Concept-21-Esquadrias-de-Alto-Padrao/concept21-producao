import { z } from "zod";
const txt = z.string().trim().max(180);
const local = z.string().trim().max(220);
const id = z.number().int().min(0).max(2147483647);
const qtd = z.number().int().min(0).max(99999);
const dados = z.object({
  motorista: txt.min(1).max(80),
  veiculo: txt.min(1).max(80),
  dia: z.iso.date(),
  hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
});
const viagem = {
  viagem: id
};
const reserva = {
  ...viagem,
  local,
  id: txt
};
const numero = z.string().regex(/^ROM-\d{4}-\d{6}$/);
export const comando = z.discriminatedUnion("tipo", [z.object({
  tipo: z.enum(["nova", "editar"]),
  ...viagem,
  dados
}), z.object({
  tipo: z.literal("lembrete"),
  dados: z.object({
    tipo: z.enum(["entrega", "coleta", "tarefa"]),
    nome: txt.min(2).max(140),
    quantidade: qtd.min(1).nullable(),
    unidade: txt.min(1).max(24),
    local,
    destino: local,
    referencia: txt.max(120)
  })
}), z.object({
  tipo: z.enum(["rom", "tirarRom"]),
  ...viagem,
  doc: numero
}), z.object({
  tipo: z.literal("parada"),
  ...viagem,
  local,
  classe: z.enum(["Obra", "Fornecedor", "Fábrica", "Outro"])
}), z.object({
  tipo: z.literal("mover"),
  ...viagem,
  local,
  passo: z.union([z.literal(-1), z.literal(1)])
}), z.object({
  tipo: z.literal("tirarParada"),
  ...viagem,
  local
}), z.object({
  tipo: z.literal("reservar"),
  ...reserva,
  quantidade: qtd.min(1).nullable(),
  volumes: qtd,
  linha: txt
}), z.object({
  tipo: z.literal("soltar"),
  ...reserva
}), z.object({
  tipo: z.literal("partir"),
  ...viagem,
  conferidos: z.array(txt).max(10000)
}), z.object({
  tipo: z.literal("concluir"),
  ...viagem
}), z.object({
  tipo: z.literal("receber"),
  ...viagem,
  dados: z.object({
    itens: z.array(z.object({ id: txt.min(1), quantidade: qtd, faltaBuscar: z.boolean() })).max(10000),
    avulso: z.object({
      nome: txt.min(2).max(140),
      quantidade: qtd.min(1).nullable(),
      unidade: txt.min(1).max(24)
    }).nullable(),
    observacao: z.string().trim().max(400)
  })
})]);
