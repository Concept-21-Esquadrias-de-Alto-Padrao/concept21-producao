"use server";

import { pointProductionPiecesAction } from "@/app/actions";
import { HttpError } from "@/lib/server-access";
import { acaoPrincipal, organizar, type AcaoMontagem, type Chave, type Quadro } from "./modelo";
import { acessoOperacao, lerQuadro } from "./servidor";

type Resposta = { tipo: "registrado" | "rever" | "erro"; mensagem: string; quadro?: Quadro };

export async function apontarMontagem(chave: Chave, acao: AcaoMontagem, dados: FormData): Promise<Resposta> {
  try {
    const ctx = await acessoOperacao();
    const quadro = await lerQuadro(ctx);
    const [atual] = organizar(quadro).ativos;
    const permitida = atual && (acao === acaoPrincipal(atual.situacao) ||
      (acao === "pausar" && atual.situacao === "em_andamento"));
    if (!atual || atual.chave !== chave || !permitida) {
      return { tipo: "rever", mensagem: "A ordem mudou. Confira o serviço atual.", quadro };
    }

    const form = new FormData();
    form.set("piece_stage_ids_json", JSON.stringify([atual.etapaPecaId]));
    form.set("action_type", acao);
    for (const campo of ["operator_registration", "operator_pin", "participant_registrations", "notes"]) {
      const valor = dados.get(campo);
      if (typeof valor === "string") form.set(campo, valor);
    }
    if (acao === "pausar") form.set("pointing_reason_id", String(dados.get("pointing_reason_id") ?? ""));
    const resultado = await pointProductionPiecesAction({ ok: false, message: "" }, form);
    if (!resultado.ok) return { tipo: "erro", mensagem: resultado.message };

    // Uma falha de leitura após a gravação não deve pedir ao operador que a repita.
    const atualizado = await lerQuadro(ctx).catch(() => undefined);
    const mensagem = {
      iniciar: "Montagem iniciada", concluir: "Montagem concluída",
      pausar: "Montagem pausada", retomar: "Montagem retomada",
    }[acao];
    return { tipo: "registrado", mensagem: `${mensagem} · ${atual.codigo} · ${atual.obra}.`, quadro: atualizado };
  } catch (erro) {
    return { tipo: "erro", mensagem: erro instanceof HttpError && [401, 403].includes(erro.status)
      ? "Sua sessão não permite este apontamento."
      : "Não foi possível conferir a ordem. Feche esta janela e atualize a fila." };
  }
}
