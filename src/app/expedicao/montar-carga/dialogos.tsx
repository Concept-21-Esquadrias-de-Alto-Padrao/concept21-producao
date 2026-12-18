"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { ArrowRight, FileText, ListChecks, MapPin, Plus, Search } from "lucide-react";
import { codigo, documento, fabrica, lembrete, normalizar, paraEmbarcar, catalogo, disponivel, legendaDocumento, itensParaRetorno, previsao, saldo, viagensDoRom, volumesRom, type Acao, type Estado, type Local, type Tipo, type Viagem } from "./modelo";
import { CaixaDialogo, TipoItem, type Abrir, type Dialogo, type Fazer } from "./interface";
import s from "./carga.module.css";
type Props = {
  d: Dialogo;
  estado: Estado;
  v: Viagem;
  fechar: () => void;
  abrir: Abrir;
  fazer: Fazer;
  erro: string;
  ocupado: boolean;
  selecionar: (id: number) => void;
  irRoteiro: () => void;
};
const texto = (f: FormData, campo: string) => String(f.get(campo) ?? "").trim();
const quantidadeOpcional = (f: FormData, campo: string) => {
  const valor = texto(f, campo);
  return valor === "" ? null : Number(valor);
};
function Botoes({
  fechar,
  ocupado,
  children
}: {
  fechar: () => void;
  ocupado: boolean;
  children: ReactNode;
}) {
  return <div className={s.dialogAcoes}>
    <button className={s.secundario} type="button" onClick={fechar}>Voltar</button>
    <button className={s.primario} disabled={ocupado} type="submit">{children}</button>
  </div>;
}
export function Formularios({
  d,
  estado,
  v,
  fechar,
  abrir,
  fazer,
  erro,
  ocupado,
  selecionar,
  irRoteiro
}: Props) {
  const [guia, aba] = useState(d.modo === "incluir" ? d.guia : "rom");
  const [local, escolherLocal] = useState("local" in d ? d.local || "" : "");
  const [busca, procurar] = useState(""),
    [tipo, trocarTipo] = useState<Tipo>("entrega"),
    [linha, vincular] = useState("");
  const [modoNovoDestino, mudarClasse] = useState<Local["tipo"]>("Obra");
  const [outroMaterial, incluirOutro] = useState(false);
  const locais = <datalist id="locais-carga">
    {estado.locais.map(l => <option key={l.nome} value={l.nome}>{l.tipo}{l.encerrada ? " finalizada" : ""}</option>)}
  </datalist>;
  const localInput = (nome: string, valor?: string, requerido = false) => <input name={nome} list="locais-carga" defaultValue={valor} maxLength={90} required={requerido} placeholder="Escolha ou digite um local" />;
  const acao = async (a: Acao | "reiniciar", msg: string, apos?: (s: Estado) => void) => {
    const novo = await fazer(a, msg);
    if (novo) {
      fechar();
      apos?.(novo);
    }
  };
  const formulario = (fn: (f: FormData) => void) => (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    fn(new FormData(e.currentTarget));
  };
  const botoes = (rotulo: string) => <Botoes fechar={fechar} ocupado={ocupado}>{rotulo}</Botoes>;
  const paradaAtual = "local" in d ? v.paradas.find(p => p.local === d.local) : undefined;
  const desatualizado = d.modo === "remover" && !paradaAtual || d.modo === "reservar" && !estado.lembretes.some(n => n.id === d.id);
  if (desatualizado) return <CaixaDialogo titulo="A carga foi atualizada" fechar={fechar} erro="">
    <p>Feche esta janela para consultar a composição atual.</p>
  </CaixaDialogo>;
  let titulo = "",
    conteudo: ReactNode;
  if (d.modo === "porProd") {
    titulo = "Adicionar romaneio por PROD";
    const escolhido = d.doc ? catalogo(estado).find(r => r.documentoId === d.doc) : undefined;
    const alocada = escolhido && viagensDoRom(estado, escolhido.id);
    const consulta = !!escolhido && (!!alocada || !disponivel(escolhido));
    if (consulta) titulo = "Romaneio da PROD";
    const livres = catalogo(estado).filter(r => disponivel(r) && !viagensDoRom(estado, r.id) && (!d.prod || r.prodId === d.prod) && (!d.doc || r.documentoId === d.doc));
    const emPreparo = estado.viagens.filter(v => v.fase === "preparo");
    conteudo = <form onSubmit={formulario(f => {
      const viagem = Number(f.get("carga"));
      void acao({
        tipo: "rom",
        viagem,
        doc: texto(f, "doc")
      }, "Romaneio acrescentado à parada de destino.", () => selecionar(viagem));
    })}>
      {escolhido && <div className={s.focoItem}>
        <h3>{escolhido.id}</h3>
        <small>{escolhido.prod} · {escolhido.local}</small>
        {alocada ? <button type="button" className={s.link} onClick={() => {
          fechar();
          selecionar(alocada.id);
        }}>Abrir carga {codigo(alocada.id)}</button> : escolhido.situacao && <small>{legendaDocumento[escolhido.situacao]}</small>}
        {escolhido.temVia && escolhido.situacao !== "cancelado" && <a className={s.link} href={"/api/expedicao/romaneios/" + escolhido.documentoId + "/pdf"} target="_blank" rel="noopener">Abrir PDF do romaneio</a>}
      </div>}
      {consulta ? <div className={s.dialogAcoes}>
        <button type="button" className={s.secundario} onClick={fechar}>Voltar</button>
      </div> : <>
        <p className={s.nota}>Escolha o romaneio e a viagem em que ele vai embarcar.</p>
        <label>Romaneio da PROD<select name="doc" required>
          {!livres.length && <option value="">Nenhum romaneio disponível para embarque</option>}
          {livres.map(r => <option key={r.id} value={r.id}>{r.id} · {r.prod} · {r.local}</option>)}
        </select></label>
        <label>Carga em preparação<select name="carga" required defaultValue={emPreparo.some(t => t.id === v.id) ? v.id : emPreparo[0]?.id}>
          {!emPreparo.length && <option value="">Crie uma carga em preparação</option>}
          {emPreparo.map(t => <option key={t.id} value={t.id}>{codigo(t.id)} · {t.veiculo} · {t.hora}</option>)}
        </select></label>
        {!emPreparo.length && <button type="button" className={s.link} onClick={() => abrir({
          modo: "nova",
          voltarPara: d
        })}>Criar nova carga</button>}
        <Botoes fechar={fechar} ocupado={ocupado || !livres.length || !emPreparo.length}>Adicionar à carga</Botoes>
      </>}
    </form>;
  } else if (d.modo === "nova" || d.modo === "editar") {
    const nova = d.modo === "nova";
    titulo = nova ? "Nova carga" : "Dados da viagem";
    conteudo = <form onSubmit={formulario(f => void acao({
      tipo: nova ? "nova" : "editar",
      viagem: v.id,
      dados: {
        motorista: texto(f, "motorista"),
        veiculo: texto(f, "veiculo"),
        dia: texto(f, "dia"),
        hora: texto(f, "hora")
      }
    }, nova ? "Carga criada. Agora escolha a primeira parada." : "Dados da viagem atualizados.", s => {
      if (nova) {
        selecionar(s.viagens.at(-1)!.id);
        if (d.modo === "nova" && d.voltarPara) abrir(d.voltarPara);
      }
    }))}>
      <label>Motorista<input name="motorista" required maxLength={80} defaultValue={nova ? "" : v.motorista} placeholder="Nome do motorista" /></label>
      <label>Veículo<input name="veiculo" required maxLength={80} defaultValue={nova ? "" : v.veiculo} placeholder="Veículo ou identificação da frota" /></label>
      <div className={s.dupla}>
        <label>Dia da viagem<input name="dia" type="date" required defaultValue={v.dia} /></label>
        <label>Saída prevista<input type="time" name="hora" required defaultValue={v.hora} /></label>
      </div>
      {botoes(nova ? "Criar carga" : "Salvar alterações")}
    </form>;
  } else if (d.modo === "novoLembrete") {
    titulo = "Novo lembrete";
    conteudo = <form onSubmit={formulario(f => void acao({
      tipo: "lembrete",
      dados: {
        tipo,
        nome: texto(f, "nome"),
        quantidade: quantidadeOpcional(f, "quantidade"),
        unidade: texto(f, "unidade") || "volumes",
        local: texto(f, "local"),
        destino: texto(f, "destino"),
        referencia: texto(f, "referencia")
      }
    }, "Lembrete cadastrado na lista."))}>
      <div className={s.escolha} aria-label="Tipo de lembrete">
        {(["entrega", "coleta", "tarefa"] as const).map(t => <button type="button" key={t} aria-pressed={tipo === t} onClick={() => trocarTipo(t)}>
          <TipoItem tipo={t} />
        </button>)}
      </div>
      <label>O que precisa ser feito?<input name="nome" required minLength={2} maxLength={140} placeholder={tipo === "coleta" ? "Ex.: buscar perfis pintados" : "Ex.: levar arremates do quarto"} /></label>
      <div className={s.dupla}>
        <label>{tipo === "coleta" ? "Quantidade prevista (opcional)" : "Quantidade"}<input key={tipo} name="quantidade" type="number" min={1} max={99999} step={1} required={tipo !== "coleta"} defaultValue={tipo === "coleta" ? "" : 1} placeholder={tipo === "coleta" ? "A conferir" : undefined} /></label>
        <label>Unidade<input name="unidade" key={tipo} maxLength={24} required={tipo !== "coleta"} defaultValue={tipo === "tarefa" ? "vez" : tipo === "coleta" ? "volumes" : "un."} list="unidades" /><datalist id="unidades">
          {["un.", "fardos", "barras", "kits", "volumes", "vez"].map(u => <option key={u}>{u}</option>)}
        </datalist></label>
      </div>
      <label>
        {tipo === "coleta" ? "Onde retirar" : "Obra ou local"}
        <small>(opcional)</small>
        {localInput("local")}
      </label>
      {tipo === "coleta" && <label>Levar o material para{localInput("destino", fabrica, true)}</label>}
      <label>Pedido, PROD ou observação <small>(opcional)</small><input name="referencia" maxLength={120} placeholder="Ex.: pedido de pintura 018" /></label>
      {locais}
      {botoes("Salvar lembrete")}
    </form>;
  } else if (d.modo === "incluir") {
    titulo = "Adicionar à carga " + codigo(v.id);
    const docs = catalogo(estado).filter(r => (!local || r.local === local) && normalizar(r.id + " " + r.local + " " + r.prod).includes(normalizar(busca)));
    const lembretes = estado.lembretes.filter(n => (!local || !n.local || n.local === local) && saldo(estado, n).disponivel && normalizar(n.nome + " " + n.local + " " + n.referencia).includes(normalizar(busca)));
    conteudo = <>
      <div className={s.escolha}>
        {([{
          id: "rom",
          nome: "Romaneios",
          icone: FileText
        }, {
          id: "pend",
          nome: "Pendências",
          icone: ListChecks
        }, {
          id: "local",
          nome: "Nova parada",
          icone: MapPin
        }] as const).map(g => <button type="button" key={g.id} aria-pressed={guia === g.id} onClick={() => {
          aba(g.id);
          procurar("");
        }}>
          <g.icone size={16} />
          {g.nome}
        </button>)}
      </div>
      {guia === "local" ? <form onSubmit={formulario(f => void acao({
        tipo: "parada",
        viagem: v.id,
        local: texto(f, "local"),
        classe: modoNovoDestino
      }, "Parada adicionada ao roteiro."))}>
        <label>Tipo de local<select value={modoNovoDestino} onChange={e => mudarClasse(e.target.value as Local["tipo"])}>
          {["Obra", "Fornecedor", "Fábrica", "Outro"].map(t => <option key={t}>{t}</option>)}
        </select></label>
        <label>Nome do local{localInput("local", "", true)}</label>
        {locais}
        {botoes("Adicionar parada")}
      </form> : <>
        <label>Buscar em<select value={local} onChange={e => escolherLocal(e.target.value)}>
          <option value="">Todas as obras e fornecedores</option>
          {estado.locais.map(l => <option key={l.nome} value={l.nome}>{l.nome}{l.encerrada ? " · finalizada" : ""}</option>)}
        </select></label>
        <label className={s.busca}>
          <Search size={16} />
          <input aria-label="Buscar itens para incluir" placeholder="Buscar por nome ou número" value={busca} onChange={e => procurar(e.target.value)} />
        </label>
        <div className={s.selecaoLista}>{guia === "rom" ? docs.map(r => {
          const usada = viagensDoRom(estado, r.id);
          return <div className={s.opcao} key={r.id}>
            <FileText size={18} />
            <div className={s.flex1}>
              <b>{r.id} · {r.prod}</b>
              <small>{r.local} · {volumesRom(estado, r.id)} vol.</small>
              {r.temVia && r.situacao !== "cancelado" && <a className={s.link} href={"/api/expedicao/romaneios/" + r.documentoId + "/pdf"} target="_blank" rel="noopener">Abrir PDF</a>}
            </div>
            {usada ? <small>Na {codigo(usada.id)}</small> : !disponivel(r) ? <small>{r.situacao ? legendaDocumento[r.situacao] : "Indisponível"}</small> : <button className={s.link} onClick={() => acao({
              tipo: "rom",
              viagem: v.id,
              doc: r.id
            }, "Romaneio incluído na parada " + r.local + ".")}><Plus size={15} /> Incluir</button>}
          </div>;
        }) : lembretes.map(n => {
          const aqui = v.paradas.some(p => p.reservas.some(r => r.id === n.id));
          return <div className={s.opcao} key={n.id}>
            <div className={s.flex1}>
              <TipoItem tipo={n.tipo} />
              <b>{n.nome}</b>
              <small>{n.local || "Local a definir"} · {n.quantidade === null ? "Quantidade a conferir" : "Saldo livre de " + saldo(estado, n).livre + " " + n.unidade}</small>
            </div>
            {aqui ? <small>Já nesta carga</small> : <button className={s.link} onClick={() => abrir({
              modo: "reservar",
              id: n.id,
              local
            })}>Escolher <ArrowRight size={14} /></button>}
          </div>;
        })}
          {(guia === "rom" ? !docs.length : !lembretes.length) && <p className={s.muted}>Nenhum item disponível neste filtro.</p>}</div>
        {guia === "rom" && <button className={s.link} onClick={() => abrir({
          modo: "porProd"
        })}><FileText size={15} /> Escolher carga por romaneio</button>}
        {guia === "pend" && <button className={s.link} onClick={() => abrir({
          modo: "novoLembrete"
        })}><Plus size={15} /> Cadastrar novo lembrete</button>}
      </>}
    </>;
  } else if (d.modo === "reservar") {
    const n = lembrete(estado, d.id),
      q = saldo(estado, n),
      p = v.paradas.find(p => p.local === (n.local || local));
    const opcoes = (p?.romaneios ?? []).flatMap(id => documento(estado, id).itens.filter(i => i.unidade === n.unidade).map(i => ({
      id: id + "/" + i.id,
      nome: id + " · " + i.nome
    })));
    titulo = "Incluir lembrete na carga";
    conteudo = <form onSubmit={formulario(f => void acao({
      tipo: "reservar",
      viagem: v.id,
      id: n.id,
      local: n.local || local,
      quantidade: quantidadeOpcional(f, "qtd"),
      volumes: Number(f.get("volumes")),
      linha
    }, "Lembrete reservado na carga " + codigo(v.id) + "."))}>
      <div className={s.focoItem}>
        <TipoItem tipo={n.tipo} />
        <h3>{n.nome}</h3>
        <small>{q.livre === null ? "A quantidade pode ser informada no retorno." : "Saldo disponível de " + q.livre + " " + n.unidade}</small>
      </div>
      {n.local ? <p className={s.nota}>Parada: <b>{n.local}</b></p> : <label>Parada na qual será executado<input list="locais-carga" value={local} onChange={e => {
        escolherLocal(e.target.value);
        vincular("");
      }} required maxLength={90} />{locais}</label>}
      <label>{n.tipo === "coleta" ? "Previsão para esta viagem (opcional)" : "Quantidade nesta viagem (" + n.unidade + ")"}<input type="number" name="qtd" step={1} min={1} max={q.livre ?? 99999} required={n.tipo !== "coleta"} defaultValue={q.livre ?? ""} placeholder="A conferir" /></label>
      {n.tipo === "entrega" && opcoes.length > 0 && <label>Vínculo com o romaneio<select value={linha} onChange={e => vincular(e.target.value)}>
        <option value="">Levar como item avulso</option>
        {opcoes.map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}
      </select></label>}
      {n.tipo === "entrega" && !linha && <label>Volumes que embarcam<input type="number" name="volumes" min={1} max={99999} step={1} defaultValue={1} required /></label>}
      {linha && <p className={s.nota}>Os volumes já estão contados no romaneio.</p>}
      {botoes("Reservar na carga")}
    </form>;
  } else if (d.modo === "despachar") {
    titulo = "Conferir a saída";
    const itens = paraEmbarcar(estado, v);
    conteudo = <form onSubmit={formulario(f => void acao({
      tipo: "partir",
      viagem: v.id,
      conferidos: f.getAll("conferido").map(String)
    }, "Saída registrada. O roteiro está pronto para o motorista.", irRoteiro))}>
      <p className={s.nota}>{itens.length ? "Marque o que está saindo da fábrica nesta viagem." : "Confirme quando o veículo sair da empresa para esta viagem."}</p>
      {itens.map(i => <label className={s.check} key={i.id}>
        <input type="checkbox" name="conferido" value={i.id} required />
        <span>
          <b>{i.nome}</b>
          <small>{i.local} · {i.detalhe}</small>
        </span>
      </label>)}
      {botoes("Confirmar saída")}
    </form>;
  } else if (d.modo === "concluir") {
    titulo = "Concluir viagem " + codigo(v.id);
    conteudo = <form onSubmit={formulario(() => void acao({
      tipo: "concluir", viagem: v.id
    }, "Viagem " + codigo(v.id) + " concluída."))}>
      <p>Confirma que todas as entregas desta carga foram realizadas?</p>
      {botoes("Confirmar conclusão")}
    </form>;
  } else if (d.modo === "retorno") {
    const pendentes = itensParaRetorno(estado, v);
    titulo = "Registrar retorno";
    conteudo = <form onSubmit={formulario(f => {
      const itens = pendentes.flatMap(({ n }) => {
        const quantidade = quantidadeOpcional(f, "q-" + n.id);
        return quantidade === null ? [] : [{ id: n.id, quantidade, faltaBuscar: f.has("f-" + n.id) }];
      });
      void acao({ tipo: "receber", viagem: v.id, dados: { itens,
        avulso: outroMaterial ? { nome: texto(f, "outro"), quantidade: quantidadeOpcional(f, "qOutro"),
          unidade: texto(f, "uOutro") || "volumes" } : null,
        observacao: texto(f, "obs")
      } }, "Retorno registrado pela Expedição.");
    })}>
      {pendentes.length > 0 && <p className={s.nota}>Preencha os itens conferidos. Deixe em branco o que ainda aguarda informação.</p>}
      {pendentes.map(({ n, r, local }) => {
        const legado = r.feito !== null;
        const naFabrica = normalizar(n.destino) === normalizar(fabrica);
        const rotulo = n.tipo === "tarefa" ? "Quantidade realizada" : naFabrica ? "Quantidade recebida na fábrica" : "Quantidade entregue em " + n.destino;
        return <section key={n.id} className={s.itemRetorno}>
          <h3>{n.nome}</h3>
          <small>{local} · {legado ? "Retirada registrada de " + r.feito + " " + n.unidade + " · já recebidos " + r.recebido : previsao(r.quantidade, n.unidade)}</small>
          <label>{rotulo} ({n.unidade})<input type="number" name={"q-" + n.id}
            min={legado ? 1 : 0} max={legado ? r.feito! - r.recebido : n.tipo === "tarefa" ? r.quantidade ?? 99999 : 99999}
            step={1} placeholder={legado ? "Quantidade recebida agora" : n.tipo === "tarefa" ? "Se ficou pendente, informe 0" : "Se nada veio, informe 0"} /></label>
          {n.tipo === "coleta" && n.quantidade === null && !legado && <label className={s.check}>
            <input type="checkbox" name={"f-" + n.id} /> Ainda falta buscar material
          </label>}
        </section>;
      })}
      <label className={s.check}><input type="checkbox" checked={outroMaterial} onChange={e => incluirOutro(e.target.checked)} /> Voltou outro material ou equipamento</label>
      {outroMaterial && <section className={s.itemRetorno}>
        <label>O que voltou?<input name="outro" minLength={2} maxLength={140} required placeholder="Ex.: ventosa que estava na obra" /></label>
        <div className={s.dupla}>
          <label>Quantidade (opcional)<input type="number" name="qOutro" min={1} max={99999} step={1} /></label>
          <label>Unidade<input name="uOutro" maxLength={24} defaultValue="un." /></label>
        </div>
      </section>}
      <label>Ocorrência ou observação (opcional)<textarea name="obs" maxLength={400} rows={2} placeholder="Ex.: o fornecedor ainda vai liberar o restante." /></label>
      {botoes("Salvar retorno")}
    </form>;
  } else if (d.modo === "remover") {
    titulo = "Remover parada desta carga";
    conteudo = <form onSubmit={formulario(() => void acao({
      tipo: "tirarParada",
      viagem: v.id,
      local: d.local
    }, "Parada retirada. As reservas foram liberadas."))}>
      <p>Os romaneios e as pendências de <b>{d.local}</b> ficarão disponíveis para outra carga.</p>
      {botoes("Remover parada")}
    </form>;
  } else {
    titulo = "Reiniciar exemplos";
    conteudo = <form onSubmit={formulario(() => void acao("reiniciar", "Exemplo inicial restaurado.", () => selecionar(1)))}>
      <p>As alterações desta simulação serão substituídas pela viagem de exemplo com três paradas.</p>
      {botoes("Restaurar exemplo")}
    </form>;
  }
  return <CaixaDialogo titulo={titulo} fechar={fechar} erro={erro}>{conteudo}</CaixaDialogo>;
}
