import { codigo, documento, fabrica, lembrete, normalizar, previsao, volumesParada, volumesRom, type Estado, type Parada, type Tipo, type Viagem } from "./modelo";

export type Enderecos = Record<string, string>;

const volumes = (n: number) => n + (n === 1 ? " volume" : " volumes");
const prefixoDaAcao = { entrega: /^entregar\s+/i, coleta: /^buscar\s+/i, tarefa: /^fazer\s+/i };
export type LinhaRoteiro = {
  tipo: Tipo;
  nome: string;
  quantidade: string;
  detalhe?: string;
  notas?: string[];
  docId?: string;
  referenciaDoc?: string;
};

export const nomeDaAcao: Record<Tipo, string> = { entrega: "Entregar", coleta: "Retirar", tarefa: "Fazer" };

export function gruposDaParada(linhas: LinhaRoteiro[]) {
  return (["entrega", "coleta", "tarefa"] as const)
    .map(tipo => ({ tipo, linhas: linhas.filter(linha => linha.tipo === tipo) }))
    .filter(grupo => grupo.linhas.length > 0);
}
export type GrupoRoteiro = ReturnType<typeof gruposDaParada>[number];

export function cabeEmDuasColunas(grupos: GrupoRoteiro[]) {
  return grupos.length === 2 && grupos.every(g => g.linhas.length <= 2 &&
    g.linhas.reduce((n, l) => n + [l.nome, l.quantidade, l.detalhe, l.referenciaDoc, ...(l.notas ?? [])].join(" ").length, 0) <= 220);
}

// A referência comum pode ir junto ao documento. Os nomes dos materiais vêm da carga.
function identificarPecas(nomes: string[]) {
  const primeiras = nomes.slice(0, 2);
  const partes = primeiras.map(nome => /^([\p{L}\d_-]{1,24})\s+·\s+(.+)$/u.exec(nome));
  const codigo = partes[0]?.[1];
  if (codigo && partes.every(p => p?.[1] === codigo)) {
    return { nome: partes.map(p => p![2]).join(" / "), codigo };
  }
  return { nome: primeiras.join(" / "), codigo: "" };
}

function linhasDaParada(estado: Estado, parada: Parada, enderecos: Enderecos, variosEnderecos: boolean) {
  const linhas: LinhaRoteiro[] = parada.romaneios.map(id => {
    const d = documento(estado, id);
    const notas = parada.reservas.filter(r => r.linha.startsWith(id + "/")).map(r => {
      const item = lembrete(estado, r.id);
      return "Incluído no romaneio · " + item.nome + " · " + previsao(r.quantidade, item.unidade);
    });
    const vinculados = new Set(parada.reservas.filter(r => r.linha.startsWith(id + "/")).map(r => r.linha.slice(id.length + 1)));
    const semVinculo = d.itens.filter(i => !vinculados.has(i.id));
    const pecas = [...new Set((semVinculo.length ? semVinculo : d.itens).map(i => i.nome.trim()).filter(Boolean))];
    const material = identificarPecas(pecas);
    if (pecas.length > 2) notas.unshift("Mais " + (pecas.length - 2) + " no romaneio");
    if (variosEnderecos && enderecos[id]) notas.unshift(enderecos[id]);
    const via = "Romaneio " + id;
    return { tipo: "entrega", nome: material.nome || via, quantidade: volumes(volumesRom(estado, id)),
      referenciaDoc: material.nome ? [via, d.prod, material.codigo].filter(Boolean).join(" · ") : undefined,
      detalhe: material.nome ? undefined : d.prod, notas, docId: d.documentoId };
  });
  for (const tipo of ["entrega", "coleta", "tarefa"] as const) {
    for (const r of parada.reservas) {
      if (r.linha) continue;
      const n = lembrete(estado, r.id);
      if (n.tipo !== tipo) continue;
      const notas: string[] = [];
      if (tipo === "coleta" && n.destino) notas.push("Levar para " + n.destino);
      if (tipo !== "entrega" && n.referencia) notas.push(n.referencia);
      if (tipo === "coleta" && r.feito !== null) {
        if (r.feito === 0) notas.push("Coleta pendente · nada recebido");
        else {
          if (r.recebido < r.feito) notas.push("Retirado · " + previsao(r.feito, n.unidade));
          notas.push("Recebido · " + previsao(r.recebido, n.unidade) + (r.faltaBuscar ? " · ainda falta buscar material" : ""));
        }
      }
      if (tipo === "tarefa" && r.feito !== null) notas.push(r.feito ? "Realizado · " + previsao(r.feito, n.unidade) : "Tarefa pendente");
      let quantidade = previsao(r.quantidade, n.unidade);
      if (tipo === "coleta" && r.quantidade !== null) quantidade = "Previsão de " + quantidade;
      if (tipo === "coleta" && r.quantidade === null && r.feito !== null) quantidade = "Sem previsão inicial";
      if (tipo === "tarefa" && r.quantidade === 1 && n.unidade === "vez") quantidade = "";
      const original = n.nome.trim();
      const objeto = original.replace(prefixoDaAcao[tipo], "");
      const nome = objeto && objeto !== original ? objeto.charAt(0).toLocaleUpperCase("pt-BR") + objeto.slice(1) : original;
      const detalhe = tipo === "entrega" ? [volumes(r.volumes), n.referencia].filter(Boolean).join(" · ") : undefined;
      linhas.push({ tipo, nome, quantidade, detalhe, notas });
    }
  }
  return linhas;
}

