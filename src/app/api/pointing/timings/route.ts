import { getHttpStatus, requirePermissionAccess } from "@/lib/server-access";
import { timingBatch } from "@/lib/pointing-timing";

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return new Response(null, { status: 403 });
  }
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return new Response(null, { status: 415 });
  }
  const maxBytes = 8192;
  if (Number(request.headers.get("content-length")) > maxBytes) return new Response(null, { status: 413 });
  const reader = request.body?.getReader();
  if (!reader) return new Response(null, { status: 400 });
  let bytes = 0;
  let body = "";
  const decoder = new TextDecoder();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > maxBytes) {
        await reader.cancel();
        return new Response(null, { status: 413 });
      }
      body += decoder.decode(value, { stream: true });
    }
    body += decoder.decode();
  } catch {
    return new Response(null, { status: 400 });
  }
  let payload: unknown;
  try { payload = JSON.parse(body); } catch { return new Response(null, { status: 400 }); }
  const batch = timingBatch.safeParse(payload);
  if (!batch.success) return new Response(null, { status: 400 });
  try {
    const { admin, profile } = await requirePermissionAccess("production.pointing.view");
    const { device, enrollment, samples } = batch.data;
    const { error } = await admin.from("production_pointing_timings").upsert(samples.map(sample => ({
      id: sample.id, company_id: profile.company_id, device_id: device, enrollment,
      step: sample.step, duration_ms: sample.ms, measured_at: sample.measured_at,
    })), { onConflict: "id", ignoreDuplicates: true });
    return new Response(null, { status: error ? 503 : 204 });
  } catch (error) {
    return new Response(null, { status: getHttpStatus(error) });
  }
}
