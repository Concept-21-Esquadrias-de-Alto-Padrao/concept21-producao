import { prodIdentificationParts } from "@/lib/production";
import type { Client, ProductionContract, ProductionProd } from "@/lib/types";

export function ProdIdentity({
  client,
  contract,
  prod,
  compact = false,
}: {
  client: Pick<Client, "name">;
  contract: Pick<ProductionContract, "contract_number">;
  prod: Pick<ProductionProd, "prod_number">;
  compact?: boolean;
}) {
  const [clientAndContract, prodLabel] = prodIdentificationParts(client, contract, prod);
  return (
    <span className={compact ? "text-sm font-semibold" : "text-base font-semibold"}>
      {clientAndContract} - <span className="inline-block max-w-full wrap-anywhere">{prodLabel}</span>
    </span>
  );
}
