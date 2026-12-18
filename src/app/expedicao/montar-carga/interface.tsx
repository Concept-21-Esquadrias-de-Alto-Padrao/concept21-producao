"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { ArrowDownLeft, ArrowUpRight, ClipboardCheck, Factory, Building2, MapPin, X } from "lucide-react";
import { nomesTipo, type Acao, type Estado, type Local, type Tipo } from "./modelo";
import s from "./carga.module.css";
export type Aba = "carga" | "pendencias" | "roteiro";
export type PorProd = {
  modo: "porProd";
  prod?: string;
  doc?: string;
};
export type Dialogo = PorProd | {
  modo: "nova";
  voltarPara?: PorProd;
} | {
  modo: "editar" | "novoLembrete" | "despachar" | "concluir" | "retorno" | "reiniciar";
} | {
  modo: "incluir";
  guia: "rom" | "pend" | "local";
  local?: string;
} | {
  modo: "reservar";
  id: string;
  local?: string;
} | {
  modo: "remover";
  local: string;
};
export type Abrir = (d: Dialogo) => void;
export type Fazer = (a: Acao | "reiniciar", mensagem: string) => Promise<Estado | null>;
export type Via = {
  local: string;
  doMotorista?: boolean;
  doc?: string;
} | "roteiro";
export function TipoItem({
  tipo
}: {
  tipo: Tipo;
}) {
  const Icone = tipo === "entrega" ? ArrowUpRight : tipo === "coleta" ? ArrowDownLeft : ClipboardCheck;
  return <span className={s.tipo} data-tipo={tipo}>
    <Icone size={14} />
    {nomesTipo[tipo]}
  </span>;
}
export function IconeLocal({
  local
}: {
  local?: Local;
}) {
  if (local?.tipo === "Fornecedor" || local?.tipo === "Fábrica") return <Factory size={19} />;
  if (local?.tipo === "Obra") return <Building2 size={19} />;
  return <MapPin size={19} />;
}
export function CaixaDialogo({
  titulo,
  fechar,
  children,
  erro
}: {
  titulo: string;
  fechar: () => void;
  children: ReactNode;
  erro: string;
}) {
  const janela = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = janela.current;
    d?.showModal();
    return () => {
      d?.close();
    };
  }, []);
  return <dialog ref={janela} className={s.dialogo} aria-labelledby="titulo-dialogo" onCancel={e => {
    e.preventDefault();
    fechar();
  }}>
    <div className={s.dialogHead}>
      <h2 id="titulo-dialogo">{titulo}</h2>
      <button type="button" className={s.icone} onClick={fechar} aria-label="Fechar janela">
        <X size={19} />
      </button>
    </div>
    <div className={s.dialogBody}>{children}{erro && <p className={s.erro} role="alert">{erro}</p>}</div>
  </dialog>;
}
export function contarVolumes(quantidade: number) {
  return quantidade + (quantidade === 1 ? " volume" : " volumes");
}
export function dataBR(d: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC"
  }).format(new Date(d + "T12:00:00Z"));
}

export function momentoBR(instante: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit"
  }).format(new Date(instante));
}
