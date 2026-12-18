"use client";

import { ArrowLeft, ClipboardCheck, FileText, MapPin, Printer, Warehouse } from "lucide-react";
import { documento, itensParaRetorno, lembrete, nomesTipo, podeConcluirEntregas, previsao, volumesParada, volumesRom, type Estado, type Lembrete, type Reserva, type Viagem } from "./modelo";
import { contarVolumes, dataBR, momentoBR, TipoItem, type Abrir, type Via } from "./interface";
import s from "./carga.module.css";
function detalheReserva(n: Lembrete, r: Reserva) {
  if (r.feito === null) return r.quantidade === null ? "Quantidade a conferir" : "Previsto: " + previsao(r.quantidade, n.unidade);
  if (n.tipo === "entrega") return "Embarque confirmado · " + previsao(r.feito, n.unidade);
  if (r.feito === 0) return n.tipo === "coleta" ? "Nada recebido · coleta pendente" : "Tarefa pendente";
  if (n.tipo === "tarefa") return "Realizado · " + previsao(r.feito, n.unidade);
  if (r.recebido < r.feito) return "Retirado: " + previsao(r.feito, n.unidade) + " · recebido: " + r.recebido;
  return "Recebido: " + previsao(r.recebido, n.unidade) + (r.faltaBuscar ? " · ainda falta buscar material" : "");
}
type Props = {
  podeDespachar: boolean;
  estado: Estado;
  viagem: Viagem;
  abrir: Abrir;
  verVia: (a: Via) => void;
};
export function AcaoAposSaida({ concluir, abrir }: { concluir: boolean; abrir: Abrir }) {
  return concluir
    ? <button className={s.primario} onClick={() => abrir({ modo: "concluir" })}><ClipboardCheck size={17} /> Concluir viagem</button>
    : <button className={s.primario} onClick={() => abrir({ modo: "retorno" })}><Warehouse size={17} /> Registrar retorno</button>;
}
export function Roteiro({
  estado,
  podeDespachar,
  viagem: v,
  abrir,
  verVia
}: Props) {
  const pendentes = itensParaRetorno(estado, v);
  const concluir = podeConcluirEntregas(estado, v);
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
        <span className={s.numero}>{i + 1}</span>
        <article className={s.cartao}>
          <header className={s.paradaHeader}>
            <div className={s.tituloLocal}>
              <h3>{p.local}</h3>
              <small>{estado.locais.find(l => l.nome === p.local)?.tipo}</small>
            </div>
            <button className={s.link} onClick={() => verVia({ local: p.local, doMotorista: true })}>
              <FileText size={15} /> Roteiro da parada
            </button>
            {(!estado.documentos || !p.romaneios.length) &&
              (p.romaneios.length > 0 || p.reservas.some(r => lembrete(estado, r.id).tipo === "entrega")) &&
              <button className={s.link} onClick={() => verVia({ local: p.local })}>Via de conferência</button>}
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
                <small>{detalheReserva(n, r)}{r.linha ? " · no " + r.linha.split("/")[0] : ""}{n.tipo === "coleta" ? " · levar a " + n.destino : ""}</small>
              </div>
            </div>;
          })}
        </article>
      </div>)}
    </div>
    <aside className={s.lateral}>
      <section className={s.resumo}>
        <div className={s.resumoHead}>
          <Warehouse size={20} />
          <b>Registros da Expedição</b>
        </div>
        <div className={s.receber}>
          <b>{v.fase === "preparo" ? "Saída prevista" : "Saída física registrada"}</b>
          <small>{v.saidaEm ? momentoBR(v.saidaEm) : v.fase === "preparo" ? dataBR(v.dia) + " · " + v.hora : "Registrada no histórico desta carga"}</small>
        </div>
        {v.retornos?.map((evento, idx) => <div className={s.receber} key={idx}>
          <b>Retorno · {momentoBR(evento.em)}</b>
          {evento.itens.map(i => {
            const n = lembrete(estado, i.id);
            return <small key={i.id}>{n.nome} · {previsao(i.quantidade, n.unidade)}{i.faltaBuscar ? " · pendente" : ""}</small>;
          })}
          {evento.avulso && <small>{evento.avulso.nome} · {previsao(evento.avulso.quantidade, evento.avulso.unidade)}</small>}
          {evento.observacao && <small>{evento.observacao}</small>}
        </div>)}
        {v.fase === "preparo" && podeDespachar && v.paradas.length > 0 && <button className={s.primario} onClick={() => abrir({ modo: "despachar" })}>
          <ClipboardCheck size={17} /> Revisar saída
        </button>}
        {v.concluidaEm && <div className={s.receber}>
          <b>Viagem concluída</b><small>{momentoBR(v.concluidaEm)}</small>
        </div>}
        {v.fase !== "preparo" && !v.concluidaEm && <>
          {concluir ? <p className={s.ajuda}>Conclua a viagem após a confirmação das entregas.</p> :
            <p className={s.ajuda}>{pendentes.length ? "A equipe pode conferir as coletas e ocorrências na volta do veículo." : "Se voltar algum material ou houver uma ocorrência, registre aqui."}</p>}
          {podeDespachar && <AcaoAposSaida concluir={concluir} abrir={abrir} />}
          {podeDespachar && concluir && <button className={s.link} onClick={() => abrir({ modo: "retorno" })}>
            Registrar retorno de material ou ocorrência
          </button>}
        </>}
      </section>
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
  via: Exclude<Via, "roteiro">;
  voltar: () => void;
}) {
  const paradas = v.paradas.filter(p => p.local === via.local);
  const doc = via.doc;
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
      <h1>{doc ? "Romaneio " + doc : comOriginais ? "Roteiro da parada" : "Via da parada"}</h1>
      <p>{paradas[0]?.local} · {dataBR(v.dia)}</p>
      {paradas.map(p => <section key={p.local}>
        <h2>{p.local}</h2>
        {p.romaneios.filter(id => !doc || id === doc).map(id => <div key={id} className={s.romImpresso}>
          <h3>{id} · {documento(estado, id).prod}</h3>
          {comOriginais && <a className={s.acoesImpressao} target="_blank" rel="noopener" href={"/api/expedicao/romaneios/" + documento(estado, id).documentoId + "/pdf"}>Abrir romaneio emitido</a>}
          {documento(estado, id).itens.map(row => <p key={row.id}>{row.nome} · {row.quantidade} {row.unidade} · {row.volumes} vol.</p>)}
        </div>)}
        {!doc && p.reservas.filter(r => !r.linha && lembrete(estado, r.id).tipo !== "tarefa").map(r => {
          const n = lembrete(estado, r.id);
          return <p key={r.id}><b>{nomesTipo[n.tipo]}</b> · {n.nome} · {detalheReserva(n, r)}</p>;
        })}
        <p className={s.muted}>{contarVolumes(doc ? volumesRom(estado, doc) : volumesParada(estado, p))} de entrega</p>
      </section>)}
      {!comOriginais && <div className={s.assinaturas}>
        <p>Ressalvas da conferência</p>
        <div />
        <div />
        <p>Nome e assinatura de quem conferiu</p>
        <div />
      </div>}
    </article>
  </main>;
}
