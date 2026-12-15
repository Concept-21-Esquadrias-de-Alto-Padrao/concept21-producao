"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Download, Printer } from "lucide-react";
import type { Estado, Viagem } from "./modelo";
import { FolhaRoteiro } from "./folha-roteiro";
import { montarRoteiro, type DadosRoteiro, type Enderecos } from "./dados-roteiro";
import s from "./folha-roteiro.module.css";

export type BuscarEnderecos = (numeros: string[]) => Promise<Enderecos>;

export function VisualizarRoteiro({ estado, viagem, apenasLocal, buscarEnderecos, voltar }: {
  estado: Estado; viagem: Viagem; apenasLocal?: string; buscarEnderecos?: BuscarEnderecos; voltar: () => void;
}) {
  const paradas = viagem.paradas.filter(p => !apenasLocal || p.local === apenasLocal);
  const chave = buscarEnderecos ? [...new Set(paradas.flatMap(p => p.romaneios))].sort().join("|") : "";
  const [consulta, guardar] = useState<{ chave: string; enderecos: Enderecos; falhou?: boolean } | null>(null);
  const [tentativa, tentar] = useState(0);
  useEffect(() => {
    if (!chave || !buscarEnderecos) return;
    let ativa = true;
    buscarEnderecos(chave.split("|")).then(enderecos => {
      if (ativa) guardar({ chave, enderecos });
    }).catch(() => {
      if (ativa) guardar({ chave, enderecos: {}, falhou: true });
    });
    return () => { ativa = false; };
  }, [buscarEnderecos, chave, tentativa]);
  const atual = consulta?.chave === chave ? consulta : null;
  const aguardando = Boolean(chave && !atual);
  const roteiro = useMemo(() => montarRoteiro(estado, viagem, apenasLocal, atual?.enderecos), [estado, viagem, apenasLocal, atual?.enderecos]);
  // Uma atualização da lista com os mesmos dados conserva o PDF que já está aberto.
  const conteudoPdf = JSON.stringify(roteiro);
  const [arquivo, atribuir] = useState<{ conteudo: string; url: string } | null>(null);
  useEffect(() => {
    if (aguardando) return;
    let ativo = true;
    let url = "";
    import("./roteiro-pdf").then(({ gerarPdfRoteiro }) => {
      if (!ativo) return;
      url = URL.createObjectURL(gerarPdfRoteiro(JSON.parse(conteudoPdf) as DadosRoteiro).output("blob"));
      atribuir({ conteudo: conteudoPdf, url });
    }).catch(() => { if (ativo) atribuir({ conteudo: conteudoPdf, url: "" }); });
    return () => {
      ativo = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [aguardando, conteudoPdf]);
  const pronto = !aguardando && arquivo?.conteudo === conteudoPdf ? arquivo : null;
  const nomePDF = "Roteiro_" + roteiro.carga + (apenasLocal ? "_Parada_" + roteiro.paradas[0]?.numero : "") + ".pdf";
  return <main className={s.area}>
    <nav className={s.ferramentas} aria-label="Ações do roteiro">
      <button onClick={voltar}><ArrowLeft size={17} />Voltar à carga</button>
      <div>{pronto?.url ? <>
        <a href={pronto.url} download={nomePDF}><Download size={16} />Baixar PDF</a>
        <a className={s.imprimir} href={pronto.url} target="_blank" rel="noopener"><Printer size={17} />Abrir PDF para imprimir</a>
      </> : <button className={s.imprimir} onClick={() => window.print()} disabled={!pronto}>
        <Printer size={17} />{pronto ? "Imprimir pelo navegador" : "Preparando PDF…"}
      </button>}</div>
    </nav>
    {aguardando && <p className={s.aviso} role="status">Carregando os endereços dos romaneios…</p>}
    {atual?.falhou && <p className={s.aviso} role="status">Os endereços dos romaneios não carregaram. <button onClick={() => { guardar(null); tentar(n => n + 1); }}>Tentar novamente</button></p>}
    <FolhaRoteiro roteiro={roteiro} />
  </main>;
}