function prepararParada(estado: Estado, parada: Parada, numero: number, enderecos: Enderecos) {
  const local = estado.locais.find(l => l.nome === parada.local);
  const encontrados = new Map<string, string>();
  for (const id of parada.romaneios) if (enderecos[id]) encontrados.set(normalizar(enderecos[id]), enderecos[id]);
  const varios = encontrados.size > 1;
  const endereco = varios ? "" : Array.from(encontrados.values())[0] || local?.endereco;
  const linhas = linhasDaParada(estado, parada, enderecos, varios);
  return { numero, nome: parada.local, tipo: local?.tipo, endereco: endereco || "", varios, linhas,
    volumesEntrega: volumesParada(estado, parada) };
}
export type ParadaRoteiro = ReturnType<typeof prepararParada>;

function horarioLocal(iso: string) {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}
function diaLocal(iso: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}
function dataViagem(dia: string) {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(dia + "T12:00:00Z"));
}
export function montarRoteiro(estado: Estado, v: Viagem, apenasLocal?: string, enderecos: Enderecos = {}) {
  const paradas = v.paradas.map((parada, i) => ({ parada, numero: i + 1 })).filter(({ parada }) => !apenasLocal || parada.local === apenasLocal);
  const qtdVolumes = paradas.reduce((soma, { parada }) => soma + volumesParada(estado, parada), 0);
  const soColeta = paradas.length > 0 && paradas.every(({ parada }) => !parada.romaneios.length && parada.reservas.length > 0 && parada.reservas.every(r => lembrete(estado, r.id).tipo === "coleta"));
  const carga = codigo(v.id);
  const dataSaida = v.saidaEm && diaLocal(v.saidaEm);
  const saida = v.saidaEm ? (dataSaida && dataSaida !== v.dia ? dataViagem(dataSaida) + " · " : "") + horarioLocal(v.saidaEm) : v.hora;
  return {
    titulo: apenasLocal ? "Roteiro da parada" : "Roteiro do motorista", carga,
    ambiente: estado.documentos ? "Homologação" : "Exemplo de homologação",
    data: dataViagem(v.dia), tipoSaida: v.saidaEm ? "Saída física" : "Saída prevista",
    saida, motorista: v.motorista, veiculo: v.veiculo, origem: fabrica,
    resumoSaida: qtdVolumes > 0 ? volumes(qtdVolumes) + (apenasLocal ? " para esta parada" : " na saída") : soColeta ? "Viagem de coleta" : "Sem volumes de entrega",
    totalParadas: v.paradas.length, volumesSaida: qtdVolumes, apenasParada: Boolean(apenasLocal),
    paradas: paradas.map(({ parada, numero }) => prepararParada(estado, parada, numero, enderecos))
  };
}
export type DadosRoteiro = ReturnType<typeof montarRoteiro>;
