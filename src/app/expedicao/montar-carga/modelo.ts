export type Tipo = "entrega" | "coleta" | "tarefa";
export type Local = {
  nome: string;
  tipo: "Obra" | "Fornecedor" | "Fábrica" | "Outro";
  encerrada?: boolean;
};
export type Lembrete = {
  id: string;
  tipo: Tipo;
  nome: string;
  quantidade: number;
  unidade: string;
  local: string;
  destino: string;
  referencia: string;
};
export type ItemRom = {
  id: string;
  nome: string;
  quantidade: number;
  unidade: string;
  volumes: number;
};
export type Romaneio = {
  id: string;
  local: string;
  prod: string;
  itens: ItemRom[];
  documentoId?: string;
  prodId?: string;
  totalVolumes?: number;
  situacao?: "reservado" | "emitido" | "expedido" | "cancelado" | "indisponivel";
  temVia?: boolean;
};
export type Reserva = {
  id: string;
  quantidade: number;
  volumes: number;
  linha: string;
  feito: number | null;
  recebido: number;
};
export type Parada = {
  local: string;
  romaneios: string[];
  reservas: Reserva[];
  visitada: boolean;
};
export type Viagem = {
  id: number;
  motorista: string;
  veiculo: string;
  dia: string;
  hora: string;
  fase: "preparo" | "rota" | "concluida";
  paradas: Parada[];
};
export type Estado = {
  versao: 1;
  documentos?: Romaneio[];
  locais: Local[];
  lembretes: Lembrete[];
  viagens: Viagem[];
};
export const fabrica = "Fábrica Concept21";
export const nomesTipo: Record<Tipo, string> = {
  entrega: "Entrega",
  coleta: "Coleta",
  tarefa: "Tarefa"
};
export const fases = {
  preparo: "Em preparação",
  rota: "Em rota",
  concluida: "Concluída"
};
export const codigo = (id: number) => "C" + String(id).padStart(3, "0");
export const normalizar = (t: string) => t.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const exemplosDeRomaneio: Romaneio[] = [{
  id: "HML-021",
  local: "Residencial Ipê",
  prod: "PROD 1",
  itens: [{
    id: "J01M",
    nome: "J01 · Marco da janela",
    quantidade: 1,
    unidade: "un.",
    volumes: 1
  }, {
    id: "J01F",
    nome: "J01 · Folhas da janela",
    quantidade: 2,
    unidade: "un.",
    volumes: 1
  }]
}, {
  id: "HML-022",
  local: "Residencial Ipê",
  prod: "PROD 2",
  itens: [{
    id: "P01",
    nome: "P01 · Porta de giro",
    quantidade: 1,
    unidade: "un.",
    volumes: 1
  }, {
    id: "KIT",
    nome: "Kits de fixação",
    quantidade: 2,
    unidade: "kits",
    volumes: 1
  }]
}, {
  id: "HML-023",
  local: "Casa do Cedro",
  prod: "PROD 1",
  itens: [{
    id: "FX1",
    nome: "F01 · Quadro fixo",
    quantidade: 2,
    unidade: "un.",
    volumes: 2
  }]
}];
export function catalogo(s: Estado) {
  return s.documentos ?? exemplosDeRomaneio;
}
export function disponivel(r: Romaneio) {
  return !r.documentoId || r.temVia && (r.situacao === "reservado" || r.situacao === "emitido");
}
export const legendaDocumento = {
  reservado: "Disponível",
  emitido: "Disponível",
  expedido: "Já expedido",
  cancelado: "Cancelado",
  indisponivel: "Indisponível"
};
export function documento(s: Estado, id: string) {
  const obj = catalogo(s).find(r => r.id === id);
  if (!obj) throw Error("Romaneio indisponível.");
  return obj;
}
export function lembrete(s: Estado, id: string) {
  const obj = s.lembretes.find(p => p.id === id);
  if (!obj) throw Error("Lembrete indisponível.");
  return obj;
}
export function volumesRom(s: Estado, id: string) {
  const doc = documento(s, id);
  return doc.totalVolumes ?? doc.itens.reduce((n, i) => n + i.volumes, 0);
}
export const viagensDoRom = (s: Estado, id: string) => s.viagens.find(v => v.paradas.some(p => p.romaneios.includes(id)));
export const volumesParada = (s: Estado, p: Parada) => p.romaneios.reduce((n, id) => n + volumesRom(s, id), 0) + p.reservas.reduce((n, r) => n + (lembrete(s, r.id).tipo === "entrega" && !r.linha ? r.volumes : 0), 0);
export function saldo(s: Estado, item: Lembrete) {
  let reservado = 0,
    feito = 0;
  for (const v of s.viagens) for (const p of v.paradas) for (const r of p.reservas) {
    if (r.id !== item.id) continue;
    if (r.feito === null) reservado += r.quantidade; else feito += r.feito;
  }
  return {
    reservado,
    feito,
    livre: item.quantidade - reservado - feito
  };
}
export type DadosViagem = Pick<Viagem, "motorista" | "veiculo" | "dia" | "hora">;
export type Acao = {
  tipo: "nova" | "editar";
  viagem: number;
  dados: DadosViagem;
} | {
  tipo: "lembrete";
  dados: Omit<Lembrete, "id">;
} | {
  tipo: "rom" | "tirarRom";
  viagem: number;
  doc: string;
} | {
  tipo: "parada";
  viagem: number;
  local: string;
  classe: Local["tipo"];
} | {
  tipo: "mover";
  viagem: number;
  local: string;
  passo: -1 | 1;
} | {
  tipo: "tirarParada";
  viagem: number;
  local: string;
} | {
  tipo: "reservar";
  viagem: number;
  id: string;
  local: string;
  quantidade: number;
  volumes: number;
  linha: string;
} | {
  tipo: "soltar";
  viagem: number;
  local: string;
  id: string;
} | {
  tipo: "partir";
  viagem: number;
  conferidos: string[];
} | {
  tipo: "visitar";
  viagem: number;
  local: string;
  contagens: Record<string, number>;
} | {
  tipo: "receber";
  viagem: number;
  local: string;
  id: string;
  quantidade: number;
} | {
  tipo: "concluir";
  viagem: number;
};
function exigir(condicao: unknown, mensagem: string): asserts condicao {
  if (!condicao) throw Error(mensagem);
}
function inteiro(n: number, min = 0) {
  return Number.isInteger(n) && n >= min && n <= 99999;
}
function localValido(s: Estado, nome: string, tipo: Local["tipo"]) {
  const valor = nome.trim();
  const ja = s.locais.find(l => normalizar(l.nome) === normalizar(valor));
  if (ja) return ja.nome;
  exigir(valor.length >= 2 && valor.length <= 90, "Informe o nome do local (2 a 90 caracteres).");
  s.locais.push({
    nome: valor,
    tipo
  });
  return valor;
}
function obterParada(v: Viagem, local: string) {
  const p = v.paradas.find(p => p.local === local);
  exigir(p, "Escolha uma parada desta viagem.");
  return p;
}
function incluirParada(v: Viagem, local: string) {
  let p = v.paradas.find(p => p.local === local);
  if (!p) {
    p = {
      local,
      romaneios: [],
      reservas: [],
      visitada: false
    };
    v.paradas.push(p);
  }
  return p;
}
export function paraEmbarcar(s: Estado, v: Viagem) {
  return v.paradas.flatMap(p => [...p.romaneios.map(id => ({
    id: "rom:" + id,
    nome: "Romaneio " + id,
    local: p.local,
    detalhe: documento(s, id).prod + " · " + volumesRom(s, id) + " vol."
  })), ...p.reservas.filter(r => !r.linha && lembrete(s, r.id).tipo === "entrega").map(r => {
    const n = lembrete(s, r.id);
    return {
      id: "item:" + r.id,
      nome: n.nome,
      local: p.local,
      detalhe: r.quantidade + " " + n.unidade + " · " + r.volumes + " vol."
    };
  })]);
}
export function aplicar(antes: Estado, a: Acao): Estado {
  const s = structuredClone(antes);
  if (a.tipo === "lembrete") {
    const d = a.dados,
      nome = d.nome.trim();
    exigir(nome.length >= 2 && nome.length <= 140, "Informe o que precisa ser feito.");
    exigir(inteiro(d.quantidade, 1) && d.unidade.trim(), "Informe a quantidade e a unidade.");
    const local = d.local.trim() ? localValido(s, d.local, d.tipo === "coleta" ? "Fornecedor" : "Outro") : "";
    const destino = d.tipo === "coleta" ? localValido(s, d.destino || fabrica, "Outro") : "";
    s.lembretes.push({
      ...d,
      nome,
      local,
      destino,
      referencia: d.referencia.trim(),
      unidade: d.unidade.trim(),
      id: "l" + (s.lembretes.length + 1)
    });
    return s;
  }
  if (a.tipo === "nova" || a.tipo === "editar") {
    const d = a.dados;
    exigir(d.motorista.trim() && d.veiculo.trim() && /^\d{4}-\d{2}-\d{2}$/.test(d.dia) && /^([01]\d|2[0-3]):[0-5]\d$/.test(d.hora), "Complete motorista, veículo, dia e horário.");
    if (a.tipo === "nova") s.viagens.push({
      ...d,
      id: s.viagens.length + 1,
      fase: "preparo",
      paradas: []
    }); else {
      const v = s.viagens.find(x => x.id === a.viagem);
      exigir(v?.fase === "preparo", "A viagem já saiu.");
      Object.assign(v, d);
    }
    return s;
  }
  const v = s.viagens.find(x => x.id === a.viagem);
  exigir(v, "Selecione uma carga.");
  if (a.tipo === "visitar" || a.tipo === "receber" || a.tipo === "concluir") {
    exigir(v.fase === "rota", "Esta viagem precisa estar em rota.");
    if (a.tipo === "visitar") {
      const p = obterParada(v, a.local);
      exigir(!p.visitada, "Esta parada já foi registrada.");
      for (const r of p.reservas.filter(r => lembrete(s, r.id).tipo !== "entrega")) {
        const n = a.contagens[r.id];
        exigir(inteiro(n) && n <= r.quantidade, "Informe uma quantidade de zero até a prevista para cada ação.");
        r.feito = n;
      }
      p.visitada = true;
    } else if (a.tipo === "receber") {
      const r = obterParada(v, a.local).reservas.find(x => x.id === a.id);
      exigir(r && lembrete(s, r.id).tipo === "coleta" && r.feito !== null && inteiro(a.quantidade, 1) && a.quantidade <= r.feito - r.recebido, "Confira a quantidade que ainda está com o motorista.");
      r.recebido += a.quantidade;
    } else {
      exigir(v.paradas.every(p => p.visitada), "Registre as paradas antes de concluir.");
      exigir(v.paradas.every(p => p.reservas.every(r => lembrete(s, r.id).tipo !== "coleta" || r.recebido === r.feito)), "Confirme o recebimento dos itens coletados no destino.");
      v.fase = "concluida";
    }
    return s;
  }
  exigir(v.fase === "preparo", "A composição só pode ser ajustada antes da saída.");
  switch (a.tipo) {
    case "rom":
      {
        const d = documento(s, a.doc);
        exigir(disponivel(d), "Este romaneio já saiu ou está indisponível.");
        if (!s.locais.some(l => l.nome === d.local)) s.locais.push({
          nome: d.local,
          tipo: "Obra"
        });
        exigir(!viagensDoRom(s, d.id), "Este romaneio já está em uma carga.");
        incluirParada(v, d.local).romaneios.push(d.id);
        break;
      }
    case "tirarRom":
      {
        const p = v.paradas.find(parada => parada.romaneios.includes(a.doc));
        exigir(p, "O romaneio já foi retirado desta carga.");
        p.romaneios = p.romaneios.filter(id => id !== a.doc);
        p.reservas = p.reservas.filter(r => !r.linha.startsWith(a.doc + "/"));
        break;
      }
    case "parada":
      {
        const nome = localValido(s, a.local, a.classe);
        exigir(!v.paradas.some(p => p.local === nome), "Esse local já faz parte do roteiro.");
        incluirParada(v, nome);
        break;
      }
    case "tirarParada":
      v.paradas = v.paradas.filter(p => p.local !== a.local);
      break;
    case "mover":
      {
        const i = v.paradas.indexOf(obterParada(v, a.local)),
          j = i + a.passo;
        exigir(j >= 0 && j < v.paradas.length, "A parada já está no limite do roteiro.");
        [v.paradas[i], v.paradas[j]] = [v.paradas[j], v.paradas[i]];
        break;
      }
    case "reservar":
      {
        const n = lembrete(s, a.id),
          livre = saldo(s, n).livre;
        exigir(inteiro(a.quantidade, 1) && a.quantidade <= livre, "Essa quantidade já não está disponível.");
        const local = localValido(s, n.local || a.local, "Outro");
        const p = incluirParada(v, local);
        exigir(!v.paradas.some(x => x.reservas.some(r => r.id === n.id)), "O lembrete já está nesta carga. Retire a reserva para mudar a quantidade.");
        if (a.linha) {
          const [doc, item] = a.linha.split("/");
          const linha = p.romaneios.includes(doc) && documento(s, doc).itens.find(i => i.id === item);
          const vinculados = p.reservas.filter(r => r.linha === a.linha).reduce((soma, r) => soma + r.quantidade, 0);
          exigir(n.tipo === "entrega" && linha && linha.unidade === n.unidade && vinculados + a.quantidade <= linha.quantidade, "A linha do romaneio deve estar nesta parada e comportar a unidade e a quantidade.");
        } else if (n.tipo === "entrega") exigir(inteiro(a.volumes, 1), "Informe quantos volumes embarcam.");
        p.reservas.push({
          id: n.id,
          quantidade: a.quantidade,
          volumes: n.tipo === "entrega" && !a.linha ? a.volumes : 0,
          linha: a.linha,
          feito: null,
          recebido: 0
        });
        break;
      }
    case "soltar":
      {
        const p = obterParada(v, a.local);
        p.reservas = p.reservas.filter(r => r.id !== a.id);
        break;
      }
    case "partir":
      {
        exigir(v.paradas.length && v.paradas.every(p => p.romaneios.length || p.reservas.length), "Inclua os itens de cada parada ou remova as paradas vazias.");
        exigir(paraEmbarcar(s, v).every(i => a.conferidos.includes(i.id)), "Confira os itens que saem da fábrica antes de confirmar.");
        for (const p of v.paradas) for (const r of p.reservas) if (lembrete(s, r.id).tipo === "entrega") r.feito = r.quantidade;
        v.fase = "rota";
        break;
      }
  }
  return s;
}
