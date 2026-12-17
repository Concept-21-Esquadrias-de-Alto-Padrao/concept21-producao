import { beforeEach, expect, it, vi } from "vitest";
import { receiptPermission } from "@/lib/technical-receipt";

const mocks = vi.hoisted(() => ({ profile: vi.fn(), flags: vi.fn(), read: vi.fn(), from: vi.fn() }));
vi.mock("@/lib/server-access", () => ({ requireAuthenticatedProfile: mocks.profile, getCurrentPermissionFlags: mocks.flags }));
vi.mock("@/lib/technical-receipt-server", () => ({ readAvailableTechnicalOrders: mocks.read }));
import { findAvailableTechnicalOrders } from "./technical-order-availability";

const id = "00000000-0000-4000-8000-000000000001";
const row = { id, prod_number: "1", lifecycle: null, contract: { contract_number: "QA", lifecycle: null } };
const query = {
  select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), in: vi.fn().mockReturnThis(),
  is: vi.fn().mockReturnThis(), overrideTypes: vi.fn(),
};
beforeEach(() => {
  vi.clearAllMocks();
  mocks.profile.mockResolvedValue({ profile: { company_id: "empresa" }, admin: { from: mocks.from } });
  mocks.flags.mockResolvedValue({ permissions: { "production.prods.view": true, [receiptPermission]: true } });
  mocks.from.mockReturnValue(query);
  query.overrideTypes.mockResolvedValue({ data: [row], error: null });
  mocks.read.mockResolvedValue({ available: [{ contract: "QA", prod: "1" }], unavailable: false });
});

it.each(["production.prods.view", receiptPermission])("não consulta ordens sem %s", async missing => {
  mocks.flags.mockResolvedValue({ permissions: { "production.prods.view": true, [receiptPermission]: true, [missing]: false } });
  expect(await findAvailableTechnicalOrders([id])).toEqual({ids:[], unavailable:false});
  expect(mocks.from).not.toHaveBeenCalled();
  expect(mocks.read).not.toHaveBeenCalled();
});

it("verifica a empresa, o recibo e a referência local e usa o número cadastrado no servidor", async () => {
  query.overrideTypes.mockResolvedValue({data:[row,
    { ...row, prod_number:"2", lifecycle:{ state:"cancelada" } },
    { ...row, prod_number:"3", contract:{ ...row.contract, lifecycle:{ archived_at:"2026-12-01" } } }], error:null});
  expect(await findAvailableTechnicalOrders([id])).toEqual({ids:[id], unavailable:false});
  expect(query.eq.mock.calls).toEqual([["company_id", "empresa"], ["contract.company_id", "empresa"], ["contract.active", true]]);
  expect(query.is.mock.calls).toEqual([["external_id", null], ["external_source", null], ["receipt", null]]);
  expect(query.in).toHaveBeenCalledWith("id", [id]);
  expect(mocks.read).toHaveBeenCalledWith("empresa", [{contract:"QA", prod:"1"}]);
});

it("distingue ausência de ordem de falha na consulta", async () => {
  mocks.read.mockResolvedValueOnce({ available: [{contract:"Outro", prod:"1"}], unavailable: false })
    .mockRejectedValueOnce(new Error("indisponível"));
  expect(await findAvailableTechnicalOrders([id])).toEqual({ids:[], unavailable:false});
  expect(await findAvailableTechnicalOrders([id])).toEqual({ids:[], unavailable:true});
});
