"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, ClipboardList, Layers, Plus, Printer, RotateCcw, Route, Truck, X } from "lucide-react";
import { useCargas } from "./armazenamento";
import { Formularios } from "./dialogos";
import { Montagem } from "./montagem";
import { Pendencias } from "./pendencias";
import { AcaoAposSaida, Roteiro, ViaImpressa } from "./roteiro";
import { VisualizarRoteiro, type BuscarEnderecos } from "./visualizar-roteiro";
import { codigo, podeConcluirEntregas, situacaoViagem, type Estado, type Acao, type Viagem } from "./modelo";
import { type Aba, type Dialogo, type Fazer, type Via } from "./interface";
import s from "./carga.module.css";
import { comCarga, filtroDesenhos } from "../cargas/desenhos-modelo";
export function PainelCargas({
  temporario,
  porProd,
  roteiroInicial
}: {
  temporario: boolean;
  porProd: boolean;
  roteiroInicial?: boolean;
}) {
  const {
    estado,
    gravar
  } = useCargas(temporario);
  return <PainelExpedicao estado={estado} gravar={gravar} porProd={porProd} roteiroInicial={roteiroInicial} temporario={temporario} />;
}
type Props = {
  estado: Estado;
  gravar: (a: Acao | "reiniciar") => Promise<Estado>;
  temporario?: boolean;
  porProd?: boolean;
  prod?: string;
  doc?: string;
  podeDespachar?: boolean;
  hoje?: string;
  cargaInicial?: number;
  roteiroInicial?: boolean;
  buscarEnderecos?: BuscarEnderecos;
  aoEditar?: (aberta: boolean) => void;
  podeVerDesenhos?: boolean;
  desenhos?: ReactNode;
};
export function PainelExpedicao({
  estado,
  gravar,
  porProd,
  temporario,
  prod,
  doc,
  podeDespachar = true,
  hoje,
  cargaInicial,
  roteiroInicial,
  buscarEnderecos,
  aoEditar,
  podeVerDesenhos,
  desenhos
}: Props) {
  const compartilhado = estado.documentos !== undefined;
  const vazio: Viagem = {
    id: 0,
    motorista: "",
    veiculo: "",
    dia: hoje ?? "",
    hora: "08:00",
    fase: "concluida",
    paradas: []
  };
  const [id, selecionar] = useState(cargaInicial ?? 1),
    [aba, mudarAba] = useState<Aba>("carga");
  const [dialogo, mostrarDialogo] = useState<Dialogo | null>(porProd ? {
    modo: "porProd",
    prod,
    doc
  } : null),
    [via, verVia] = useState<Via | null>(roteiroInicial && !porProd ? "roteiro" : null);
  const [mensagem, avisar] = useState(""),
    [erro, reportar] = useState(""),
    [ocupado, aguardar] = useState(false);
  const trava = useRef(false),
    v = estado.viagens.find(v => v.id === id) ?? estado.viagens[0] ?? vazio;
  const emDesenhos = aba === "carga" && Boolean(desenhos);
  useEffect(() => {
    if (!mensagem) return;
    const t = setTimeout(() => avisar(""), 6500);
    return () => clearTimeout(t);
  }, [mensagem]);
  function abrir(d: Dialogo) {
    aoEditar?.(true);
    reportar("");
    mostrarDialogo(d);
  }
  function fechar() {
    aoEditar?.(false);
    mostrarDialogo(null);
    reportar("");
  }
  function escolher(n: number) {
    selecionar(n);
    mudarAba("carga");
    verVia(null);
  }
  const fazer: Fazer = async (a, info) => {
    if (trava.current) return null;
    trava.current = true;
    aguardar(true);
    reportar("");
    try {
      const novo = await gravar(a);
      avisar(info);
      return novo;
    } catch (e) {
      reportar(e instanceof Error ? e.message : "Não foi possível registrar a ação.");
      return null;
    } finally {
      trava.current = false;
      aguardar(false);
    }
  };
  const abas = [{
    id: "carga",
    nome: "Montar carga",
    icone: Layers
  }, {
    id: "pendencias",
    nome: "Não esquecer na carga",
    icone: ClipboardList
  }, {
    id: "roteiro",
    nome: "Saída e retorno",
    icone: Route
  }] as const;
  const titulos = {
    carga: "Montar carga",
    pendencias: "Não esquecer na carga",
    roteiro: "Saída e retorno"
  };
  const descricoes = {
    carga: "Reúna romaneios, entregas avulsas e coletas na mesma viagem.",
    pendencias: "Cadastre o que precisa ser levado, buscado ou feito em uma próxima viagem.",
    roteiro: "A Expedição confirma a saída e registra o que voltar à empresa."
  };
  if (v.id && (via === "roteiro" || via?.doMotorista)) {
    return <VisualizarRoteiro estado={estado} viagem={v} apenasLocal={via === "roteiro" ? undefined : via.local}
      buscarEnderecos={buscarEnderecos} voltar={() => verVia(null)} />;
  }
  if (via !== null && v.id && via !== "roteiro") return <ViaImpressa estado={estado} viagem={v} via={via} voltar={() => verVia(null)} />;
  return <div className={s.app}>
    <header className={s.topo}>
      <div className={s.topoDentro}>
        <Image src="/expedicao-piloto/concept21.svg" alt="Concept21 Aluminium" width={145} height={25} unoptimized priority />
        <span className={s.divisorMarca} />
        <span className={s.marcaArea}>Expedição</span>
        <span className={s.hml}><i />Homologação</span>
      </div>
    </header>
    <main className={s.corpo}>
      <nav className={s.abas} aria-label="Telas da Expedição">
        {abas.map(a => <button key={a.id} aria-current={aba === a.id ? "page" : undefined} onClick={() => {
          mudarAba(a.id);
          reportar("");
        }}>
          <a.icone size={18} />
          {a.nome}
        </button>)}
      </nav>
      {aba === "carga" && podeVerDesenhos && <nav className={s.filtroDesenhos} aria-label="Filtrar a lista da Expedição">
        <a href={comCarga("/expedicao/cargas", v.id)} aria-current={!emDesenhos ? "page" : undefined}>Cargas</a>
        <a href={comCarga(filtroDesenhos, v.id)} aria-current={emDesenhos ? "page" : undefined}>Desenhos a conferir</a>
      </nav>}
      <div className={s.cabecalho}>
        <div>
          <h1>{emDesenhos ? "Desenhos a conferir" : titulos[aba]}</h1>
          <p>{emDesenhos ? "Peças manuais por PROD, em ordem de entrega prevista." : descricoes[aba]}</p>
        </div>
        {emDesenhos ? null : aba === "pendencias" ? <button className={s.primario} onClick={() => abrir({
          modo: "novoLembrete"
        })}><Plus size={18} /> Novo lembrete</button> : !v.id ? <button className={s.primario} onClick={() => abrir({
          modo: "nova"
        })}><Plus size={18} /> Nova carga</button> : aba === "roteiro" ? <button className={s.secundario} onClick={() => verVia("roteiro")}><Printer size={17} /> Imprimir roteiro</button> : v.fase === "preparo" ? <button className={s.primario} onClick={() => abrir({
          modo: "incluir",
          guia: "rom"
        })}><Plus size={18} /> Adicionar à carga</button> : podeDespachar && !v.concluidaEm &&
          <AcaoAposSaida concluir={podeConcluirEntregas(estado, v)} abrir={abrir} />}
      </div>
      {!emDesenhos && v.id > 0 && <div className={s.seletor}>
        <span className={s.quadroTruck}>
          <Truck size={19} />
        </span>
        <div className={s.cargaSelect}>
          <label htmlFor="viagem-corrente">Viagem selecionada</label>
          <div>
            <select id="viagem-corrente" value={v.id} onChange={e => {
              selecionar(Number(e.target.value));
              reportar("");
            }}>
              {estado.viagens.map(t => <option key={t.id} value={t.id}>Carga {codigo(t.id)} · {t.veiculo}</option>)}
            </select>
            <ChevronDown size={15} />
          </div>
        </div>
        <span className={s.situacao} data-fase={v.fase}>
          <i />
          {situacaoViagem(v)}
        </span>
        <button className={s.nova} onClick={() => abrir({
          modo: "nova"
        })}><Plus size={15} /> Nova carga</button>
      </div>}
      {erro && !dialogo && <p className={s.erro} role="alert">{erro}</p>}
      {!emDesenhos && !v.id && aba !== "pendencias" && <div className={s.vazio}>
        <Truck size={30} />
        <h2>Monte a primeira carga</h2>
        <p>Cadastre motorista e veículo para escolher os romaneios e as paradas da viagem.</p>
      </div>}
      {emDesenhos && desenhos}
      {!emDesenhos && v.id > 0 && aba === "carga" && <Montagem podeDespachar={podeDespachar} estado={estado} viagem={v} abrir={abrir} fazer={fazer} verRoteiro={() => mudarAba("roteiro")} verVia={verVia} />}
      {aba === "pendencias" && <Pendencias estado={estado} viagem={v} abrir={abrir} />}
      {v.id > 0 && aba === "roteiro" && <Roteiro podeDespachar={podeDespachar} estado={estado} viagem={v} abrir={abrir} verVia={verVia} />}
      <footer className={s.rodape}>
        <span>{compartilhado ? "Cargas compartilhadas da Expedição · Homologação" : "Dados fictícios · " + (temporario ? "Teste independente nesta aba" : "Teste salvo neste navegador")}</span>
        {compartilhado ? <a className={s.link} href="/expedicao/montar-carga">Ver exemplo fictício</a> : <a className={s.link} href="/expedicao/cargas">Abrir cargas compartilhadas</a>}
        {!compartilhado && <button className={s.link} onClick={() => abrir({
          modo: "reiniciar"
        })}><RotateCcw size={14} /> Reiniciar exemplo</button>}
      </footer>
    </main>
    {dialogo && <Formularios key={JSON.stringify(dialogo) + v.id} d={dialogo} estado={estado} v={v} abrir={abrir} fechar={fechar} fazer={fazer} erro={erro} ocupado={ocupado} selecionar={escolher} irRoteiro={() => mudarAba("roteiro")} />}
    {mensagem && <div className={s.aviso} role="status">
      <Check size={17} />
      {mensagem}
      <button aria-label="Dispensar aviso" onClick={() => avisar("")}>
        <X size={15} />
      </button>
    </div>}
  </div>;
}
