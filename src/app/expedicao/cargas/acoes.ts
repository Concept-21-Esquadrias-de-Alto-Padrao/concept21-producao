"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { aplicar, type Acao } from "../montar-carga/modelo";
import { acessoCargas, lerCarga } from "./servidor";
import { comando } from "./comandos";
import { enderecoDoRomaneio, paraSalvar, type SessaoCarga } from "./catalogo";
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
  const ctx = await acessoCargas(a.tipo === "partir" || a.tipo === "receber" || a.tipo === "concluir");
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

export async function enderecosDosRomaneios(entrada: string[]): Promise<Record<string, string>> {
  const ctx = await acessoCargas();
  const numeros = [...new Set(z.array(z.string().regex(/^ROM-\d{4}-\d{6}$/)).max(10000).parse(entrada))];
  const enderecos: Record<string, string> = {};
  for (let i = 0; i < numeros.length; i += 60) {
    const { data, error } = await ctx.admin.from("production_romaneios")
      .select("number,endereco:report->>address,cidade:report->>cityState")
      .eq("company_id", ctx.profile.company_id).in("number", numeros.slice(i, i + 60));
    if (error) throw Error("Não foi possível carregar os endereços do roteiro.");
    for (const r of data) enderecos[r.number] = enderecoDoRomaneio(r.endereco, r.cidade);
  }
  return enderecos;
}
