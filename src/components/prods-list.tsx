"use client";

import { LifecycleBadge } from "./lifecycle-panel";
import { MANUAL_PROD_STATUSES } from "@/lib/prod-progress";

import { ActionFeedback } from "@/components/floating-feedback";

import { Eye, FileSearch, Loader2, Pencil, Save, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { deleteProdAction, updateProdAction } from "@/app/actions";
import { findAvailableTechnicalOrders } from "@/app/prods/technical-order-availability";
import { receiptAvailabilityBatchSize } from "@/lib/technical-receipt";
import { lifecycleView } from "@/lib/lifecycle";
import { Field, inputClass, textareaClass } from "@/components/action-form";
import { PriorityBadge, StatusBadge } from "@/components/badges";
import { ProdDateFields } from "@/components/prod-date-fields";
import { ProdIdentity } from "@/components/prod-identity";
import { priorityLabels, prodStatusLabels } from "@/lib/labels";
import {
  PRIORITIES,
  type ProdMaterial,
  type ProductionContract,
  type ProductionStage,
  type Profile,
} from "@/lib/types";
import type { ProdContext } from "@/lib/production";
import { describeMaterialConfirmation } from "@/lib/production";
import type { OpenProdPlan } from "@/lib/open-prod-planning";
import { formatDate } from "@/lib/utils";

type ActionState = {
  ok: boolean;
  message: string;
};

type ProdsListProps = {
  contexts: ProdContext[];
  plans: Record<string, OpenProdPlan>;
  canSeeMaterials: boolean;
  canSeeDocuments: boolean;
  canCheckOrders: boolean;
  materials: ProdMaterial[];
  contracts: ProductionContract[];
  profiles: Profile[];
  stages: ProductionStage[];
  returnHref: string;
  canEdit: boolean;
  canDelete: boolean;
};

const initialState: ActionState = {
  ok: false,
  message: "",
};

function ProdEditForm({
  context,
  contracts,
  profiles,
  stages,
  onCancel,
  onSaved,
}: {
  context: ProdContext;
  contracts: ProductionContract[];
  profiles: Profile[];
  stages: ProductionStage[];
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [state, formAction, pending] = useActionState(updateProdAction, initialState);

  useEffect(() => {
    if (!state.ok) return;

    const timeout = window.setTimeout(onSaved, 0);
    return () => window.clearTimeout(timeout);
  }, [onSaved, state.ok]);

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="id" value={context.prod.id} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Contrato">
          <select
            name="contract_id"
            className={inputClass}
            defaultValue={context.prod.contract_id}
            required
          >
            {contracts.map((contract) => (
              <option key={contract.id} value={contract.id}>
                {contract.contract_number} - {contract.work_name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Número da PROD">
          <input
            name="prod_number"
            type="text"
            maxLength={50}
            className={inputClass}
            defaultValue={context.prod.prod_number}
            required
          />
        </Field>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Responsável">
          <select
            name="owner_profile_id"
            className={inputClass}
            defaultValue={context.prod.owner_profile_id ?? ""}
          >
            <option value="">Sem responsável</option>
            {profiles.map((profile) => (
              <option key={profile.id} value={profile.id}>
                {profile.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Prioridade">
          <select name="priority" className={inputClass} defaultValue={context.prod.priority}>
            {PRIORITIES.map((priority) => (
              <option key={priority} value={priority}>
                {priorityLabels[priority]}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <ProdDateFields
        defaultPlannedEndDate={context.prod.planned_end_date}
        defaultDeliveryForecast={context.prod.delivery_forecast}
      />

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Início real">
          <input
            name="actual_start_date"
            type="date"
            className={inputClass}
            defaultValue={context.prod.actual_start_date ?? ""}
          />
        </Field>
        <Field label="Conclusão na Produção (automática)">
          <input
            readOnly
            type="date"
            className={inputClass}
            defaultValue={context.prod.actual_end_date ?? ""}
          />
        </Field>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Etapa atual">
          <select
            name="current_stage_id"
            className={inputClass}
            defaultValue={context.prod.current_stage_id ?? ""}
          >
            <option value="">Sem etapa</option>
            {context.prod.current_stage_id && !stages.some((stage) => stage.id === context.prod.current_stage_id) && (
              <option value={context.prod.current_stage_id}>Etapa externa (legado)</option>
            )}
            {stages.map((stage) => (
              <option key={stage.id} value={stage.id}>
                {stage.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Status geral">
          {context.prod.status_origin !== "manual" ? (
            <>
              <output className="block rounded-md border border-border bg-muted px-3 py-2 text-sm">{prodStatusLabels[context.prod.status]} · {context.prod.status_origin === "automatico" ? "calculado pelos apontamentos" : "registro anterior"}</output>
              {context.prod.status_origin !== "historico" && <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" name="pause_prod" value="yes" />Pausar a PROD inteira (exige motivo e apontamentos parados)</label>}
            </>
          ) : (
            <select name="status" className={inputClass} defaultValue={context.prod.status}>
              {MANUAL_PROD_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {prodStatusLabels[status]}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>

      <Field label="Descrição">
        <textarea
          name="description"
          className={textareaClass}
          defaultValue={context.prod.description ?? ""}
        />
      </Field>
      <Field label="Observações (motivo obrigatório ao pausar a PROD)">
        <textarea name="notes" className={textareaClass} defaultValue={context.prod.notes ?? ""} />
      </Field>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={pending}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-md bg-accent px-3 py-2 text-sm font-semibold text-accent-foreground transition hover:bg-orange-500 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {pending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
            {pending ? "Salvando..." : "Salvar"}
          </button>
          <button
            type="button"
            onClick={onCancel}
            disabled={pending}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-md border border-border bg-white px-3 py-2 text-sm font-semibold text-charcoal transition hover:border-orange-200 hover:text-accent disabled:cursor-not-allowed disabled:opacity-60"
          >
            <X className="size-4" />
            Cancelar
          </button>
        </div>
        <ActionFeedback state={state} />
      </div>
    </form>
  );
}

function ProdDeleteForm({ context }: { context: ProdContext }) {
  const [state, formAction, pending] = useActionState(deleteProdAction, initialState);

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        const confirmed = window.confirm(
          `Excluir a PROD ${context.prod.prod_number} de ${context.client.name}? Esta ação é restrita ao Administrador e não pode ser desfeita.`,
        );

        if (!confirmed) {
          event.preventDefault();
        }
      }}
      className="flex flex-col items-end gap-1"
    >
      <input type="hidden" name="id" value={context.prod.id} />
      <button
        type="submit"
        title="Excluir PROD"
        disabled={pending}
        className="grid size-9 place-items-center rounded-md border border-red-200 text-red-600 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pending ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
      </button>
      <ActionFeedback state={state} />
    </form>
  );
}

export function ProdsList({
  contexts,
  plans,
  canSeeMaterials,
  canSeeDocuments,
  canCheckOrders,
  materials,
  contracts,
  profiles,
  stages,
  returnHref,
  canEdit,
  canDelete,
}: ProdsListProps) {
  const [editingProdId, setEditingProdId] = useState<string | null>(null);
  const candidates = canCheckOrders ? contexts
    .filter(({ contract, prod }) => contract.active && lifecycleView(contract) === "em_andamento"
      && !prod.external_source && !prod.external_id)
    .map(({ prod }) => prod.id).join(",") : "";
  const { list, available } = useAvailableOrders(candidates);

  return (
    <div ref={list} id="lista-prods" className="scroll-mt-4 space-y-3">
      {available?.unavailable && <p role="status" className="text-sm text-muted-foreground">
        Não foi possível consultar todas as ordens do Técnico. A lista tentará novamente em instantes.
      </p>}
      {contexts.map((context) => {
        const editing = editingProdId === context.prod.id;
        const prodMaterials = materials.filter((material) => material.prod_id === context.prod.id);
        const plan = plans[context.prod.id];

        return (
          <article key={context.prod.id} data-prod={context.prod.id} className="rounded-md border border-border bg-white p-3">
            {editing ? (
              <ProdEditForm
                context={context}
                contracts={contracts}
                profiles={profiles}
                stages={stages}
                onCancel={() => setEditingProdId(null)}
                onSaved={() => setEditingProdId(null)}
              />
            ) : (
              <>
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3">
                  <div className="min-w-0">
                    <h3 className="wrap-anywhere leading-snug">
                      <ProdIdentity
                        client={context.client}
                        contract={context.contract}
                        prod={context.prod}
                        compact
                      />
                    </h3>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {context.currentStage?.name ?? "Sem etapa"} · {plan ? "Conclusão planejada" : "Entrega prevista"}{" "}
                      {formatDate(plan ? context.prod.planned_end_date : context.prod.delivery_forecast)}
                    </p>
                  </div>
                  <div className="flex items-start gap-2">
                    <Link
                      href={`/prods/${context.prod.id}?returnTo=${encodeURIComponent(returnHref)}`}
                      title="Abrir PROD"
                      className="grid size-9 place-items-center rounded-md border border-border text-zinc-600 transition hover:border-orange-200 hover:text-accent"
                    >
                      <Eye className="size-4" />
                    </Link>
                    {canEdit ? (
                      <button
                        type="button"
                        title="Editar PROD"
                        onClick={() => setEditingProdId(context.prod.id)}
                        className="grid size-9 place-items-center rounded-md border border-border text-zinc-600 transition hover:border-orange-200 hover:text-accent"
                      >
                        <Pencil className="size-4" />
                      </button>
                    ) : null}
                    {canDelete ? <ProdDeleteForm context={context} /> : null}
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                  <LifecycleBadge item={context.prod} />
                  <PriorityBadge priority={context.prod.priority} />
                  <StatusBadge status={context.prod.status} />
                  {plan && <>
                    <span className={`rounded-md px-2 py-1 font-semibold ${plan.window === "atrasada" ? "bg-red-50 text-red-700" : plan.window === "hoje" ? "bg-orange-50 text-orange-800" : "bg-muted text-muted-foreground"}`}>
                      {({ atrasada: "Planejamento atrasado", hoje: "Planejado para hoje", proximos_7_dias: "Próximos 7 dias", futura: "Prazo futuro", sem_data: "Sem data planejada", producao_concluida: "Produção concluída · PROD aberta" })[plan.window]}
                    </span>
                    {canSeeMaterials && <span className="rounded-md bg-muted px-2 py-1 text-muted-foreground">
                      {plan.materials === "sem_registro" ? "Materiais: sem registro" : plan.materials === "pendente" ? `Materiais pendentes: ${plan.materialIssues.join(", ")}` : "Materiais registrados confirmados"}
                    </span>}
                    {canSeeDocuments && <span className="rounded-md bg-muted px-2 py-1 text-muted-foreground">
                      {plan.documents === "sem_registro" ? "Listas: sem conferência registrada" : plan.documents === "pendente" ? `Listas: ${plan.pendingDocuments} item(ns) pendente(s)` : "Itens registrados conferidos"}
                    </span>}
                  </>}
                </div>
                {prodMaterials.length > 0 && <div className="mt-3 grid gap-2 sm:grid-cols-3">
                  {prodMaterials.map((material) => (
                    <span
                      key={material.id}
                      className="rounded-md bg-muted px-2 py-1 text-xs font-semibold text-muted-foreground"
                    >
                      {material.group}: {describeMaterialConfirmation(material.confirmation_status)}
                    </span>
                  ))}
                </div>}
                {available?.ids.has(context.prod.id) && (
                  <div className="mt-3 border-t border-border pt-2">
                    <Link
                      href={`/prods/${context.prod.id}?conferirOrdem=1&returnTo=${encodeURIComponent(returnHref)}#ordem-tecnica`}
                      prefetch={false}
                      className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-md border border-orange-300 bg-orange-50 px-3 py-2 text-sm font-semibold text-orange-900 hover:bg-orange-100"
                    >
                      <FileSearch aria-hidden="true" className="size-4 shrink-0" />
                      <span>Ordem disponível para conferência</span>
                    </Link>
                  </div>
                )}
              </>
            )}
          </article>
        );
      })}
    </div>
  );
}

function useAvailableOrders(candidates: string) {
  const list = useRef<HTMLDivElement>(null);
  const [result, setResult] = useState<{ candidates: string; ids: Set<string>; unavailable: boolean } | null>(null);
  useEffect(() => {
    if (!candidates || !list.current) return;
    let active = true;
    let busy = false;
    const eligible = new Set(candidates.split(","));
    const nearby = new Set<string>();
    const checked = new Map<string, number>();
    const matches = new Set<string>();
    const failures = new Set<string>();
    async function refresh() {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      try {
        while (active && document.visibilityState === "visible") {
          const ids = [...nearby].filter(id => Date.now() - (checked.get(id) ?? 0) >= 60_000)
            .slice(0, receiptAvailabilityBatchSize);
          if (!ids.length) break;
          const batch = await findAvailableTechnicalOrders(ids).catch(() => ({ ids: [] as string[], unavailable: true }));
          if (!active) return;
          for (const id of ids) {
            checked.set(id, Date.now());
            if (batch.ids.includes(id)) matches.add(id); else matches.delete(id);
            if (batch.unavailable && !batch.ids.includes(id)) failures.add(id); else failures.delete(id);
          }
          setResult({ candidates, ids: new Set(matches), unavailable: failures.size > 0 });
        }
      } finally {
        busy = false;
      }
    }
    function recheck() {
      if (document.visibilityState !== "visible") return;
      for (const id of nearby) checked.delete(id);
      void refresh();
    }
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const id = (entry.target as HTMLElement).dataset.prod!;
        if (entry.isIntersecting) nearby.add(id); else nearby.delete(id);
      }
      void refresh();
    }, { rootMargin: "300px 0px" });
    for (const article of list.current.querySelectorAll<HTMLElement>("article[data-prod]")) {
      if (eligible.has(article.dataset.prod!)) observer.observe(article);
    }
    const timer = window.setInterval(recheck, 60_000);
    document.addEventListener("visibilitychange", recheck);
    return () => {
      active = false;
      observer.disconnect();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", recheck);
    };
  }, [candidates]);
  return { list, available: candidates && result?.candidates === candidates ? result : null };
}
