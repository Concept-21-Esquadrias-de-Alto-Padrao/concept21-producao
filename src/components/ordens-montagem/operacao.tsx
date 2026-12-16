"use client";

import Link from "next/link";
import { Check, ChevronDown, CircleCheck, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { FloatingDialog } from "@/components/floating-dialog";
import { consultarOrdens } from "@/lib/ordens-montagem/acoes";
import { apontarMontagem } from "@/lib/ordens-montagem/apontar";
import {
  acaoPrincipal, especificacoes, organizar, tarefaDaMontagem,
  type AcaoMontagem, type MotivoPausa, type Ordem, type Quadro,
} from "@/lib/ordens-montagem/modelo";
import css from "./operacao.module.css";

const botoes: Record<AcaoMontagem, string> = {
  iniciar: "Iniciar montagem", concluir: "Concluir montagem", retomar: "Retomar montagem", pausar: "Pausar montagem",
};

type Confirmacao = { ordem: Ordem; acao: AcaoMontagem };
type Props = { inicial: Quadro | null; podeApontar: boolean; motivosPausa?: MotivoPausa[] };

function ContextoPeca({ ordem }: { ordem: Ordem }) {
  return <p className={css.obra}><strong>{ordem.obra}</strong> · {ordem.local}</p>;
}

export function OrdensOperador({ inicial, podeApontar, motivosPausa = [] }: Props) {
  const [quadro, setQuadro] = useState(inicial);
  const [semAtualizacao, setSemAtualizacao] = useState(!inicial);
  const [tentativa, setTentativa] = useState(0);
  const [confirmacao, setConfirmacao] = useState<Confirmacao | null>(null);
  const [salvando, setSalvando] = useState(false);
  const enviando = useRef(false);
  const [erroForm, setErroForm] = useState("");
  const [mensagem, setMensagem] = useState("");

  useEffect(() => {
    if (confirmacao) return;
    let ativa = true;
    let lendo = false;
    async function atualizar() {
      if (lendo || document.visibilityState === "hidden") return;
      lendo = true;
      try {
        const novo = await consultarOrdens();
        if (ativa) { setQuadro(novo); setSemAtualizacao(false); }
      } catch {
        if (ativa) setSemAtualizacao(true);
      } finally { lendo = false; }
    }
    if (tentativa > 0 || !inicial) void atualizar();
    const intervalo = window.setInterval(atualizar, 15000);
    window.addEventListener("focus", atualizar);
    document.addEventListener("visibilitychange", atualizar);
    return () => {
      ativa = false;
      window.clearInterval(intervalo);
      window.removeEventListener("focus", atualizar);
      document.removeEventListener("visibilitychange", atualizar);
    };
  }, [confirmacao, tentativa, inicial]);

  const fila = quadro ? organizar(quadro) : null;
  const [atual, seguinte, ...restantes] = fila?.ativos ?? [];
  const acao = atual && acaoPrincipal(atual.situacao);

  function abrir(ordem: Ordem, acao: AcaoMontagem) {
    setErroForm("");
    setMensagem("");
    setConfirmacao({ ordem, acao });
  }
  function fechar() {
    if (enviando.current) return;
    setConfirmacao(null);
    setTentativa(n => n + 1);
  }
  async function registrar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!confirmacao || enviando.current) return;
    const dados = new FormData(event.currentTarget);
    enviando.current = true;
    setSalvando(true);
    setErroForm("");
    try {
      const resposta = await apontarMontagem(confirmacao.ordem.chave, confirmacao.acao, dados);
      if (resposta.tipo === "erro") {
        setErroForm(resposta.mensagem);
        return;
      }
      setQuadro(resposta.quadro ?? null);
      setSemAtualizacao(!resposta.quadro);
      setMensagem(resposta.mensagem);
      setConfirmacao(null);
      if (!resposta.quadro) setTentativa(n => n + 1);
    } catch {
      setConfirmacao(null);
      setSemAtualizacao(true);
      setMensagem("A conexão caiu durante a confirmação. Confira a situação do serviço.");
      setTentativa(n => n + 1);
    } finally {
      enviando.current = false;
      setSalvando(false);
    }
  }

  return <div className={css.posto} id="ordens-de-servico">
    <h1>Ordem de serviço da Montagem</h1>
    {mensagem && <p className={css.aviso} role="status">{mensagem}</p>}
    {semAtualizacao && <div className={css.alerta} role="alert">
      <span>Não foi possível atualizar a fila.</span>
      <button type="button" onClick={() => setTentativa(n => n + 1)}>Tentar de novo</button>
    </div>}
    {atual && acao && <section className={css.atual} aria-labelledby="tarefa-atual">
      <p className={css.agora}>{atual.situacao === "em_andamento" ? "Em andamento" : atual.situacao === "pausada" ? "Montagem pausada" : "Fazer agora"}</p>
      <h2 id="tarefa-atual">{tarefaDaMontagem(atual)}</h2>
      <ContextoPeca ordem={atual}/>
      <p className={css.identificacao}><strong>{atual.codigo}</strong><span>PROD {atual.prod}</span></p>
      <p className={css.instrucao}>{especificacoes[atual.chave].instrucao}</p>
      {podeApontar && <div className={css.acoes}>
        <button type="button" className={css.principal} disabled={semAtualizacao} onClick={() => abrir(atual, acao)}>
          {acao === "concluir" ? <Check aria-hidden="true" size={20}/> : <Play aria-hidden="true" size={18}/>}
          {botoes[acao]}
        </button>
        {atual.situacao === "em_andamento" && (motivosPausa.length
          ? <button type="button" className={css.pausar} disabled={semAtualizacao} onClick={() => abrir(atual, "pausar")}><Pause size={16} aria-hidden="true"/> Pausar</button>
          : <Link href={"/pointing?os=" + atual.chave + "#fila-de-apontamento"} className={css.pausar}>Outros apontamentos</Link>)}
      </div>}
    </section>}

    {quadro && !atual && <section className={css.vazio}>
      <CircleCheck size={26} aria-hidden="true"/>
      <h2>{fila?.bloqueados.length ? "Aguardando liberação" : "Montagem do turno concluída"}</h2>
      <p>{fila?.bloqueados.length ? "O próximo serviço aparece aqui quando for liberado." : "Todos os serviços desta fila foram concluídos."}</p>
    </section>}
    {seguinte && <section className={css.depois} aria-label="Próximo serviço">
      <p className={css.rotulo}>Depois</p>
      <h2>{tarefaDaMontagem(seguinte)}</h2>
      <ContextoPeca ordem={seguinte}/>
    </section>}

    {fila && (restantes.length + fila.bloqueados.length + fila.concluidos.length > 0) && <details className={css.restante}>
      <summary>Ver restante da fila <ChevronDown size={17} aria-hidden="true"/></summary>
      {restantes.length > 0 && <ol start={3}>{restantes.map(o =>
        <li key={o.chave}><strong>{tarefaDaMontagem(o)}</strong><span>{o.obra} · {o.local} · {o.codigo}</span></li>
      )}</ol>}
      {fila.bloqueados.map(o => <p key={o.chave}><strong>{o.obra} · {o.codigo}</strong><span>{o.bloqueio ?? "Aguardando liberação"}</span></p>)}
      {fila.concluidos.map(o => <p key={o.chave}><strong>{o.obra} · {o.codigo}</strong><span>Montagem concluída</span></p>)}
    </details>}

    {confirmacao && <FloatingDialog title={botoes[confirmacao.acao]} onClose={fechar} busy={salvando}>
      <form className={css.formulario} onSubmit={registrar}>
        <p className={css.resumo}><strong>{tarefaDaMontagem(confirmacao.ordem)}</strong><span>{confirmacao.ordem.obra} · {confirmacao.ordem.codigo}</span></p>
        {erroForm && <p role="alert" className={css.erro}>{erroForm}</p>}
        {confirmacao.acao === "pausar" && <label>Motivo da pausa<select required name="pointing_reason_id" defaultValue="">
          <option value="" disabled>Selecione o motivo</option>
          {motivosPausa.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select></label>}
        <div className={css.credenciais}>
          <label>Matrícula<input required type="text" name="operator_registration" autoComplete="off" inputMode="numeric" pattern="[0-9]{3}" maxLength={3} placeholder="3 dígitos"/></label>
          <label>Senha do operador<input required type="password" name="operator_pin" autoComplete="off" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} placeholder="4 dígitos"/></label>
        </div>
        <details className={css.opcionais}>
          <summary>Adicionar ajudante ou observação</summary>
          <label>Matrículas dos ajudantes<input name="participant_registrations" autoComplete="off" placeholder="Separe as matrículas por vírgula"/></label>
          <label>Observação<textarea name="notes" rows={2}/></label>
        </details>
        <div className={css.acoes}>
          <button type="submit" className={css.principal} disabled={salvando}>{salvando ? "Registrando…" : "Confirmar"}</button>
          <button type="button" className={css.pausar} disabled={salvando} onClick={fechar}>Cancelar</button>
        </div>
      </form>
    </FloatingDialog>}
  </div>;
}
