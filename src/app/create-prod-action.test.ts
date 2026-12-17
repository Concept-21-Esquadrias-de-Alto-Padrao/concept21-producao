import { afterEach, beforeEach, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ client: vi.fn(), insert: vi.fn(), redirect: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ hasSupabaseEnv: () => true, createSupabaseServerClient: db.client }));
vi.mock("@/lib/supabase/admin", () => ({ getSupabaseAdminClient: () => ({}) }));
vi.mock("@/lib/server-access", () => ({ hasActiveMasterRole: async () => false }));
vi.mock("@/lib/system-maintenance-server", () => ({ getSystemMaintenanceState: async () => ({ enabled: false }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: db.redirect }));
import { createProdAction } from "./actions";

const owner = "00000000-0000-4000-8000-000000000001";
const contract = "00000000-0000-4000-8000-000000000002";
const initial = { ok: false, message: "" };
function form() {
  const data = new FormData();
  data.set("contract_id", contract);
  data.set("prod_number", "1");
  data.set("delivery_forecast", "2027-01-01");
  return data;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("PRODUCTION_DEFAULT_OWNER_PROFILE_ID", owner);
  vi.stubEnv("CORPORATE_GATE_ENABLED", "false");
  const profile = {
    select: () => profile,
    eq: () => profile,
    maybeSingle: async () => ({ data: { id: owner, company_id: "empresa", status: "active" }, error: null }),
  };
  db.client.mockResolvedValue({
    auth: { getUser: async () => ({ data: { user: { id: "autor" } } }) },
    rpc: async () => ({ data: true, error: null }),
    from: (table: string) => {
      if (table === "profiles") return profile;
      if (table === "production_prods") return { insert: db.insert };
      throw new Error("Tabela inesperada: " + table);
    },
  });
  db.insert.mockResolvedValue({ error: null });
  db.redirect.mockImplementation(() => { throw new Error("redirecionamento"); });
});
afterEach(() => vi.unstubAllEnvs());

it("grava sem requisitar leitura da linha e abre a ficha do mesmo cadastro", async () => {
  await expect(createProdAction(initial, form())).rejects.toThrow("redirecionamento");
  const record = db.insert.mock.calls[0][0];
  expect(record).toMatchObject({ id: expect.any(String), owner_profile_id: owner, planned_end_date: "2026-12-31" });
  expect(db.redirect).toHaveBeenCalledWith(`/prods/${record.id}?cadastro=novo#ordem-tecnica`);
});

it("mantém a data informada e a escolha explícita de deixar sem responsável", async () => {
  const data = form();
  data.set("planned_end_date", "2026-12-28");
  data.set("owner_profile_id", "");
  await expect(createProdAction(initial, data)).rejects.toThrow("redirecionamento");
  expect(db.insert).toHaveBeenCalledWith(expect.objectContaining({ owner_profile_id: null, planned_end_date: "2026-12-28" }));
});

it("só abre a ficha após uma gravação bem-sucedida", async () => {
  db.insert.mockResolvedValue({ error: { message: "duplicate key" } });
  expect(await createProdAction(initial, form())).toMatchObject({ ok: false });
  expect(db.redirect).not.toHaveBeenCalled();
});
