"use client";

import { ArrowDown, ArrowRight, ArrowUp, Box, Check, ClipboardCheck, Clock3, FileText, Link2, MapPin, PackageOpen, Pencil, Plus, Route, Truck, Trash2, UserRound, X } from "lucide-react";
import { codigo, documento, disponivel, legendaDocumento, fabrica, lembrete, previsao, paraEmbarcar, volumesParada, volumesRom, type Estado, type Viagem } from "./modelo";
import { contarVolumes, dataBR, IconeLocal, TipoItem, type Abrir, type Fazer, type Via } from "./interface";
import s from "./carga.module.css";
type Props = {
  podeDespachar: boolean;
  estado: Estado;
  viagem: Viagem;
  abrir: Abrir;
  fazer: Fazer;
  verRoteiro: () => void;
  verVia: (p: Via) => void;
};
export function Montagem({
  estado,
  podeDespachar,
  viagem: v,
  abrir,
  fazer,
  verRoteiro,
  verVia
}: Props) {
  const edita = v.fase === "preparo";
  const roms = v.paradas.reduce((n, p) => n + p.romaneios.length, 0);
  const volumes = v.paradas.reduce((n, p) => n + volumesParada(estado, p), 0);
  const totalColetas = v.paradas.flatMap(p => p.reservas).filter(r => lembrete(estado, r.id).tipo === "coleta").length;
  return <div className={s.colunas}>
    <div>
      <div className={s.secaoTitulo}>
        <div>
          <h2>Paradas da viagem <span className={s.conta}>{v.paradas.length}</span></h2>
          <p>Na ordem em que o motorista vai passar.</p>
        </div>
        {edita && <button className={s.secundario} onClick={() => abrir({
          modo: "incluir",
          guia: "local"
        })}><Plus size={16} /> Adicionar parada</button>}
      </div>
      <div className={s.origem}>
        <span className={s.pontoBase} />
        <b>Saída</b>
        <span>{fabrica}</span>
      </div>
      {v.paradas.map((p, i) => {
        const loc = estado.locais.find(l => l.nome === p.local),
          temColeta = p.reservas.some(r => lembrete(estado, r.id).tipo === "coleta");
        return <div className={s.etapa} key={p.local}>
          <span className={s.numero} data-fornecedor={loc?.tipo === "Fornecedor"}>{i + 1}</span>
          <article className={s.cartao}>
            <header className={s.paradaHeader}>
              <div className={s.localIcon} data-fornecedor={loc?.tipo === "Fornecedor"}>
                <IconeLocal local={loc} />
              </div>
              <div className={s.tituloLocal}>
                <h3>{p.local}</h3>
                <small>{loc?.tipo}{loc?.encerrada ? " finalizada" : ""}{temColeta ? " · inclui coleta" : ""}</small>
              </div>
              {edita && <div className={s.ordenar}>
                <button className={s.icone} aria-label={"Subir " + p.local} title="Subir parada" disabled={i === 0} onClick={() => fazer({
                  tipo: "mover",
                  viagem: v.id,
                  local: p.local,
                  passo: -1
                }, "Ordem atualizada.")}>
                  <ArrowUp size={15} />
                </button>
                <button className={s.icone} aria-label={"Descer " + p.local} title="Descer parada" disabled={i === v.paradas.length - 1} onClick={() => fazer({
                  tipo: "mover",
                  viagem: v.id,
                  local: p.local,
                  passo: 1
                }, "Ordem atualizada.")}>
                  <ArrowDown size={15} />
                </button>
                <button className={s.icone} aria-label={"Remover parada " + p.local} title="Remover parada" onClick={() => abrir({
                  modo: "remover",
                  local: p.local
                })}>
                  <Trash2 size={14} />
                </button>
              </div>}
            </header>
            {p.romaneios.map(id => {
              const doc = documento(estado, id);
              return <div key={id} className={s.linha}>
                <FileText size={17} className={s.sombraTexto} />
                <div className={s.flex1}>
                  {doc.documentoId ? <a className={s.link} href={"/api/expedicao/romaneios/" + doc.documentoId + "/pdf"} target="_blank" rel="noopener">Romaneio {id}</a> : <button className={s.link} onClick={() => verVia({
                    local: p.local,
                    doc: id
                  })}>Romaneio {id}</button>}
                  <small>{doc.prod} · {contarVolumes(volumesRom(estado, id))}</small>
                  {edita && !disponivel(doc) && doc.situacao && <small className={s.erro}>{legendaDocumento[doc.situacao]} · retire este romaneio antes da saída.</small>}
                </div>
                {edita && <button className={s.icone} aria-label={"Retirar romaneio " + id} title="Retirar romaneio da carga" onClick={() => fazer({
                  tipo: "tirarRom",
                  viagem: v.id,
                  doc: id
                }, "Romaneio liberado. Lembretes vinculados voltaram à lista.")}>
                  <X size={15} />
                </button>}
              </div>;
            })}
            {p.reservas.map(r => {
              const n = lembrete(estado, r.id);
              return <div key={r.id} className={s.linha}>
                <TipoItem tipo={n.tipo} />
                <div className={s.flex1}>
                  <b>{n.nome}</b>
                  <small>{r.quantidade !== null && n.quantidade !== null && r.quantidade < n.quantidade ? r.quantidade + " de " + n.quantidade + " " + n.unidade : previsao(r.quantidade, n.unidade)}{r.linha ? " · já contado no romaneio " + r.linha.split("/")[0] : n.tipo === "entrega" ? " · " + r.volumes + " vol." : n.tipo === "coleta" ? " → " + n.destino : ""}</small>
                </div>
                {r.linha && <Link2 size={14} aria-label="Vinculado ao romaneio" />}
                {edita && <button className={s.icone} aria-label={"Retirar " + n.nome + " da carga"} title="Devolver à lista de pendências" onClick={() => fazer({
                  tipo: "soltar",
                  viagem: v.id,
                  local: p.local,
                  id: n.id
                }, "Reserva liberada para outra viagem.")}>
                  <X size={15} />
                </button>}
              </div>;
            })}
            {edita && <footer className={s.paradaRodape}>
              <button className={s.link} onClick={() => abrir({
                modo: "incluir",
                guia: "pend",
                local: p.local
              })}><Plus size={15} /> Incluir nesta parada</button>
            </footer>}
          </article>
        </div>;
      })}
      {!v.paradas.length && <div className={s.vazio}>
        <PackageOpen size={32} />
        <h3>O que vai nesta viagem?</h3>
        <p>Comece por um romaneio, uma pendência ou um local de coleta.</p>
        <button className={s.primario} onClick={() => abrir({
          modo: "incluir",
          guia: "rom"
        })}>Escolher itens <ArrowRight size={16} /></button>
      </div>}
    </div>
    <aside className={s.lateral}>
      <section className={s.resumo}>
        <div className={s.resumoHead}>
          <Truck size={21} />
          <b>Carga {codigo(v.id)}</b>
          {edita && <button className={s.icone} aria-label="Editar dados da viagem" onClick={() => abrir({
            modo: "editar"
          })}>
            <Pencil size={15} />
          </button>}
        </div>
        <div className={s.dadosViagem}>
          <span>
            <UserRound size={16} />
            {v.motorista}
          </span>
          <span>
            <Truck size={16} />
            {v.veiculo}
          </span>
          <span><Clock3 size={16} />{dataBR(v.dia)} · {v.hora} (prevista)</span>
        </div>
        <div className={s.volumes}>
          <Box size={20} />
          <span><strong>{volumes}</strong> {volumes === 1 ? "volume" : "volumes"} na saída</span>
        </div>
        <dl className={s.totais}>
          <div>
            <dt>Romaneios</dt>
            <dd>{roms}</dd>
          </div>
          <div>
            <dt>Coletas previstas</dt>
            <dd>{totalColetas}</dd>
          </div>
        </dl>
        {edita ? <button className={s.primario} disabled={!podeDespachar || !v.paradas.length} onClick={() => abrir({
          modo: "despachar"
        })}><ClipboardCheck size={17} /> Revisar saída</button> : <button className={s.primario} onClick={verRoteiro}><Route size={17} /> Ver saída e retorno</button>}
        {edita && <button className={s.link} onClick={() => verVia("roteiro")}><MapPin size={15} /> Ver roteiro do motorista</button>}
      </section>
      {edita && <p className={s.ajuda}>
        <Check size={15} />
        {!podeDespachar ? "A confirmação da saída é feita pelo responsável pela Expedição." : paraEmbarcar(estado, v).length ? "Os romaneios são expedidos quando o veículo sai da fábrica." : "Uma viagem também pode sair apenas para coletas."}
      </p>}
    </aside>
  </div>;
}
