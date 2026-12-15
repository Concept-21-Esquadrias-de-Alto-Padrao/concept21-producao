"use client";

import { ArrowLeft, ArrowRight, Check, ClipboardCheck, FileText, Flag, MapPin, Printer, Warehouse } from "lucide-react";
import { codigo, documento, fases, lembrete, nomesTipo, volumesParada, volumesRom, type Estado, type Viagem } from "./modelo";
import { contarVolumes, dataBR, TipoItem, type Abrir, type Fazer, type Via } from "./interface";
import s from "./carga.module.css";
const registro = {
  entrega: "Embarque confirmado",
  coleta: "Coleta registrada",
  tarefa: "Tarefa realizada"
};
type Props = {
  podeDespachar: boolean;
  estado: Estado;
  viagem: Viagem;
  abrir: Abrir;
  fazer: Fazer;
  verVia: (a: Via) => void;
};
export function Roteiro({
  estado,
  podeDespachar,
  viagem: v,
  abrir,
  fazer,
  verVia
}: Props) {
  const proxima = v.paradas.find(p => !p.visitada);
  const retirados = v.paradas.flatMap(p => p.reservas.map(r => ({
    p,
    r,
    n: lembrete(estado, r.id)
  }))).filter(({
    n,
    r
  }) => n.tipo === "coleta" && r.feito !== null && r.feito > 0);
  const falta = retirados.some(({
    r
  }) => (r.feito ?? 0) > r.recebido);
  return <div className={s.colunas}>
    <div>
      <div className={s.secaoTitulo}>
        <div>
          <h2>Ordem das paradas</h2>
          <p>{v.motorista} · {v.veiculo} · {v.hora}</p>
        </div>
      </div>
      {!v.paradas.length && <div className={s.vazio}>
        <MapPin />
        <p>Adicione uma parada para ver o roteiro.</p>
      </div>}
      {v.paradas.map((p, i) => <div className={s.etapa} key={p.local}>
        <span className={s.numero} data-ok={p.visitada}>{p.visitada ? <Check size={18} /> : i + 1}</span>
        <article className={s.cartao}>
          <header className={s.paradaHeader}>
            <div className={s.tituloLocal}>
              <h3>{p.local}</h3>
              <small>{p.visitada ? "Parada registrada" : v.fase === "rota" && proxima?.local === p.local ? "Próxima parada" : "Parada " + (i + 1)}</small>
            </div>
            <button className={s.link} onClick={() => verVia({
              local: p.local
            })}>
              <FileText size={15} />
              {estado.documentos && p.romaneios.length ? "Roteiro da parada" : "Via da parada"}
            </button>
          </header>
          {p.romaneios.map(id => <div className={s.linha} key={id}>
            <TipoItem tipo="entrega" />
            <div className={s.flex1}>
              {estado.documentos ? <a className={s.link} target="_blank" rel="noopener" href={"/api/expedicao/romaneios/" + documento(estado, id).documentoId + "/pdf"}>{id} · {documento(estado, id).prod}</a> : <b>{id} · {documento(estado, id).prod}</b>}
              <small>
                {contarVolumes(volumesRom(estado, id))}
              </small>
            </div>
          </div>)}
          {p.reservas.map(r => {
            const n = lembrete(estado, r.id);
            return <div className={s.linha} key={n.id}>
              <TipoItem tipo={n.tipo} />
              <div className={s.flex1}>
                <b>{n.nome}</b>
                <small>{r.feito === null ? "Previsto: " + r.quantidade : registro[n.tipo] + " · " + r.feito + " de " + r.quantidade} {n.unidade}{r.linha ? " · no " + r.linha.split("/")[0] : ""}{n.tipo === "coleta" ? " · levar a " + n.destino : ""}</small>
              </div>
            </div>;
          })}
          {podeDespachar && v.fase === "rota" && !p.visitada && <footer className={s.paradaRodape}>
            <button className={s.secundario} onClick={() => abrir({
              modo: "visitar",
              local: p.local
            })}><ClipboardCheck size={16} /> Registrar parada</button>
          </footer>}
        </article>
      </div>)}
    </div>
    <aside className={s.lateral}>
      <section className={s.resumo}>
        <div className={s.resumoHead}>
          <Warehouse size={20} />
          <b>Recebimento das coletas</b>
        </div>
        {!retirados.length ? <p className={s.muted}>As quantidades retiradas aparecem aqui para conferência no destino.</p> : retirados.map(({
          p,
          r,
          n
        }) => <div className={s.receber} key={p.local + n.id}>
            <b>{n.nome}</b>
            <small>{n.destino} · Coleta de {r.feito} {n.unidade}</small>
            <small>{r.recebido} {r.recebido === 1 ? "recebido" : "recebidos"} · {(r.feito ?? 0) - r.recebido} a conferir</small>
            {podeDespachar && r.recebido !== (r.feito ?? 0) && <button className={s.link} onClick={() => abrir({
              modo: "receber",
              local: p.local,
              id: n.id
            })}>Confirmar recebimento <ArrowRight size={14} /></button>}
          </div>)}
      </section>
      {podeDespachar && v.fase === "preparo" && v.paradas.length > 0 && <button className={s.primario} onClick={() => abrir({
        modo: "despachar"
      })}><ClipboardCheck size={17} /> Revisar saída</button>}
      {podeDespachar && v.fase === "rota" && <>
        <button disabled={!!proxima || falta} className={s.primario} onClick={() => fazer({
          tipo: "concluir",
          viagem: v.id
        }, "Viagem concluída.")}><Flag size={16} /> Concluir viagem</button>
        {(proxima || falta) && <p className={s.ajuda}>{proxima ? "Registre as paradas para concluir a viagem." : "Confira as coletas no destino para concluir a viagem."}</p>}
      </>}
    </aside>
  </div>;
}
export function ViaImpressa({
  estado,
  viagem: v,
  via,
  voltar
}: {
  estado: Estado;
  viagem: Viagem;
  via: Via;
  voltar: () => void;
}) {
  const rota = via === "roteiro",
    paradas = rota ? v.paradas : v.paradas.filter(p => p.local === via.local);
  const doc = !rota ? via.doc : undefined;
  const comOriginais = !!estado.documentos && paradas.some(p => p.romaneios.length > 0);
  return <main className={s.impressao}>
    <div className={s.acoesImpressao}>
      <button className={s.secundario} onClick={voltar}><ArrowLeft size={16} /> Voltar</button>
      <button className={s.primario} onClick={() => window.print()}><Printer size={16} /> Imprimir</button>
    </div>
    <article className={s.folha}>
      <div className={s.cabFolha}>
        <strong>Concept<span>21</span></strong>
        <small>{estado.documentos ? "Homologação · Expedição" : "Homologação · Dados fictícios"}</small>
      </div>
      <h1>{rota ? "Roteiro do motorista" : doc ? "Romaneio " + doc : comOriginais ? "Roteiro da parada" : "Via da parada"}</h1>
      <p>{rota ? codigo(v.id) + " · " + v.motorista + " · " + v.veiculo : paradas[0]?.local} · {dataBR(v.dia)}</p>
      {rota && <p>Saída {v.hora} · {fases[v.fase]}</p>}
      {paradas.map((p, i) => <section key={p.local}>
        <h2>{rota ? i + 1 + ". " : ""}{p.local}</h2>
        {p.romaneios.filter(id => !doc || id === doc).map(id => <div key={id} className={s.romImpresso}>
          <h3>{id} · {documento(estado, id).prod}</h3>
          {comOriginais && <a className={s.acoesImpressao} target="_blank" rel="noopener" href={"/api/expedicao/romaneios/" + documento(estado, id).documentoId + "/pdf"}>Abrir romaneio emitido</a>}
          {documento(estado, id).itens.map(row => <p key={row.id}>{row.nome} · {row.quantidade} {row.unidade} · {row.volumes} vol.</p>)}
        </div>)}
        {!doc && p.reservas.filter(r => !r.linha && (rota || lembrete(estado, r.id).tipo !== "tarefa")).map(r => {
          const n = lembrete(estado, r.id);
          return <p key={r.id}><b>{nomesTipo[n.tipo]}</b> · {n.nome} · {r.feito === null ? "previsto " + r.quantidade : registro[n.tipo] + " · " + r.feito + " de " + r.quantidade} {n.unidade}{n.tipo === "coleta" && rota ? " → " + n.destino : ""}</p>;
        })}
        <p className={s.muted}>{contarVolumes(doc ? volumesRom(estado, doc) : volumesParada(estado, p))} de entrega</p>
      </section>)}
      {!rota && !comOriginais && <div className={s.assinaturas}>
        <p>Ressalvas da conferência</p>
        <div />
        <div />
        <p>Nome e assinatura de quem conferiu</p>
        <div />
      </div>}
    </article>
  </main>;
}
