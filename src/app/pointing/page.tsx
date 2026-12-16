import { ClipboardCheck, LockKeyhole } from "lucide-react";
import Link from "next/link";
import { isPilotEnvironment } from "@/app/expedicao/piloto-parcial/environment";
import { redirect } from "next/navigation";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Panel, PanelBody, PanelHeader } from "@/components/panel";
import { ProductionPointingBoard } from "@/components/production-pointing-board";
import { getPointingPageData } from "@/lib/data";
import {
  appNavigationPermissionKeys,
  canAccessModule,
  firstAllowedAppRoute,
  MODULE_ACCESS,
} from "@/lib/module-access";
import { getCurrentPermissionFlags } from "@/lib/server-access";

import { OrdensOperador } from "@/components/ordens-montagem/operacao";
import { assinatura, organizar } from "@/lib/ordens-montagem/modelo";
import { acessoOperacao, lerQuadro } from "@/lib/ordens-montagem/servidor";

export default async function PointingPage({ searchParams }: { searchParams: Promise<{ os?: string }> }) {
  const access = await getCurrentPermissionFlags([
    ...appNavigationPermissionKeys,
    "production.pointing.perform",
    "production.shipping.manage",
    "production.pointing.rollback",
    "production.pointing.adjust_time",
    "production.prods.release_to_production",
  ]);

  const canView = canAccessModule(access, MODULE_ACCESS.pointing);
  if (!canView) {
    redirect(firstAllowedAppRoute(access) ?? "/login");
  }

  const canPerform = access.isMaster || access.permissions["production.pointing.perform"];
  const canRollback = access.isMaster || access.permissions["production.pointing.rollback"];
  const canAdjustTime = access.isMaster || access.permissions["production.pointing.adjust_time"];
  const canReleaseProduction =
    access.isMaster || access.permissions["production.prods.release_to_production"];
  const serverNowIso = new Date().toISOString();
  const [snapshot, params, quadro] = await Promise.all([
    getPointingPageData(), searchParams,
    isPilotEnvironment() ? acessoOperacao().then(lerQuadro).catch(() => null) : null,
  ]);
  const servico = quadro ? organizar(quadro).ativos.find(s => s.chave === params.os) : undefined;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Apontamentos de produção"
        description="Aponte peças da produção do Corte à Expedição e confirme cada ação com matrícula e senha do operador."
      />

      {quadro && <OrdensOperador key={quadro.revisao + assinatura(quadro)} inicial={quadro} podeApontar={Boolean(canPerform)} />}
      {isPilotEnvironment() && !quadro && <p role="status">A fila de ordens da Montagem está temporariamente indisponível.</p>}
      {isPilotEnvironment() && (canPerform || access.permissions["production.shipping.manage"]) && (
        <div className="flex flex-wrap gap-3">
          <Link href="/expedicao/cargas" className="inline-flex min-h-11 items-center rounded-md bg-charcoal px-4 py-2 font-semibold text-white">
            Montar carga
          </Link>
          <Link href="/expedicao/piloto-parcial?cenario=tablet-avulsos" className="inline-flex min-h-11 items-center rounded-md border border-border bg-white px-4 py-2 font-semibold text-charcoal">
            Testar romaneio e retorno de equipamentos
          </Link>
        </div>
      )}
      {!canView ? (
        <Panel>
          <PanelBody>
            <EmptyState
              icon={LockKeyhole}
              title="Acesso restrito"
              description="Seu perfil não possui permissão para visualizar apontamentos de produção."
            />
          </PanelBody>
        </Panel>
      ) : (
        <Panel id="fila-de-apontamento">
          <PanelHeader
            title={servico ? servico.obra + " · PROD " + servico.prod + " · " + servico.codigo : "Fila de apontamento"}
            description="As ações abaixo atualizam a peça, a etapa e a visão de gestão da PROD."
          />
          <PanelBody>
            {snapshot.prodPieces.length === 0 ? (
              <EmptyState
                icon={ClipboardCheck}
                title="Nenhuma peça cadastrada"
                description="Importe ou cadastre peças na PROD antes de iniciar os apontamentos."
              />
            ) : (
              <ProductionPointingBoard
                key={servico?.chave ?? "fila-geral"}
                ordemSelecionada={servico ? { prod: servico.prodId, etapa: servico.etapaId, pecaEtapa: servico.etapaPecaId } : undefined}
                prioridadeMontagem={quadro ? { etapa: quadro.servicos[0]?.etapaId, prods: organizar(quadro).ativos.map(s => s.prodId) } : undefined}
                clients={snapshot.clients}
                contracts={snapshot.contracts}
                prods={snapshot.prods}
                stages={snapshot.stages}
                pieces={snapshot.prodPieces}
                pieceStages={snapshot.prodPieceStages}
                operators={snapshot.productionOperators}
                pointingReasons={snapshot.pointingReasons}
                pointingSettings={snapshot.pointingSettings}
                indirectActivityReasons={snapshot.indirectActivityReasons}
                indirectActivitySessions={snapshot.indirectActivitySessions}
                timeEntries={snapshot.stageTimeEntries}
                canPerform={canPerform}
                canViewProds={canAccessModule(access, MODULE_ACCESS.prods)}
                canArchiveExpedition={access.isMaster}
                canRollback={canRollback}
                canAdjustTime={canAdjustTime}
                canReleaseProduction={canReleaseProduction}
                serverNowIso={serverNowIso}
              />
            )}
          </PanelBody>
        </Panel>
      )}
    </div>
  );
}
