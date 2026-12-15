"use client";

import { useState } from "react";
import { ListChecks, Plus, Search } from "lucide-react";
import { codigo, normalizar, previsao, saldo, type Estado, type Viagem } from "./modelo";
import { TipoItem, type Abrir } from "./interface";
import s from "./carga.module.css";
const realizado = { entrega: "embarcado", coleta: "coletado", tarefa: "feito" };
export function Pendencias({
  estado,
  viagem,
  abrir
}: {
  estado: Estado;
  viagem: Viagem;
  abrir: Abrir;
}) {
  const [busca, procurar] = useState(""),
    [filtro, filtrar] = useState("abertos");
  const itens = estado.lembretes.filter(n => {
    const q = saldo(estado, n);
    return (filtro === "todos" || (filtro === "disponiveis" ? q.disponivel : filtro === "concluidos" ? q.concluido : !q.concluido)) && normalizar([n.nome, n.local, n.destino, n.referencia].join(" ")).includes(normalizar(busca));
  });
  return <section>
    <div className={s.ferramentas}>
      <label className={s.busca}>
        <Search size={17} />
        <input aria-label="Buscar lembretes" placeholder="Buscar item, obra ou fornecedor" value={busca} onChange={e => procurar(e.target.value)} />
      </label>
      <select aria-label="Filtrar lembretes" value={filtro} onChange={e => filtrar(e.target.value)}>
        <option value="abertos">Em aberto</option>
        <option value="disponiveis">Disponíveis para uma carga</option>
        <option value="concluidos">Concluídos</option>
        <option value="todos">Todos os lembretes</option>
      </select>
    </div>
    <div className={s.gridPend}>
      {itens.map(n => {
        const q = saldo(estado, n),
          loc = estado.locais.find(l => l.nome === n.local);
        const reservadas = estado.viagens.filter(v => v.paradas.some(p => p.reservas.some(r => r.id === n.id && r.feito === null))).map(v => codigo(v.id));
        const aqui = viagem.paradas.some(p => p.reservas.some(r => r.id === n.id));
        return <article className={s.pendencia} key={n.id}>
          <div className={s.pendTopo}>
            <TipoItem tipo={n.tipo} />
            {loc?.encerrada && <span className={s.pilula}>Obra finalizada</span>}
          </div>
          <h3>{n.nome}</h3>
          <div className={s.detalhes}>
            <span>{n.local || "Local a definir"}{n.tipo === "coleta" ? " → " + n.destino : ""}</span>
            {n.referencia && <small>{n.referencia}</small>}
          </div>
          <div className={s.saldos}>
            {q.livre === null ? <span>{q.concluido ? "Coleta concluída" : reservadas.length ? "Reservada" : "Disponível para coleta"}</span> : <>
              <span><strong>{q.livre}</strong> {q.livre === 1 ? "livre" : "livres"}</span>
              <span><strong>{q.reservado}</strong> {q.reservado === 1 ? "reservado" : "reservados"}</span>
            </>}
            <span><strong>{q.feito}</strong> {realizado[n.tipo]}{q.feito === 1 ? "" : "s"}</span>
          </div>
          <div className={s.pendRodape}>
            <small>{previsao(n.quantidade, n.unidade)}{reservadas.length ? " · " + reservadas.join(", ") : ""}</small>
            {q.disponivel && viagem.fase === "preparo" && !aqui && <button className={s.link} onClick={() => abrir({
              modo: "reservar",
              id: n.id
            })}><Plus size={15} /> Incluir na carga</button>}
            {q.disponivel && aqui && viagem.fase === "preparo" && <small>Saldo para outra viagem</small>}
          </div>
        </article>;
      })}
    </div>
    {!itens.length && <div className={s.vazio}>
      <ListChecks size={30} />
      <h3>Nenhum lembrete neste filtro</h3>
      <button className={s.link} onClick={() => {
        procurar("");
        filtrar("todos");
      }}>Ver todos</button>
    </div>}
  </section>;
}
