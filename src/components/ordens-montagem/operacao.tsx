"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, ClipboardList, RefreshCw, Wrench } from "lucide-react";
import { consultarOrdens } from "@/lib/ordens-montagem/acoes";
import { especificacoes, organizar, turnoPiloto, type Ordem, type Quadro } from "@/lib/ordens-montagem/modelo";
import css from "./montagem.module.css";

function referencia(o: Ordem) { return o.contrato + " · PROD " + o.prod + " · " + especificacoes[o.chave].os; }

export function OrdensOperador({ inicial, podeApontar }: { inicial: Quadro; podeApontar: boolean }) {
  const [quadro, setQuadro] = useState(inicial);
  const [erro, setErro] = useState("");
  const [atualizando, setAtualizando] = useState(false);
  const ocupado = useRef(false);
  const montado = useRef(false);
  async function atualizar(manual = false) {
    if (ocupado.current || document.visibilityState === "hidden") return;
    ocupado.current = true;
    if (manual) setAtualizando(true);
    try {
      const q = await consultarOrdens();
      if (montado.current) { setQuadro(q); setErro(""); }
    } catch { if (montado.current) setErro("Sem atualização. Confira a conexão e toque em Atualizar."); }
    finally { ocupado.current = false; if (montado.current) setAtualizando(false); }
  }
  useEffect(() => {
    montado.current = true;
    const atualizarVisivel = () => { void atualizar(); };
    const intervalo = window.setInterval(atualizarVisivel, 15000);
    window.addEventListener("focus", atualizarVisivel);
    document.addEventListener("visibilitychange", atualizarVisivel);
    return () => { montado.current = false; window.clearInterval(intervalo); window.removeEventListener("focus", atualizarVisivel); document.removeEventListener("visibilitychange", atualizarVisivel); };
  }, []);
  const { ativos, bloqueados, concluidos } = organizar(quadro);
  const [primeiro, ...proximos] = ativos;
  const versao = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(quadro.publicado));
  return <section id="ordens-de-servico" className={css.os}>
    <div className={css.head}><div><p className={css.kicker}><Wrench size={16}/> Montagem</p><h2>Ordens de serviço</h2></div>
      <button className={css.secondary} onClick={() => atualizar(true)} disabled={atualizando}><RefreshCw size={16}/>{atualizando ? "Atualizando…" : "Atualizar"}</button></div>
    <div className={css.context}><span className={css.hml}>Homologação</span> Turno de teste · {turnoPiloto}<span>Sequência {quadro.revisao} · publicada em {versao}</span></div>
    {erro && <p role="alert" className={css.note}>{erro}</p>}
    {primeiro ? <article className={css.now}>
      <div className={css.nowLabel}><span className={css.largeRank}>1</span>
        <div><p className={css.kicker}>{primeiro.situacao === "em_andamento" ? "Em andamento" : primeiro.situacao === "pausada" ? "Retomar agora" : "Fazer agora"}</p><h3>{primeiro.obra}</h3></div></div>
      <p className={css.ref}>{referencia(primeiro)}</p>
      <div className={css.work}><strong>{primeiro.codigo} · {primeiro.descricao}</strong><span>{primeiro.quantidade} {primeiro.quantidade === 1 ? "unidade" : "unidades"} · {primeiro.local}</span></div>
      <p className={css.instruction}>{especificacoes[primeiro.chave].instrucao}</p>
      {podeApontar && <Link prefetch={false} className={css.primary} href={"/pointing?os=" + primeiro.chave + "#fila-de-apontamento"}><ClipboardList size={18}/> Abrir apontamento <ArrowRight size={16}/></Link>}
    </article> : <div className={css.empty}><h3>{bloqueados.length ? "Aguardando liberação" : "Ordens do turno concluídas"}</h3></div>}
    <div className={css.follow}><h3>Em seguida</h3>{proximos.length ? <ol start={2}>
      {proximos.map((o, i) => <li key={o.chave}><span className={css.rank}>{i + 2}</span><div><h4>{o.obra}</h4><small>{referencia(o)}</small>
        <p><strong>{o.codigo}</strong> · {o.descricao} · {o.quantidade} un.</p>
        <details><summary>Ver serviço</summary><p>{especificacoes[o.chave].instrucao}</p></details></div></li>)}
    </ol> : <p className={css.note}>Nenhum outro serviço liberado na sequência.</p>}</div>
    {bloqueados.length > 0 && <div className={css.follow}><h3>Aguardando liberação</h3>{bloqueados.map(o => <p key={o.chave}>{o.obra} · {o.codigo} · {o.bloqueio}</p>)}</div>}
    {concluidos.length > 0 && <details className={css.follow}><summary>Concluídas na montagem ({concluidos.length})</summary>{concluidos.map(o => <p key={o.chave}>{o.obra} · {o.codigo}</p>)}</details>}
  </section>;
}
