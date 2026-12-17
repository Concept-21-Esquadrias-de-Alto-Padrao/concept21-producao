import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "./route";

const mocks = vi.hoisted(() => ({ access: vi.fn(), upsert: vi.fn() }));
vi.mock("@/lib/server-access", () => ({ requirePermissionAccess: mocks.access, getHttpStatus: () => 403 }));
const origin = "https://example.invalid";
const sample = { id: "00000000-0000-4000-a000-000000000001", step: "switch_stage", ms: 18, measured_at: "2026-11-27T12:00:00.000Z" };
const data = { device: "00000000-0000-4000-a000-000000000002", enrollment: "factory_link", samples: [sample] };
const post = (body: unknown, sender = origin) => POST(new Request(origin + "/api/pointing/timings", {
  method: "POST", headers: { origin: sender, "content-type": "application/json" }, body: JSON.stringify(body),
}));
beforeEach(() => {
  vi.clearAllMocks();
  mocks.upsert.mockResolvedValue({ error: null });
  mocks.access.mockResolvedValue({ admin: { from: () => ({ upsert: mocks.upsert }) }, profile: {company_id: "empresa"} });
});
it("saves only timings for the authorized company and deduplicates sample IDs", async () => {
  expect((await post(data)).status).toBe(204);
  expect(mocks.access).toHaveBeenCalledWith("production.pointing.view");
  expect(mocks.upsert).toHaveBeenCalledWith([{ id: sample.id, step: sample.step, duration_ms: 18,
    measured_at: sample.measured_at, device_id: data.device, enrollment: data.enrollment, company_id: "empresa" }],
    { onConflict: "id", ignoreDuplicates: true });
});
it("rejects unrelated identifiers, oversized batches and foreign origins", async () => {
  expect((await post({ ...data, operator: "unexpected" })).status).toBe(400);
  expect((await post({ ...data, samples: [{...sample, piece: "unexpected"}] })).status).toBe(400);
  expect((await post({ ...data, samples: Array(17).fill(sample) })).status).toBe(400);
  expect((await post("x".repeat(9000))).status).toBe(413);
  expect((await post(data, "https://other.invalid")).status).toBe(403);
  expect(mocks.access).not.toHaveBeenCalled();
});
it("does not write for an unauthorized session and returns a retryable failure on storage errors", async () => {
  mocks.access.mockRejectedValueOnce(new Error("forbidden"));
  expect((await post(data)).status).toBe(403);
  expect(mocks.upsert).not.toHaveBeenCalled();
  mocks.upsert.mockResolvedValueOnce({error: {message:"offline"}});
  expect((await post(data)).status).toBe(503);
});
