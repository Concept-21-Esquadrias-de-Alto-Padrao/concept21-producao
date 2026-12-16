"use server";
import { HttpError } from "@/lib/server-access";
import { assinatura, sequenciaValida, type Quadro } from "./modelo";
import { acessoOperacao, acessoPlanejamento, lerQuadro } from "./servidor";

export async function consultarOrdens(): Promise<Quadro> {
  return lerQuadro(await acessoOperacao());
}

type Retorno = { ok: boolean; mensagem: string; quadro?: Quadro };
export async function publicarSequencia(revisao: number, posicoes: unknown, situacoes: string): Promise<Retorno> {
  try {
    const ctx = await acessoPlanejamento();
    const atual = await lerQuadro(ctx);
    if (!sequenciaValida(posicoes)) return { ok: false, mensagem: "Confira os três serviços selecionados." };
    if (revisao !== atual.revisao || situacoes !== assinatura(atual)) {
      return { ok: false, mensagem: "A fila ou o apontamento mudou. Confira a sequência atual e simule novamente.", quadro: atual };
    }
    if (posicoes.some((chave, i) => chave !== atual.ordem[i] && atual.servicos.find(s => s.chave === chave)?.situacao !== "liberada"))
      return { ok: false, mensagem: "Somente ordens liberadas podem mudar de posição.", quadro: atual };
    if (posicoes.every((chave, i) => chave === atual.ordem[i])) return { ok: true, quadro: atual, mensagem: "Esta sequência já está publicada." };
    const { data, error } = await ctx.admin.from("production_hml_assembly_sequences").insert({
      company_id: ctx.profile.company_id, revision: revisao + 1, job_keys: posicoes, published_by: ctx.profile.id,
    }).select("published_at").single();
    if (error?.code === "23505") return { ok: false, mensagem: "Outra sequência foi publicada. A fila foi atualizada.", quadro: await lerQuadro(ctx) };
    if (error) throw new Error("Falha ao publicar.");
    return { ok: true, quadro: { ...atual, ordem: posicoes, revisao: revisao + 1, publicado: data.published_at },
      mensagem: "Sequência publicada. A Montagem já pode consultar a nova ordem." };
  } catch (err) {
    return { ok: false, mensagem: err instanceof HttpError && [401,403].includes(err.status) ?
      "Sua sessão não autoriza publicar a sequência." : "Não foi possível confirmar a publicação. Atualize a fila antes de tentar novamente." };
  }
}
