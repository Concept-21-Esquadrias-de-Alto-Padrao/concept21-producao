import { isPilotEnvironment } from "@/app/expedicao/piloto-parcial/environment";
import { comCarga, filtroDesenhos } from "@/app/expedicao/cargas/desenhos-modelo";
import { TechnicalReceiptPanel } from "@/components/technical-receipt-panel";
import { searchTechnicalOrders } from "@/app/technical-receipt-actions";
import { readPendingConfirmation } from "@/lib/technical-receipt-server";
import { receiptPermission, type ConfirmationState } from "@/lib/technical-receipt";
import { ProdLifecyclePanel, LifecycleHistory, DispatchHistory } from "@/components/lifecycle-panel";
import { getLifecycleHistory } from "@/lib/lifecycle-data";
import { ProdRomaneiosPanel } from "@/components/prod-romaneios-panel";
import type { IssuedRomaneio } from "@/app/romaneio-actions";
import { isExpeditionArchived } from "@/lib/expedition-archive";
import { reconcileContractScope, type ContractScopeRevision } from "@/lib/contract-scope";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, History } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Panel, PanelBody, PanelHeader } from "@/components/panel";
import { PriorityBadge, StatusBadge } from "@/components/badges";
import { readProdDrawingSummary } from "@/lib/prod-drawing-server";
import { FocoDesenhosExpedicao } from "@/components/prod-drawings";
import { ProdOperations } from "@/components/prod-operations";
import { getProdDetailPageData } from "@/lib/data";
import {
  buildProdContext,
  formatProdIdentification,
} from "@/lib/production";
import {
  appNavigationPermissionKeys,
  canAccessModule,
  firstAllowedAppRoute,
  MODULE_ACCESS,
} from "@/lib/module-access";
import { getCurrentPermissionFlags } from "@/lib/server-access";
import type { AuditLog, ProductionSnapshot } from "@/lib/types";
import { formatDate, formatDateTime } from "@/lib/utils";

