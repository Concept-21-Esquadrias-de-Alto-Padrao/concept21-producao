import { fabrica, normalizar, type Estado, type ItemRom, type Romaneio } from "../montar-carga/modelo";
export type Parte = {
  label: string;
  quantity?: number;
  volumes?: number;
  sharedWith?: string;
  volume?: string;
};
export type Registro = {
  id: string;
  number: string;
  prod_id: string;
  work_name: string;
  contract_number: string;
  prod_number: string;
  total_volumes: number;
  has_copy: boolean | null;
  situation: NonNullable<Romaneio["situacao"]>;
  lines: {
    pieceCode: string;
    quantity: number;
    volumes: number;
    materials?: Parte[] | null;
  }[];
  extras: Parte[];
};
export type EstadoSalvo = Omit<Estado, "documentos">;
export type SessaoCarga = {
  estado: Estado;
  revisao: number;
  podeDespachar: boolean;
};
function embalagemDaEmissao(parte: Parte) {
  const juntoCom = typeof parte.sharedWith === "string" ? parte.sharedWith.trim() : "";
  const etiqueta = typeof parte.volume === "string" ? parte.volume.trim() : "";
  return { volumes: juntoCom ? 0 : parte.volumes ?? 0, juntoCom: juntoCom || undefined, etiqueta: etiqueta || undefined };
}
export function doRegistro(r: Registro): Romaneio {
  const itens: ItemRom[] = [];
  for (const [i, l] of r.lines.entries()) {
    if (l.materials?.length) {
      l.materials.forEach((p, j) => itens.push({
        id: i + "-" + j,
        nome: l.pieceCode + " · " + p.label,
        quantidade: p.quantity ?? l.quantity,
        unidade: "un.",
        ...embalagemDaEmissao(p)
      }));
    } else {
      itens.push({
        id: String(i),
        nome: l.pieceCode,
        quantidade: l.quantity,
        unidade: "un.",
        volumes: l.volumes
      });
    }
  }
  r.extras.forEach((p, i) => itens.push({
    id: "avulso-" + i,
    nome: p.label,
    quantidade: p.quantity ?? 1,
    unidade: "un.",
    ...embalagemDaEmissao(p)
  }));
  return {
    id: r.number,
    documentoId: r.id,
    prodId: r.prod_id,
    local: [r.work_name, r.contract_number].filter(Boolean).join(" · "),
    prod: "PROD " + r.prod_number,
    itens,
    totalVolumes: r.total_volumes,
    situacao: r.situation,
    temVia: !!r.has_copy
  };
}
export function estadoVazio(): EstadoSalvo {
  return {
    versao: 1,
    locais: [{
      nome: fabrica,
      tipo: "Fábrica"
    }],
    lembretes: [],
    viagens: []
  };
}
export function paraSalvar(s: Estado): EstadoSalvo {
  return {
    versao: s.versao,
    locais: s.locais,
    lembretes: s.lembretes,
    viagens: s.viagens
  };
}

export function enderecoDoRomaneio(endereco: string | null, cidade: string | null) {
  const informado = (valor: string | null) => {
    const texto = (valor ?? "").trim();
    return !texto || /^(?:-|n\/?a|(?:endereco |cidade )?nao informad[oa])$/.test(normalizar(texto)) ? "" : texto;
  };
  const rua = informado(endereco);
  const municipio = informado(cidade);
  return [rua, municipio && !normalizar(rua).includes(normalizar(municipio)) ? municipio : ""].filter(Boolean).join(" · ");
}
