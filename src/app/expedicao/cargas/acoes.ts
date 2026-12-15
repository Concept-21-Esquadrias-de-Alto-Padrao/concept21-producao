"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { aplicar, type Acao } from "../montar-carga/modelo";
import { acessoCargas, lerCarga } from "./servidor";
import { comando } from "./comandos";
import { paraSalvar, type SessaoCarga } from "./catalogo";
export async function atualizarCargas() {
  const ctx = await acessoCargas();
  return (await lerCarga(ctx)).sessao;
}
export async function registrarCarga(revisao: number, pedido: string, entrada: Acao): Promise<{
  sessao?: SessaoCarga;
  erro?: string;
}> {
  const valida = comando.safeParse(entrada);
  if (!valida.success || !z.uuid().safeParse(pedido).success || !Number.isSafeInteger(revisao) || revisao < 0) return {
    erro: "Confira os dados da carga."
  };
  const a = valida.data;
  const ctx = await acessoCargas(["partir", "visitar", "receber", "concluir"].includes(a.tipo));
  const {
    sessao,
    ultimoPedido
  } = await lerCarga(ctx);
  if (ultimoPedido === pedido) return {
    sessao
  };
  const conflito = "Outra sessão atualizou as cargas. Confira os dados antes de repetir a ação.";
  if (sessao.revisao !== revisao) return {
    sessao,
    erro: conflito
  };
  let novo;
  try {
    novo = aplicar(sessao.estado, a);
  } catch (e) {
    return {
      sessao,
      erro: e instanceof Error ? e.message : "Operação inválida."
    };
  }
  const {
    error
  } = await ctx.admin.rpc("production_hml_load_commit", {
    p_actor: ctx.profile.id,
    p_revision: revisao,
    p_request: pedido,
    p_kind: a.tipo,
    p_trip: "viagem" in a ? a.tipo === "nova" ? novo.viagens.at(-1)?.id : a.viagem : 0,
    p_number: "doc" in a ? a.doc : null,
    p_state: paraSalvar(novo)
  });
  if (error) {
    const atual = await lerCarga(ctx);
    if (atual.ultimoPedido === pedido) return {
      sessao: atual.sessao
    };
    return {
      sessao: atual.sessao,
      erro: error.code === "40001" ? conflito : error.code === "P0001" ? error.message : "Não foi possível registrar a movimentação. Confira a carga atualizada."
    };
  }
  if (a.tipo === "partir") {
    const numeros = new Set(novo.viagens.find(v => v.id === a.viagem)?.paradas.flatMap(p => p.romaneios));
    for (const d of sessao.estado.documentos ?? []) if (d.prodId && numeros.has(d.id)) revalidatePath("/prods/" + d.prodId);
    for (const path of ["/pointing", "/prods", "/reports", "/"]) revalidatePath(path);
  }
  return {
    sessao: (await lerCarga(ctx)).sessao
  };
}