export default async function ProdDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ returnTo?: string; cadastro?: string; conferirOrdem?: string; origem?: string; carga?: string; abrir?: string }>;
}) {
  const { id } = await params;
  const detailSearchParams = await searchParams;
  const daFilaDesenhos = isPilotEnvironment() && detailSearchParams.origem === "desenhos";
  const abrirPdfDesenhos = daFilaDesenhos && detailSearchParams.abrir === "pdf";
  const backHref = daFilaDesenhos ? comCarga(filtroDesenhos, detailSearchParams.carga) : safeProdsReturnPath(detailSearchParams.returnTo);
  const routeAccess = await getCurrentPermissionFlags(appNavigationPermissionKeys);
  if (!canAccessModule(routeAccess, MODULE_ACCESS.prods)) {
    redirect(firstAllowedAppRoute(routeAccess) ?? "/login");
  }

  const snapshot = await getProdDetailPageData(id);
  const prod = snapshot.prods.find((item) => item.id === id);
  if (!prod) notFound();
  const context = buildProdContext(snapshot, prod);
  if (!context) notFound();
  if ((prod.lifecycle?.archived_at || context.contract.lifecycle?.archived_at) && !routeAccess.isMaster) notFound();
  const lifecycleHistory = await getLifecycleHistory(id, "prod");

  const stages = snapshot.prodStages
    .filter((stage) => stage.prod_id === prod.id)
    .map((prodStage) => ({
      prodStage,
      stage: snapshot.stages.find((stage) => stage.id === prodStage.stage_id) ?? null,
    }))
    .sort((a, b) => (a.stage?.sort_order ?? 0) - (b.stage?.sort_order ?? 0));
  const materials = snapshot.prodMaterials.filter((material) => material.prod_id === prod.id);
  const checks = snapshot.documentChecks.filter((check) => check.prod_id === prod.id);
  const selectedItems = snapshot.selectedItems.filter((item) => item.prod_id === prod.id);
  const pieces = snapshot.prodPieces.filter((piece) => piece.prod_id === prod.id);
  const pieceImports = snapshot.prodPieceImports.filter(
    (pieceImport) => pieceImport.prod_id === prod.id,
  );
  const pieceStages = snapshot.prodPieceStages.filter((pieceStage) => pieceStage.prod_id === prod.id);
  const admin = getSupabaseAdminClient();
  const { data: latestScopeRevision, error: scopeError } = await admin.from("production_contract_scope_revisions")
    .select("*").eq("contract_id", context.contract.id).order("revision_number", { ascending: false }).limit(1).maybeSingle();
  if (scopeError) throw scopeError;
  let proposalMatchesProds = false;
  if (latestScopeRevision?.source_kind === "proposta") {
    const { data: contractProds, error: prodsError } = await admin.from("production_prods")
      .select("id, lifecycle:production_prod_lifecycle(archived_at)").eq("contract_id", context.contract.id);
    if (prodsError) throw prodsError;
    const ids = (contractProds ?? []).map(item => item.id);
    if (ids.length) {
      const { data: contractPieces, error: piecesError } = await admin.from("production_prod_pieces")
        .select("id,prod_id,piece_code,quantity,import_batch_id,released_to_production,disposition:production_piece_dispositions(cancelled_at)")
        .in("prod_id", ids);
      if (piecesError) throw piecesError;
      const scopeProds = (contractProds ?? []).map(item => ({ id: item.id,
        lifecycle: { archived_at: (Array.isArray(item.lifecycle) ? item.lifecycle[0] : item.lifecycle)?.archived_at ?? null } }));
      const scopePieces = (contractPieces ?? []).map(item => ({ ...item,
        disposition: { cancelled_at: (Array.isArray(item.disposition) ? item.disposition[0] : item.disposition)?.cancelled_at ?? null } }));
      proposalMatchesProds = reconcileContractScope(latestScopeRevision as ContractScopeRevision,
        scopeProds, scopePieces).match;
    }
  }
  const [{ data: romaneios, error: romaneioError }, { data: assignedItems, error: assignedError }, drawings] = await Promise.all([
    admin.from("production_romaneios").select("id,number,created_at,report")
      .eq("prod_id", prod.id).order("created_at", { ascending: false }),
    admin.from("production_romaneio_items").select("piece_stage_id")
      .eq("prod_id", prod.id),
    isPilotEnvironment() ? readProdDrawingSummary(prod.id) : null,
  ]);
  if (romaneioError || assignedError) throw new Error("Não foi possível carregar os romaneios desta PROD.");
  const assignedIds = new Set((assignedItems ?? []).map(item => item.piece_stage_id));
  const activePieceIds = new Set(pieces.filter(piece => !piece.disposition?.cancelled_at).map(piece => piece.id));
  const expeditionStageIds = new Set(snapshot.stages.filter(stage => stage.sort_order === 9).map(stage => stage.id));
  const pendingRomaneioPieces = pieceStages.filter(row =>
    expeditionStageIds.has(row.stage_id) && Number(row.load_volume_count ?? 0) > 0 &&
    activePieceIds.has(row.piece_id) && !isExpeditionArchived(row) && !assignedIds.has(row.id),
  ).length;
  const shipping = snapshot.shippingRecords.find((record) => record.prod_id === prod.id) ?? null;
  const audit = snapshot.auditLogs
    .filter((log) => log.entity_id === prod.id)
    .filter((log) => !isTechnicalPieceTotalsUpdate(log));
  const importAuditIds = new Set(
    audit
      .map((log) => {
        const importBatchId = log.after_data?.import_batch_id;
        return typeof importBatchId === "string" ? importBatchId : null;
      })
      .filter((importBatchId): importBatchId is string => Boolean(importBatchId)),
  );
  const history = [
    ...audit.map((log) => ({
      id: `audit-${log.id}`,
      ...describeAuditLog(log),
      created_at: log.created_at,
      user_id: log.user_id,
    })),
    ...pieceImports
      .filter((pieceImport) => !importAuditIds.has(pieceImport.id))
      .map((pieceImport) => ({
        id: `import-${pieceImport.id}`,
        title: "Importação de peças",
        created_at: pieceImport.created_at,
        user_id: pieceImport.created_by,
        description: `${pieceImport.file_name} importado para a PROD.`,
      })),
  ].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  const stagePermissionKeys = snapshot.stages
    .map((stage) => stage.required_permission)
    .filter((permission): permission is string => Boolean(permission));
  const access = await getCurrentPermissionFlags([
    "production.prods.update_stage",
    "production.pointing.rollback",
    "production.prods.import_pieces",
    "production.prods.manage_pieces",
    "production.prods.release_to_production",
    "production.rework.view",
    "production.rework.manage",
    "production.pointing.adjust_time",
    "production.materials.forecast",
    "production.materials.confirm",
    "production.materials.update_location",
    "production.documents.manage",
    "production.machining.manage",
    "production.preparation_assembly.manage",
    "production.packaging.manage",
    "production.shipping.manage",
    "production.pointing.perform",
    "production.contracts.edit",
    "production.contracts.view",
    receiptPermission,
    ...stagePermissionKeys,
  ]);
  const canReceive = Boolean(process.env.TECHNICAL_RECEIPT_URL && access.permissions[receiptPermission])
    && !prod.lifecycle?.archived_at && !prod.lifecycle?.historical_recorded_at && !context.contract.lifecycle?.archived_at;
  const receipt = canReceive ? await admin.from("production_technical_receipts").select("company_id,source,order_id,delivery_id,version,order_number,confirmed_at")
    .eq("prod_id",prod.id).maybeSingle() : null;
  const isNewProd = detailSearchParams.cadastro === "novo";
  const openOrder = isNewProd || detailSearchParams.conferirOrdem === "1";
  const initialSearch = openOrder && canReceive && !receipt?.data && !receipt?.error
    ? await searchTechnicalOrders(prod.id)
    : undefined;
  let confirmation: ConfirmationState | null = null;
  if (receipt?.data) {
    confirmation = receipt.data.confirmed_at ? "confirmed" : await readPendingConfirmation(
      { company: receipt.data.company_id, contract: context.contract.contract_number, prod: String(prod.prod_number) }, receipt.data);
  }
  const currentLot = prod as typeof prod & { technical_order_received_on?:string|null; external_source?:string|null; external_id?:string|null };
  const serverNowIso = new Date().toISOString();

  return (
    <div className="space-y-6">
      <PageHeader
        title={formatProdIdentification(context.client, context.contract, context.prod)}
        description={prod.description ?? "Acompanhamento completo da PROD."}
        actions={
          <>
            <Link
              href={backHref}
              prefetch={daFilaDesenhos ? false : undefined}
              className="inline-flex min-h-10 items-center gap-2 rounded-md border border-border bg-white px-3 py-2 text-sm font-semibold text-charcoal transition hover:bg-muted"
            >
              <ArrowLeft className="size-4" />
              {daFilaDesenhos ? "Voltar à Expedição" : "Voltar"}
            </Link>
            {isPilotEnvironment() && (access.isMaster || access.permissions["production.shipping.manage"] || access.permissions["production.pointing.perform"]) && (
              <Link href={`/expedicao/cargas?prod=${prod.id}`} className="inline-flex min-h-10 items-center rounded-md border border-border bg-white px-3 text-sm font-semibold">
                Vincular romaneio à carga
              </Link>
            )}
            <PriorityBadge priority={prod.priority} />
            <StatusBadge status={prod.status} />
          </>
        }
      />

      {isNewProd && <p role="status" className="text-sm font-semibold">PROD cadastrada.</p>}
      {receipt?.error && <p role="status">Ordem técnica indisponível no momento. Recarregue a ficha para consultar o vínculo.</p>}
      {canReceive && !receipt?.error && <TechnicalReceiptPanel id={prod.id} linked={!!currentLot.external_id && !!currentLot.external_source?.startsWith("tecnico:")}
        initialSearch={initialSearch} number={receipt?.data?.order_number ?? null} sync={confirmation}
        date={currentLot.technical_order_received_on ?? null} today={new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo"}).format(new Date())} />}
      {proposalMatchesProds && (access.isMaster || (access.permissions["production.contracts.edit"] && access.permissions["production.contracts.view"])) &&
        <div className="rounded-md border border-amber-300 bg-amber-50 p-4 text-sm">
          <p className="font-semibold">As peças da lista já coincidem com as PRODs deste contrato.</p>
          <p className="mt-1">Confirme se a lista representa todo o escopo vigente do Técnico. Depois disso, a conciliação será registrada automaticamente.</p>
          <Link href={`/carteira/${context.contract.id}#escopo`} className="mt-2 inline-block font-semibold text-accent underline">Conferir e confirmar o escopo</Link>
        </div>}
      <ProdLifecyclePanel prod={prod} contract={context.contract} pieces={pieces} permissions={access.permissions} isMaster={access.isMaster} romaneioNumbers={(romaneios ?? []).map(document => document.number)} />
      <div className="grid gap-4 lg:grid-cols-[1fr_0.36fr]">
        <Panel>
          <PanelHeader
            title="Movimentações da PROD"
            description="Atualize previsão de materiais, confirmações, recebimentos, seleção, embalagem e expedição."
          />
          <PanelBody>
            <ProdOperations
              abrirPdfDesenhos={abrirPdfDesenhos}
              drawings={drawings}
              prodId={prod.id}
              stages={stages}
              materials={materials}
              checks={checks}
              selectedItems={selectedItems}
              shipping={shipping}
              pieces={pieces}
              pieceImports={pieceImports}
              pieceStages={pieceStages}
              operators={snapshot.productionOperators}
              pointingSessions={snapshot.pointingSessions}
              pointingSessionParticipants={snapshot.pointingSessionParticipants}
              stageTimeEntries={snapshot.stageTimeEntries}
              reworkReasons={snapshot.reworkReasons}
              pieceReworks={snapshot.pieceReworks}
              serverNowIso={serverNowIso}
              profiles={snapshot.profiles}
              isMaster={Boolean(access.isMaster && !prod.lifecycle?.archived_at && !context.contract.lifecycle?.archived_at && !prod.lifecycle?.historical_recorded_at)}
              permissions={prod.lifecycle?.archived_at || context.contract.lifecycle?.archived_at || prod.lifecycle?.historical_recorded_at ? {} : access.permissions}
            />
          </PanelBody>
        </Panel>

        <Panel>
          <PanelHeader title="Resumo" />
          <PanelBody className="space-y-3 text-sm">
            <Info label="Cliente" value={context.client.name} />
            <Info label="Contrato" value={context.contract.contract_number} />
            <Info label="Obra" value={context.contract.work_name} />
            <Info label="Início previsto" value={formatDate(prod.planned_start_date)} />
            <Info label="Conclusão prevista" value={formatDate(prod.planned_end_date)} />
            <Info label="Entrega prevista" value={formatDate(prod.delivery_forecast)} />
            <Info label="Peças" value={String(prod.pieces_count ?? pieces.length)} />
            <Info
              label="Área total"
              value={`${Number(prod.pieces_area_m2 ?? 0).toLocaleString("pt-BR", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })} m²`}
            />
            <Info
              label="Peso total"
              value={`${Number(prod.pieces_weight_kg ?? 0).toLocaleString("pt-BR", {
                minimumFractionDigits: 3,
                maximumFractionDigits: 3,
              })} kg`}
            />
          </PanelBody>
        </Panel>
      </div>

      <ProdRomaneiosPanel
        conferirDesenhos={daFilaDesenhos && !abrirPdfDesenhos}
        drawings={drawings}
        manualPieces={pieces.filter(p => p.source === "manual" && !p.disposition?.cancelled_at).map(p => ({ id: p.id, code: p.piece_code }))}
        cargasHml={isPilotEnvironment() && (access.isMaster || access.permissions["production.shipping.manage"] || access.permissions["production.pointing.perform"])}
        prodId={prod.id}
        romaneios={(romaneios ?? []) as IssuedRomaneio[]}
        canIssue={!prod.lifecycle?.archived_at && !context.contract.lifecycle?.archived_at && !prod.lifecycle?.historical_recorded_at &&
          (access.isMaster || Boolean(access.permissions["production.pointing.perform"] || access.permissions["production.shipping.manage"]))}
        pendingPieces={pendingRomaneioPieces}
      />
      {daFilaDesenhos && <FocoDesenhosExpedicao key={prod.id} pdf={abrirPdfDesenhos} />}
      <DispatchHistory dispatches={lifecycleHistory.dispatches} profiles={snapshot.profiles.map(p => ({id:p.id,name:p.name}))} />
      <LifecycleHistory events={lifecycleHistory.events} profiles={snapshot.profiles.map(p => ({id:p.id,name:p.name}))} />
      <Panel>
        <details>
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 border-b border-border px-4 py-3">
            <span>
              <span className="block font-semibold text-charcoal">Histórico</span>
              <span className="text-sm text-muted-foreground">
                {history.length} evento(s) registrado(s) nesta PROD.
              </span>
            </span>
            <span className="rounded-md border border-border px-2 py-1 text-xs font-semibold text-muted-foreground">
              Abrir
            </span>
          </summary>
        <PanelBody className="space-y-3">
          {history.length === 0 ? (
            <p className="text-sm text-muted-foreground">Sem eventos registrados.</p>
          ) : (
            history.map((entry) => (
              <article key={entry.id} className="rounded-md border border-border bg-white p-3">
                <div className="flex items-start gap-2">
                  <History className="mt-0.5 size-4 text-muted-foreground" />
                  <div>
                    <p className="font-semibold text-charcoal">{entry.title}</p>
                    <p className="text-sm text-muted-foreground">
                      {formatDateTime(entry.created_at)} ·{" "}
                      {getProfileByAuditUserId(snapshot, entry.user_id)?.name ?? "Sistema"}
                    </p>
                    {entry.description ? (
                      <p className="mt-1 text-sm text-muted-foreground">{entry.description}</p>
                    ) : null}
                  </div>
                </div>
              </article>
            ))
          )}
        </PanelBody>
        </details>
      </Panel>
    </div>
  );
}

function safeProdsReturnPath(value?: string) {
  if (!value || value.startsWith("//") || !value.startsWith("/prods")) {
    return "/prods";
  }

  try {
    const url = new URL(value, "https://concept21.local");
    if (url.pathname !== "/prods") return "/prods";
    return `${url.pathname}${url.search}`;
  } catch {
    return "/prods";
  }
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-semibold text-muted-foreground">{label}</p>
      <p className="font-medium text-charcoal">{value}</p>
    </div>
  );
}

function getProfileByAuditUserId(snapshot: ProductionSnapshot, userId?: string | null) {
  if (!userId) return null;
  return (
    snapshot.profiles.find((profile) => profile.user_id === userId || profile.id === userId) ?? null
  );
}

function describeValue(value: unknown) {
  if (value == null || value === "") return "não informado";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) return formatDate(value);
  return String(value);
}

