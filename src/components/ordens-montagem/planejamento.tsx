"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Check, ClipboardList, ListOrdered, RotateCcw } from "lucide-react";
import { FloatingDialog } from "@/components/floating-dialog";
import { publicarSequencia } from "@/lib/ordens-montagem/acoes";
import { assinatura, duracao, especificacoes, estimativasPiloto, hora, impacto, moverLiberada, organizar, prever, turnoPiloto, type Chave, type Quadro } from "@/lib/ordens-montagem/modelo";
import css from "./montagem.module.css";

export function PlanejamentoMontagem({ inicial }: { inicial: Quadro }) {
  const [quadro, setQuadro] = useState(inicial);
  const [escolha, setEscolha] = useState<{ alvo: Chave; destino: Chave } | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState("");
  const atual = organizar(quadro);
  const livres = atual.ativos.filter(o => o.situacao === "liberada");
  const alvo = escolha?.alvo ?? livres.at(-1)?.chave;
  const destino = escolha?.destino ?? alvo;
  const proposta = alvo && destino ? moverLiberada(quadro, alvo, destino) : quadro.ordem;
  const mudou = proposta.some((c, i) => c !== quadro.ordem[i]);
  const nova = organizar(quadro, proposta);
  const antes = prever(quadro, quadro.ordem, estimativasPiloto);
  const depois = prever(quadro, proposta, estimativasPiloto);
  const emRisco = nova.ativos.filter(s => (depois[s.chave] ?? 0) > especificacoes[s.chave].limite).length;

  async function confirmar() {
    if (salvando || !mudou) return;
    setSalvando(true);
    try {
      const retorno = await publicarSequencia(quadro.revisao, proposta, assinatura(quadro));
      setAviso(retorno.mensagem);
      if (retorno.quadro) { setQuadro(retorno.quadro); setEscolha(null); }
    } catch { setAviso("Conexão interrompida. Recarregue a tela para conferir a última sequência."); }
    finally { setConfirmando(false); setSalvando(false); }
  }

  return <div className={css.page}>
    <Link className={css.back} href="/prods">← Planejamento das PRODs</Link>
    <header className={css.head}>
      <div><p className={css.kicker}>Planejamento da Produção</p><h1>Prioridades da Montagem</h1>
        <p>Compare a sequência das PRODs antes de liberar a ordem de serviço.</p></div>
      <Link className={css.secondary} prefetch={false} href="/pointing#ordens-de-servico"><ClipboardList size={18}/> Ver tela do operador</Link>
    </header>
    <div className={css.context}><span className={css.hml}>Homologação</span> Turno de teste · {turnoPiloto}</div>
    <section className={css.panel}>
      <div className={css.panelHead}><ListOrdered size={22}/><h2>Simular prioridade</h2></div>
      {livres.length > 1 && alvo ? <div className={css.form}>
        <label>PROD a mover<select value={alvo} onChange={e => { const chave = e.target.value as Chave; setEscolha({ alvo: chave, destino: chave }); setAviso(""); }}>
          {livres.map(o => <option key={o.chave} value={o.chave}>{o.obra} · PROD {o.prod}</option>)}
        </select></label>
        <label>Nova posição<select value={destino} onChange={e => { setEscolha({ alvo, destino: e.target.value as Chave }); setAviso(""); }}>
          {livres.map(o => <option key={o.chave} value={o.chave}>{atual.ativos.indexOf(o) + 1}ª posição{o.chave === alvo ? " · atual" : ""}</option>)}
        </select></label>
        <button className={css.secondary} disabled={!mudou} onClick={() => { setEscolha(null); setAviso(""); }}><RotateCcw size={16}/> Desfazer</button>
      </div> : <p className={css.note}>A simulação precisa de pelo menos duas ordens liberadas para montagem.</p>}
      <div className={css.compare}>
        {[{ titulo: "Em Apontamentos", itens: atual.ativos }, { titulo: "Na simulação", itens: nova.ativos }].map((grupo, i) =>
          <div key={grupo.titulo} className={i === 1 && mudou ? css.preview : css.lane}><h3>{grupo.titulo}</h3><ol>
            {grupo.itens.map((s, j) => <li key={s.chave}><span className={css.rank}>{j + 1}</span><strong>{s.obra}</strong><small>PROD {s.prod}</small></li>)}
          </ol></div>)}
      </div>
    </section>
    <section className={css.panel}><div className={css.panelHead}><h2>Impacto nas entregas</h2>
      <span className={emRisco ? css.risco : css.ganho}>{emRisco ? emRisco + (emRisco === 1 ? " saída em risco" : " saídas em risco") : "Todas dentro do limite"}</span></div>
      <div className={css.cards}>{nova.ativos.map(s => {
        const a = antes[s.chave]!, b = depois[s.chave]!, esp = especificacoes[s.chave], efeito = impacto(a, b, esp.limite);
        return <article key={s.chave} className={css.result}>
          <div className={css.flex}><div><h3>{s.obra}</h3><small>PROD {s.prod} · {s.codigo} · {esp.componente}</small></div>
            <span className={css[efeito.tom]}>{efeito.texto}</span></div>
          <div className={css.times}><div><small>Pronta na fila atual</small><b>{hora(a)}</b></div><ArrowRight size={17} aria-hidden/>
            <div><small>Pronta na simulação</small><b>{hora(b)}</b></div><div><small>Limite da carga</small><b>{hora(esp.limite)}</b></div></div>
          <p className={css.resultNote}>{efeito.detalhe} · {duracao(estimativasPiloto[s.chave].montagem)} de montagem e {duracao(estimativasPiloto[s.chave].embalagem)} de embalagem estimadas.</p>
        </article>;
      })}</div>
      {nova.bloqueados.map(o => <p className={css.note} key={o.chave}>{o.obra} · previsão pendente · {o.bloqueio}</p>)}
      {nova.concluidos.map(o => <p className={css.note} key={o.chave}>{o.obra} · montagem concluída</p>)}
      <p className={css.note}>Estimativas do turno fictício a partir das 07h45, com uma equipe de montagem, uma de embalagem e intervalo das 12h às 13h.</p>
    </section>
    <div className={css.controls}><p role="status">{aviso || (mudou ? "Simulação em análise. A equipe segue a sequência publicada." : "A equipe vê a sequência da coluna Em Apontamentos.")}</p>
      <button className={css.primary} disabled={!mudou || salvando} onClick={() => setConfirmando(true)}><Check size={18}/> Aplicar nova ordem</button></div>
    {confirmando && <FloatingDialog title="Publicar a sequência para a Montagem?" busy={salvando} onClose={() => setConfirmando(false)}>
      <p className={css.dialogText}>Os operadores passarão a ver esta ordem em Apontamentos.</p>
      <ol className={css.confirmList}>{nova.ativos.map(s => <li key={s.chave}>{s.obra} · PROD {s.prod} · {s.codigo}</li>)}</ol>
      {emRisco > 0 && <p className={css.note}>A simulação indica {emRisco} saída(s) após o limite da carga.</p>}
      <div className={css.controls}><button className={css.secondary} disabled={salvando} onClick={() => setConfirmando(false)}>Voltar à simulação</button>
        <button className={css.primary} disabled={salvando} onClick={confirmar}>{salvando ? "Publicando…" : "Confirmar publicação"}</button></div>
    </FloatingDialog>}
  </div>;
}
