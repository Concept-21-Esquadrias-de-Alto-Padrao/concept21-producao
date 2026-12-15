import Image from "next/image";
import { ClipboardList, MapPin, PackageMinus, PackagePlus, PencilLine } from "lucide-react";
import { cabeEmDuasColunas, gruposDaParada, nomeDaAcao, type DadosRoteiro, type GrupoRoteiro, type LinhaRoteiro, type ParadaRoteiro } from "./dados-roteiro";
import { CaminhaoDoRoteiro } from "./caminhao-roteiro";
import s from "./folha-roteiro.module.css";

const icones = { entrega: PackageMinus, coleta: PackagePlus, tarefa: ClipboardList };

function Material({ linha }: { linha: LinhaRoteiro }) {
  const via = linha.docId ? "/api/expedicao/romaneios/" + linha.docId + "/pdf" : undefined;
  const documento = (texto: string) => via ? <a href={via} target="_blank" rel="noopener">{texto}</a> : texto;
  const referencias = <>
    {linha.referenciaDoc && <div className={s.documento}>{documento(linha.referenciaDoc)}</div>}
    {linha.detalhe && <div>{linha.detalhe}</div>}
    {linha.notas?.map((nota, i) => <div key={i}>{nota}</div>)}
  </>;
  if (linha.embalagens) return <li className={s.material} data-embalagens="true">
    {linha.embalagens.map((e, i) => <div className={s.embalagem} key={e.itemId ?? i}>
      <div><strong>{e.nome}</strong>{e.etiqueta && <small>Etiqueta {e.etiqueta}</small>}</div>
      <span className={s.quantidade}>{e.quantidade}</span>
    </div>)}
    <div className={s.descricao}>{referencias}</div>
  </li>;
  return <li className={s.material}>
    <div className={s.descricao}>
      <strong>{via && !linha.referenciaDoc ? documento(linha.nome) : linha.nome}</strong>
      {referencias}
    </div>
    {linha.quantidade && <span className={s.quantidade}>{linha.quantidade}</span>}
  </li>;
}

function GrupoDeAcao({ grupo }: { grupo: GrupoRoteiro }) {
  const Icone = icones[grupo.tipo];
  return <section className={s.grupo} data-acao={grupo.tipo} aria-label={nomeDaAcao[grupo.tipo]}>
    <h3><span><Icone size={18} strokeWidth={2.3} aria-hidden="true" /></span>{nomeDaAcao[grupo.tipo]}</h3>
    <ul>{grupo.linhas.map((l, i) => <Material key={i} linha={l} />)}</ul>
  </section>;
}

function Parada({ parada, total }: { parada: ParadaRoteiro; total: number }) {
  const grupos = gruposDaParada(parada.linhas);
  return <li className={s.parada} aria-label={"Parada " + parada.numero + " de " + total}>
    <header className={s.cabParada}>
      <span className={s.numero} aria-hidden="true">{String(parada.numero).padStart(2, "0")}</span>
      <div className={s.local}>
        {parada.tipo && <span className={s.tipo}>{parada.tipo}</span>}
        <h2>{parada.nome}</h2>
        <p className={s.endereco}><MapPin size={15} aria-hidden="true" />
          <span>{parada.varios ? "Endereço em cada romaneio" : parada.endereco || <>Endereço a confirmar <i /></>}</span>
        </p>
      </div>
      {parada.volumesEntrega > 0 && <div className={s.descarga}>
        <b>{parada.volumesEntrega} {parada.volumesEntrega === 1 ? "volume" : "volumes"}</b><span>para descarregar</span>
      </div>}
    </header>
    <div className={s.conteudo} data-duplo={cabeEmDuasColunas(grupos)}>
      {grupos.map(g => <GrupoDeAcao key={g.tipo} grupo={g} />)}
      {!grupos.length && <p className={s.vazio}>Parada em preparação</p>}
    </div>
  </li>;
}

export function FolhaRoteiro({ roteiro: r }: { roteiro: DadosRoteiro }) {
  return <article className={s.folha} aria-label={r.titulo}>
    <header className={s.cabecalho}>
      <div className={s.marca}>
        <Image src="/expedicao-piloto/concept21.svg" width={156} height={25} alt="Concept21 Aluminium" unoptimized />
        <span>Expedição <i /> {r.ambiente}</span>
      </div>
      <div className={s.titulo}><h1>{r.titulo}</h1><div className={s.carga}><span>Carga</span><strong>{r.carga}</strong></div></div>
      <div className={s.partida}>
        <div className={s.base}><CaminhaoDoRoteiro /><div><span>Origem</span><strong>{r.origem}</strong></div></div>
        <div className={s.metrica}>{r.volumesSaida > 0 ? <><b>{r.volumesSaida}</b><span>{r.resumoSaida.replace(/^\d+\s+/, "")}</span></> : <strong>{r.resumoSaida}</strong>}</div>
        <div className={s.metrica}>{r.apenasParada && r.paradas[0] ? <strong>Parada {r.paradas[0].numero} de {r.totalParadas}</strong> : <><b>{r.totalParadas}</b><span>{r.totalParadas === 1 ? "parada" : "paradas"}</span></>}</div>
      </div>
      <dl className={s.viagem}>
        <div><dt>Data</dt><dd>{r.data}</dd></div><div><dt>{r.tipoSaida}</dt><dd>{r.saida}</dd></div>
        <div><dt>Motorista</dt><dd>{r.motorista}</dd></div><div><dt>Veículo</dt><dd>{r.veiculo}</dd></div>
      </dl>
    </header>
    <ol className={s.trajeto} aria-label="Paradas da viagem">
      {r.paradas.map(p => <Parada key={p.numero} parada={p} total={r.totalParadas} />)}
    </ol>
    {!r.paradas.length && <p className={s.vazio}>As paradas aparecem quando a carga é montada.</p>}
    <aside className={s.recado}><PencilLine size={18} aria-hidden="true" /><div><h2>Recado para a Expedição <small>(se houver)</small></h2><i /><i /></div></aside>
  </article>;
}
