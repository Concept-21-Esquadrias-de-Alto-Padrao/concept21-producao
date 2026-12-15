import Image from "next/image";
import { ArrowDownLeft, ArrowUpRight, ClipboardList, CornerDownLeft, MapPin, Package, Truck } from "lucide-react";
import type { DadosRoteiro, ParadaRoteiro } from "./dados-roteiro";
import s from "./folha-roteiro.module.css";

const tipos = {
  entrega: { nome: "Entregar", Icone: ArrowUpRight },
  coleta: { nome: "Buscar", Icone: ArrowDownLeft },
  tarefa: { nome: "Fazer", Icone: ClipboardList }
};
function FichaParada({ parada, total, carga }: { parada: ParadaRoteiro; total: number; carga: string }) {
  const { numero, tipo, endereco, varios, linhas } = parada;
  return <table className={s.parada} aria-label={"Parada " + numero + " · " + parada.nome}>
    <colgroup><col className={s.colAcao} /><col /><col className={s.colQtd} /></colgroup>
    <thead><tr><th colSpan={3}>
      <div className={s.cabParada}>
        <span className={s.numero}>{String(numero).padStart(2, "0")}</span>
        <div className={s.local}>
          <div className={s.metaParada}>Parada {numero} de {total}{tipo ? " · " + tipo : ""}<span className={s.refFolha}> · {carga}</span></div>
          <h2>{parada.nome}</h2>
          <div className={s.endereco}><MapPin size={13} aria-hidden="true" />
            {varios ? "Endereços indicados junto aos romaneios" : endereco || <>Endereço ou referência <span className={s.linhaEndereco} /></>}
          </div>
        </div>
      </div>
    </th></tr></thead>
    <tbody>{linhas.map((linha, indice) => {
      const { Icone, nome } = tipos[linha.tipo];
      return <tr key={indice} className={s.linhaAcao}>
        <td><span className={s.acao} data-tipo={linha.tipo}><Icone size={16} aria-hidden="true" />{nome}</span></td>
        <td><div className={s.item}>
          {linha.docId ? <a target="_blank" rel="noopener" href={"/api/expedicao/romaneios/" + linha.docId + "/pdf"}>{linha.nome}</a> : <strong>{linha.nome}</strong>}
          {linha.detalhe && <span className={s.detalhe}>{linha.detalhe}</span>}
        </div>{linha.notas?.map((n, i) => <div className={s.nota} key={i}>{n}</div>)}</td>
        <td className={s.quantidade}>{linha.quantidade}</td>
      </tr>;
    })}{!linhas.length && <tr><td colSpan={3} className={s.semItens}>Parada em preparação</td></tr>}</tbody>
  </table>;
}
export function FolhaRoteiro({ roteiro }: { roteiro: DadosRoteiro }) {
  const { titulo, carga, ambiente, paradas, totalParadas } = roteiro;
  return <article className={s.folha} aria-label={titulo}>
    <header className={s.cabecalho}>
      <div className={s.marca}>
        <Image src="/expedicao-piloto/concept21.svg" width={157} height={25} alt="Concept21 Aluminium" unoptimized />
        <span>Expedição <i /> {ambiente}</span>
      </div>
      <div className={s.titulo}>
        <h1>{titulo}</h1>
        <div className={s.carga}><span>Carga</span><strong>{carga}</strong></div>
      </div>
      <dl className={s.viagem}>
        <div><dt>Data da viagem</dt><dd>{roteiro.data}</dd></div>
        <div><dt>{roteiro.tipoSaida}</dt><dd>{roteiro.saida}</dd></div>
        <div><dt>Motorista</dt><dd>{roteiro.motorista}</dd></div>
        <div><dt>Veículo</dt><dd>{roteiro.veiculo}</dd></div>
      </dl>
    </header>
    <div className={s.origem}>
      <span><Truck size={19} aria-hidden="true" /><b>Origem</b> {roteiro.origem}</span>
      <span><Package size={16} aria-hidden="true" />{roteiro.resumoSaida}</span>
    </div>
    {roteiro.percurso.length > 0 && <nav className={s.percurso} aria-label="Sequência das paradas">
      <ol>{roteiro.percurso.map(p => <li key={p.numero}><span>{String(p.numero).padStart(2, "0")}</span>{p.nome}</li>)}</ol>
    </nav>}
    {paradas.map(parada => <FichaParada key={parada.nome} parada={parada} total={totalParadas} carga={carga} />)}
    {!paradas.length && <p className={s.semItens}>As paradas aparecem aqui quando a carga é montada.</p>}
    <section className={s.volta}>
      <CornerDownLeft size={21} aria-hidden="true" /><div>
        <h2>Anotações para a Expedição <span>(se houver)</span></h2>
        <p>Material que voltou, coleta parcial ou ocorrência na viagem.</p>
        <div className={s.pautas} aria-hidden="true"><i /><i /></div>
      </div>
    </section>
  </article>;
}
