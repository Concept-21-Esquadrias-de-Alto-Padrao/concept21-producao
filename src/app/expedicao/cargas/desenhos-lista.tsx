import { formatDate } from "@/lib/utils";
import { comCarga, filtroDesenhos, type MotivoDesenho, type PendenciaDesenho } from "./desenhos-modelo";
import s from "../montar-carga/carga.module.css";

const motivos: Record<MotivoDesenho, string> = {
  sem_pdf: "Falta o PDF Itens da Obra",
  sem_codigo: "Código ausente no PDF",
  duplicado: "Código repetido",
  sem_imagem: "Desenho não identificado no PDF",
  divergente: "Medidas ou ambiente divergentes",
};

export function ListaDesenhos({ prods, podeVincular, carga }: { prods: PendenciaDesenho[] | null; podeVincular: boolean; carga?: string }) {
  if (!prods) return <div className={s.desenhosEstado} role="alert">
    Não foi possível consultar os desenhos. <a href={comCarga(filtroDesenhos, carga)}>Tentar novamente</a>
  </div>;
  if (!prods.length) return <p className={s.desenhosEstado} role="status">Nenhuma peça manual com desenho a conferir nas PRODs em aberto.</p>;
  const quantidade = prods.reduce((soma, p) => soma + p.quantidade, 0);
  return <section aria-label="PRODs com desenhos a conferir">
    <p className={s.desenhosTotal}>{prods.length} {prods.length === 1 ? "PROD" : "PRODs"} · {quantidade} {quantidade === 1 ? "peça" : "peças"} a conferir</p>
    <ul className={s.desenhosLista}>
      {prods.map(p => {
        const ficha = comCarga(`/prods/${encodeURIComponent(p.id)}?origem=desenhos`, carga);
        return <li key={p.id}>
          <div><small>Entrega prevista</small>{p.entrega ? <time dateTime={p.entrega}>{formatDate(p.entrega)}</time> : <strong>Sem previsão</strong>}</div>
          <div><h2>{p.obra || p.contrato} · <span>PROD {p.numero}</span></h2>
            {p.obra && <small>Contrato {p.contrato}</small>}
          </div>
          <div><strong>{p.quantidade} {p.quantidade === 1 ? "peça" : "peças"} a conferir</strong>
            <small>{(Object.keys(motivos) as MotivoDesenho[]).filter(m => p.motivos.has(m)).map(m => motivos[m]).join(" · ")}</small>
          </div>
          <div className={s.desenhosAcoes}>
            {podeVincular && p.motivos.has("sem_pdf") && <a href={ficha + "&abrir=pdf#vincular-pdf-desenhos"}>Vincular PDF</a>}
            <a href={ficha + "#desenhos-manuais"}>Conferir peças</a>
          </div>
        </li>;
      })}
    </ul>
  </section>;
}
