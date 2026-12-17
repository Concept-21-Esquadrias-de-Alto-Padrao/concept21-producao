"use server";

import { z } from "zod";
import { lifecycleView, type ContractLifecycle, type ProdLifecycle } from "@/lib/lifecycle";
import { MODULE_ACCESS } from "@/lib/module-access";
import { getCurrentPermissionFlags, requireAuthenticatedProfile } from "@/lib/server-access";
import { receiptAvailabilityBatchSize, receiptPermission, type ReceiptOrderKey } from "@/lib/technical-receipt";
import { readAvailableTechnicalOrders } from "@/lib/technical-receipt-server";

type Candidate = {
  id: string;
  prod_number: string;
  lifecycle: Pick<ProdLifecycle, "archived_at" | "completed_at" | "historical_recorded_at" | "state"> | null;
  contract: {
    contract_number: string;
    lifecycle: Pick<ContractLifecycle, "archived_at" | "completed_at" | "historical_recorded_at"> | null;
  };
};
const idsSchema = z.array(z.guid()).max(receiptAvailabilityBatchSize);
const key = (order: ReceiptOrderKey) => JSON.stringify([order.contract, order.prod]);

export async function findAvailableTechnicalOrders(prodIds: string[]): Promise<{ ids: string[]; unavailable: boolean }> {
  const parsed = idsSchema.safeParse(prodIds);
  if (!parsed.success || !parsed.data.length) return { ids: [], unavailable: false };
  try {
    const context = await requireAuthenticatedProfile();
    const access = await getCurrentPermissionFlags([...MODULE_ACCESS.prods, receiptPermission], context);
    if (!access.permissions[MODULE_ACCESS.prods[0]] || !access.permissions[receiptPermission]) {
      return { ids: [], unavailable: false };
    }
    const company = context.profile.company_id;
    const { data, error } = await context.admin.from("production_prods")
      .select(`id,prod_number,lifecycle:production_prod_lifecycle(archived_at,completed_at,historical_recorded_at,state),
        contract:production_contracts!inner(contract_number,lifecycle:production_contract_lifecycle(archived_at,completed_at,historical_recorded_at)),
        receipt:production_technical_receipts()`)
      .eq("company_id", company).eq("contract.company_id", company).eq("contract.active", true)
      .in("id", parsed.data).is("external_id", null).is("external_source", null).is("receipt", null)
      .overrideTypes<Candidate[], { merge: false }>();
    if (error) throw error;
    const candidates = data.filter(row => lifecycleView(row) === "em_andamento" && lifecycleView(row.contract) === "em_andamento")
      .map(row => ({ id: row.id, order: { contract: row.contract.contract_number, prod: String(row.prod_number) } }));
    if (!candidates.length) return { ids: [], unavailable: false };
    const { available, unavailable } = await readAvailableTechnicalOrders(company, candidates.map(row => row.order));
    const matched = new Set(available.map(key));
    return { ids: candidates.filter(row => matched.has(key(row.order))).map(row => row.id), unavailable };
  } catch {
    return { ids: [], unavailable: true };
  }
}
