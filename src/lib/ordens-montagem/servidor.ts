import "server-only";
import { isPilotEnvironment } from "@/app/expedicao/piloto-parcial/environment";
import { currentProductiveSeconds, isPieceStageDone } from "@/lib/pointing";
import { HttpError, requireAuthenticatedProfile, requirePermissionAccess } from "@/lib/server-access";
import { chaves, sequenciaValida, type Chave, type Ordem, type Quadro, type Situacao } from "./modelo";

type Contexto = Awaited<ReturnType<typeof requireAuthenticatedProfile>>;
export async function podePlanejar(ctx: Contexto) {
  const { profile, admin } = ctx;
  const { data, error } = await admin.from("user_roles").select("role_id,roles!inner(name,active,company_id)")
    .eq("company_id", profile.company_id).eq("profile_id", profile.id)
    .eq("roles.company_id", profile.company_id).eq("roles.active", true)
    .in("roles.name", ["Administrador", "Gerente de Produção"]).limit(1);
  if (error) throw new Error("Não foi possível conferir o perfil de planejamento.");
  return (data?.length ?? 0) > 0;
}
export async function acessoPlanejamento() {
  if (!isPilotEnvironment()) throw new HttpError(404, "Recurso de homologação.");
  const ctx = await requireAuthenticatedProfile();
  if (!await podePlanejar(ctx)) throw new HttpError(403, "O planejamento é exclusivo de Administrador e Gerente de Produção.");
  return ctx;
}
export async function acessoOperacao() {
  if (!isPilotEnvironment()) throw new HttpError(404, "Recurso de homologação.");
  return requirePermissionAccess("production.pointing.view", "Seu perfil não tem acesso aos apontamentos.");
}

export async function lerMotivosPausa({ admin, profile }: Contexto) {
  const { data, error } = await admin.from("production_pointing_reasons").select("id,label")
    .eq("company_id", profile.company_id).eq("kind", "pausa").eq("active", true).order("label");
  if (error) throw new Error("Não foi possível carregar os motivos de pausa.");
  return data;
}

type Prod = { id: string; external_id: Chave; prod_number: string; production_contracts: { work_name: string; contract_number: string } };
type Etapa = { id: string; stage_id: string; piece_id: string; status: string; blockers: string | null;
  last_action: string | null; last_action_at: string | null; total_productive_seconds: number };

export async function lerQuadro(ctx: Contexto): Promise<Quadro> {
  const { admin, profile } = ctx;
  const empresa = profile.company_id;
  const [fila, producao, setores] = await Promise.all([
    admin.from("production_hml_assembly_sequences").select("revision,job_keys,published_at")
      .eq("company_id", empresa).order("revision", { ascending: false }).limit(1).single(),
    admin.from("production_prods").select("id,external_id,prod_number,production_contracts!inner(work_name,contract_number)")
      .eq("company_id", empresa).eq("external_source", "hml_ordens_montagem").in("external_id", [...chaves]),
    admin.from("production_stages").select("id,name").eq("company_id", empresa).eq("active", true)
      .in("name", ["Usinagem", "Preparação e montagem"]),
  ]);
  if (fila.error || producao.error || setores.error || !sequenciaValida(fila.data?.job_keys))
    throw new Error("Não foi possível carregar as ordens de montagem.");
  const prods = producao.data as unknown as Prod[];
  const ids = prods.map(p => p.id);
  const [pecas, etapas] = await Promise.all([
    admin.from("production_prod_pieces").select("id,prod_id,piece_code,system_description,location,quantity,released_to_production")
      .eq("company_id", empresa).in("prod_id", ids),
    admin.from("production_prod_piece_stages").select("id,stage_id,piece_id,status,blockers,last_action,last_action_at,total_productive_seconds")
      .eq("company_id", empresa).in("prod_id", ids).in("stage_id", setores.data.map(s => s.id)),
  ]);
  if (pecas.error || etapas.error) throw new Error("Não foi possível ler os apontamentos das peças.");
  const montagem = setores.data.find(s => s.name === "Preparação e montagem")?.id;
  const usinagem = setores.data.find(s => s.name === "Usinagem")?.id;
  const codigos: Record<Chave, string> = { ipe: "J01-M", horizonte: "P02", cedro: "J03-F" };
  const servicos: Ordem[] = prods.map(prod => {
    const peca = pecas.data.find(p => p.prod_id === prod.id && p.piece_code === codigos[prod.external_id]);
    const apontamentos = (etapas.data as Etapa[]).filter(e => e.piece_id === peca?.id);
    const atual = apontamentos.find(e => e.stage_id === montagem);
    if (!peca || !atual) throw new Error("Uma ordem de teste está sem peça ou etapa de montagem.");
    const previa = apontamentos.find(e => e.stage_id === usinagem);
    let bloqueio = null;
    let situacao: Situacao = "liberada";
    if (isPieceStageDone(atual.status)) situacao = "concluida";
    else if (!peca.released_to_production || !previa || !isPieceStageDone(previa.status) || atual.status === "com_pendencia" || atual.blockers) {
      situacao = "bloqueada";
      bloqueio = atual.blockers || (!peca.released_to_production ? "Aguardando liberação da peça" :
        !previa || !isPieceStageDone(previa.status) ? "Aguardando conclusão da usinagem" : "Pendência registrada na montagem");
    } else if (atual.status === "pausada" || atual.status === "em_andamento") situacao = atual.status;
    return { chave: prod.external_id, prodId: prod.id, prod: prod.prod_number, obra: prod.production_contracts.work_name,
      contrato: prod.production_contracts.contract_number, etapaId: atual.stage_id, etapaPecaId: atual.id, codigo: peca.piece_code,
      quantidade: peca.quantity, descricao: peca.system_description ?? "", local: peca.location ?? "", situacao, bloqueio,
      minutosFeitos: Math.floor(currentProductiveSeconds(atual as Parameters<typeof currentProductiveSeconds>[0], Date.now()) / 60) };
  });
  if (servicos.length !== chaves.length) throw new Error("O cenário de montagem está incompleto.");
  return { ordem: fila.data.job_keys, revisao: fila.data.revision, publicado: fila.data.published_at, servicos };
}
