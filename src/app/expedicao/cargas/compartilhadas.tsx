"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { PainelExpedicao } from "../montar-carga/painel";
import type { Acao } from "../montar-carga/modelo";
import { atualizarCargas, enderecosDosRomaneios, registrarCarga } from "./acoes";
import type { SessaoCarga } from "./catalogo";
export function CargasCompartilhadas({
  inicial,
  prod,
  doc,
  hoje,
  carga,
  roteiroInicial,
  podeVerDesenhos,
  children
}: {
  inicial: SessaoCarga;
  prod?: string;
  doc?: string;
  hoje: string;
  carga?: number;
  roteiroInicial?: boolean;
  podeVerDesenhos: boolean;
  children?: ReactNode;
}) {
  const [sessao, exibir] = useState(inicial);
  const [falha, avisar] = useState("");
  const revisao = useRef(inicial.revisao);
  const edicao = useRef<number | null>(prod || doc ? inicial.revisao : null);
  const pedidoPendente = useRef<{ chave: string; id: string } | null>(null);
  function aoEditar(aberta: boolean) {
    if (!aberta) pedidoPendente.current = null;
    edicao.current = aberta ? edicao.current ?? revisao.current : null;
  }
  const aplicar = useCallback((s: SessaoCarga) => {
    if (s.revisao < revisao.current) return;
    revisao.current = s.revisao;
    exibir(s);
  }, []);
  const atualizar = useCallback(async () => {
    try {
      if (edicao.current !== null) return;
      const s = await atualizarCargas();
      if (edicao.current === null) aplicar(s);
      avisar("");
    } catch {
      avisar("Não foi possível atualizar as cargas. Confira sua conexão e seu acesso.");
    }
  }, [aplicar]);
  useEffect(() => {
    function foco() {
      if (document.visibilityState === "visible") void atualizar();
    }
    window.addEventListener("focus", foco);
    document.addEventListener("visibilitychange", foco);
    const t = window.setInterval(foco, 30000);
    return () => {
      window.removeEventListener("focus", foco);
      document.removeEventListener("visibilitychange", foco);
      window.clearInterval(t);
    };
  }, [atualizar]);
  async function gravar(a: Acao | "reiniciar") {
    if (a === "reiniciar") throw Error("Use o exemplo fictício para reiniciar uma simulação.");
    const versao = edicao.current ?? sessao.revisao;
    const chave = JSON.stringify([versao, a]);
    if (pedidoPendente.current?.chave !== chave) pedidoPendente.current = { chave, id: crypto.randomUUID() };
    const r = await registrarCarga(versao, pedidoPendente.current.id, a);
    pedidoPendente.current = null;
    if (r.sessao) {
      aplicar(r.sessao);
      if (edicao.current !== null) edicao.current = r.sessao.revisao;
    }
    if (r.erro || !r.sessao) throw Error(r.erro ?? "Não foi possível salvar a carga.");
    return r.sessao.estado;
  }
  return <>
    {falha && <div role="alert" className="p-3 text-center">
      {falha}
      <button onClick={() => void atualizar()} className="underline">Atualizar</button>
    </div>}
    <PainelExpedicao estado={sessao.estado} gravar={gravar} podeDespachar={sessao.podeDespachar} porProd={!!prod || !!doc}
      prod={prod} doc={doc} hoje={hoje} cargaInicial={carga} roteiroInicial={roteiroInicial} buscarEnderecos={enderecosDosRomaneios}
      aoEditar={aoEditar} podeVerDesenhos={podeVerDesenhos} desenhos={children} />
  </>;
}
