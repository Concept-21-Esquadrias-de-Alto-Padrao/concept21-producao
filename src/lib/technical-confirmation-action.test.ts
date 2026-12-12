import { beforeEach, describe, expect, it, vi } from "vitest";
import { ReceiptConfirmationError } from "./technical-confirmation";

const mocks = vi.hoisted(() => ({
  permission: vi.fn(), acknowledge: vi.fn(), read: vi.fn(), revalidate: vi.fn(),
}));
vi.mock("next/cache", () => ({revalidatePath:mocks.revalidate}));
vi.mock("@/lib/server-access", () => ({requirePermissionAccess:mocks.permission}));
vi.mock("@/lib/technical-receipt-server", () => ({
  acknowledgeDelivery:mocks.acknowledge, readPendingConfirmation:mocks.read, readTechnicalOrders:vi.fn(),
}));
import { retryTechnicalConfirmation } from "../app/technical-receipt-actions";

const sample = {confirmed_at:null,order_id:"ordem",delivery_id:"entrega",source:"tecnico:empresa",version:"versão",linked_by:"operador-anterior"};
function database(updateOk: boolean) {
  const update = vi.fn();
  const from = (table: string) => {
    let writing = false;
    const chain = {
      select:()=>chain, eq:()=>chain,is:()=>chain,
      update:(values: unknown)=>{writing=true;update(values);return chain;},
      single:async()=>({error:null,data:table==="production_prods"
        ? {id:"prod",prod_number:"1",contract:{active:true,contract_number:"QA"}} : sample}),
      maybeSingle:async()=>({error:writing && !updateOk ? {code:"unavailable"} : null,data:updateOk?{prod_id:"prod"}:null}),
    };
    return chain;
  };
  mocks.permission.mockResolvedValue({admin:{from},authUserId:"usuario-atual",profile:{company_id:"empresa",id:"perfil-atual"}});
  return update;
}

describe("mensagens de reenvio na ficha da PROD",()=>{
  beforeEach(()=>{vi.resetAllMocks();});
  it("mantém o vínculo pendente e explica a recusa do Portal",async()=>{
    const update=database(true);
    mocks.acknowledge.mockRejectedValue(new ReceiptConfirmationError("portal_denied"));
    const result=await retryTechnicalConfirmation("prod");
    expect(result.warning).toBe(true);
    expect(result.message).toContain("primeiro acesso");
    expect(update).not.toHaveBeenCalled();
  });
  it("distingue a gravação local pendente e sincroniza sem confirmar a entrega novamente",async()=>{
    database(false);
    mocks.acknowledge.mockResolvedValue(undefined);
    expect((await retryTechnicalConfirmation("prod")).message).toContain("Sincronizar confirmação na Produção");
    expect(mocks.acknowledge).toHaveBeenCalledWith(expect.objectContaining({profile:{id:"perfil-atual",company_id:"empresa"}}),"prod",sample);
    const update=database(true);
    mocks.read.mockResolvedValue("recorded");
    expect((await retryTechnicalConfirmation("prod",true)).warning).toBe(false);
    expect(update).toHaveBeenCalledOnce();
    expect(mocks.acknowledge).toHaveBeenCalledOnce();
  });
});
