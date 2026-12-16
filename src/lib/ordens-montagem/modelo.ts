export const chaves = ["ipe", "horizonte", "cedro"] as const;
export type Chave = (typeof chaves)[number];
export type Situacao = "liberada" | "em_andamento" | "pausada" | "bloqueada" | "concluida";

export const turnoPiloto = "18/12/2026";
export const especificacoes = {
  ipe: { os: "OS-001", componente: "Marcos", nomes: ["marco", "marcos"], instrucao: "Identifique cada volume como J01-M.", limite: 11 * 60 },
  horizonte: { os: "OS-002", componente: "Porta completa", nomes: ["porta de giro", "portas de giro"], instrucao: "Confira a abertura antes da embalagem.", limite: 16 * 60 },
  cedro: { os: "OS-003", componente: "Folhas", nomes: ["folha", "folhas"], instrucao: "Identifique as folhas como J03-F para a embalagem.", limite: 13 * 60 },
} satisfies Record<Chave, { os: string; componente: string; nomes: [string, string]; instrucao: string; limite: number }>;

export type Ordem = {
  chave: Chave; prodId: string; etapaId: string; etapaPecaId: string; codigo: string; quantidade: number;
  obra: string; contrato: string; prod: string; descricao: string; local: string;
  situacao: Situacao; bloqueio: string | null; minutosFeitos: number;
};
export type Quadro = { ordem: Chave[]; revisao: number; publicado: string; servicos: Ordem[] };

export function tarefaDaMontagem(ordem: Ordem) {
  const [singular, plural] = especificacoes[ordem.chave].nomes;
  return `Montar ${ordem.quantidade} ${ordem.quantidade === 1 ? singular : plural}`;
}

export function acaoPrincipal(situacao: Situacao) {
  switch (situacao) {
    case "liberada": return "iniciar";
    case "em_andamento": return "concluir";
    case "pausada": return "retomar";
    default: return null;
  }
}
export type AcaoMontagem = NonNullable<ReturnType<typeof acaoPrincipal>> | "pausar";
export type MotivoPausa = { id: string; label: string };
export type Estimativa = { montagem: number; embalagem: number };
export type Estimativas = Record<Chave, Estimativa>;
export const estimativasPiloto: Estimativas = {
  ipe: { montagem: 120, embalagem: 15 }, horizonte: { montagem: 120, embalagem: 15 },
  cedro: { montagem: 120, embalagem: 15 },
};

export function chaveValida(valor: unknown): valor is Chave {
  return chaves.some(chave => chave === valor);
}
export function sequenciaValida(valor: unknown): valor is Chave[] {
  return Array.isArray(valor) && valor.length === chaves.length && chaves.every(chave => valor.includes(chave));
}
export function emExecucao(situacao: Situacao) {
  return situacao === "em_andamento" || situacao === "pausada";
}
export function organizar(quadro: Quadro, sequencia = quadro.ordem) {
  const servicos = sequencia.map(chave => quadro.servicos.find(s => s.chave === chave)).filter((s): s is Ordem => Boolean(s));
  return {
    ativos: [...servicos.filter(s => emExecucao(s.situacao)), ...servicos.filter(s => s.situacao === "liberada")],
    bloqueados: servicos.filter(s => s.situacao === "bloqueada"),
    concluidos: servicos.filter(s => s.situacao === "concluida"),
  };
}
export function mover(sequencia: Chave[], alvo: Chave, posicao: Chave) {
  const resultado = sequencia.filter(chave => chave !== alvo);
  resultado.splice(sequencia.indexOf(posicao), 0, alvo);
  return resultado;
}

// O turno fictício começa às 07h45. Cada equipe tem pausa das 12h às 13h.
const inicio = 7 * 60 + 45;
export function somarTrabalho(horario: number, minutos: number): number {
  let t = horario;
  let restante = Math.max(0, minutos);
  while (restante > 0) {
    const dia = Math.floor(t / 1440) * 1440;
    const hora = t - dia;
    if (hora < inicio) { t = dia + inicio; continue; }
    if (hora >= 17 * 60) { t = dia + 1440 + inicio; continue; }
    if (hora >= 12 * 60 && hora < 13 * 60) { t = dia + 13 * 60; continue; }
    const fim = dia + (hora < 12 * 60 ? 12 * 60 : 17 * 60);
    const trecho = Math.min(restante, fim - t);
    restante -= trecho;
    t += trecho;
  }
  return t;
}
export function prever(quadro: Quadro, sequencia: Chave[], estimativas: Estimativas) {
  const prontas: Partial<Record<Chave, number>> = {};
  let montagem = inicio;
  let embalagem = inicio;
  for (const item of organizar(quadro, sequencia).ativos) {
    const tempo = estimativas[item.chave];
    montagem = somarTrabalho(montagem, Math.max(1, tempo.montagem - item.minutosFeitos));
    embalagem = somarTrabalho(Math.max(embalagem, montagem), tempo.embalagem);
    prontas[item.chave] = embalagem;
  }
  return prontas;
}
export function hora(minutos: number) {
  const dias = Math.floor(minutos / 1440);
  const h = Math.floor(minutos % 1440 / 60).toString().padStart(2, "0");
  return h + "h" + (minutos % 60).toString().padStart(2, "0") + (dias ? " (+" + dias + "d)" : "");
}
export function duracao(minutos: number) {
  const h = Math.floor(minutos / 60), m = minutos % 60;
  return [h > 0 ? h + "h" : "", m || !h ? m + "min" : ""].filter(Boolean).join(" ");
}
export function impacto(antes: number, depois: number, limite: number) {
  if (depois > limite) return { texto: antes <= limite ? "Saída em risco" : "Após o limite", detalhe: duracao(depois - limite) + " após a saída", tom: "risco" };
  if (antes > limite) return { texto: "Saída recuperada", detalhe: duracao(limite - depois) + " de folga", tom: "ganho" };
  if (antes === depois) return { texto: "Sem mudança", detalhe: duracao(limite - depois) + " de folga", tom: "neutro" };
  return { texto: depois > antes ? "Menos folga" : "Mais folga", detalhe: duracao(limite - depois) + " de folga", tom: depois > antes ? "atencao" : "ganho" };
}

export function assinatura(quadro: Quadro) {
  return chaves.map(chave => quadro.servicos.find(s => s.chave === chave)?.situacao ?? "").join("|");
}
export function moverLiberada(quadro: Quadro, alvo: Chave, destino: Chave) {
  const livres = quadro.ordem.filter(chave => quadro.servicos.some(s => s.chave === chave && s.situacao === "liberada"));
  if (!livres.includes(alvo) || !livres.includes(destino)) return quadro.ordem;
  const alterada = mover(livres, alvo, destino);
  let i = 0;
  return quadro.ordem.map(chave => livres.includes(chave) ? alterada[i++] : chave);
}