function changedKeys(log: AuditLog) {
  if (!log.before_data || !log.after_data) return [];
  const ignoredFields = new Set(["updated_at", "last_updated_at"]);
  const keys = Array.from(
    new Set([...Object.keys(log.before_data), ...Object.keys(log.after_data)]),
  );

  return keys.filter(
    (key) =>
      !ignoredFields.has(key) &&
      JSON.stringify(log.before_data?.[key]) !== JSON.stringify(log.after_data?.[key]),
  );
}

function describeAuditLog(log: AuditLog) {
  if (log.notes) {
    return {
      title:
        log.action === "insert"
          ? "Criação"
          : log.action === "delete"
            ? "Exclusão"
            : "Atualização com observação",
      description: log.notes,
    };
  }

  if (log.action === "insert") return { title: "Criação", description: "Registro criado." };
  if (log.action === "delete") return { title: "Exclusão", description: "Registro removido." };
  if (log.action !== "update") return { title: log.action, description: null };

  const keys = changedKeys(log);
  const labels: Record<string, string> = {
    status: "Status da PROD alterado",
    priority: "Prioridade da PROD alterada",
    current_stage_id: "Etapa atual alterada",
    delivery_forecast: "Entrega prevista alterada",
    planned_start_date: "Início previsto alterado",
    planned_end_date: "Conclusão prevista alterada",
    actual_start_date: "Início real alterado",
    actual_end_date: "Conclusão real alterada",
    owner_profile_id: "Responsável alterado",
    description: "Descrição da PROD alterada",
    notes: "Observações da PROD alteradas",
    released_to_production: "Liberação para produção alterada",
  };
  const importantKey = keys.find((key) => labels[key]) ?? keys[0];

  if (!importantKey) {
    return {
      title: "Atualização automática",
      description: "O sistema sincronizou dados técnicos da PROD.",
    };
  }

  return {
    title: labels[importantKey] ?? "Dados da PROD atualizados",
    description: `Antes: ${describeValue(log.before_data?.[importantKey])}. Depois: ${describeValue(
      log.after_data?.[importantKey],
    )}.`,
  };
}

function isTechnicalPieceTotalsUpdate(log: AuditLog) {
  if (log.entity !== "production_prods" || log.action !== "update") return false;
  if (!log.before_data || !log.after_data) return false;

  const technicalFields = new Set([
    "pieces_count",
    "pieces_area_m2",
    "pieces_weight_kg",
    "updated_at",
  ]);
  const keys = Array.from(
    new Set([...Object.keys(log.before_data), ...Object.keys(log.after_data)]),
  );
  const changedKeys = keys.filter(
    (key) => JSON.stringify(log.before_data?.[key]) !== JSON.stringify(log.after_data?.[key]),
  );

  return (
    changedKeys.length > 0 &&
    changedKeys.every((key) => technicalFields.has(key)) &&
    changedKeys.some((key) => key.startsWith("pieces_"))
  );
}
