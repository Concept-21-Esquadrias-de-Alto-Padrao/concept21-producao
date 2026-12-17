import { z } from "zod";

export const timingStep = z.enum(["open_link", "open_navigation", "switch_stage", "expand_prod", "select_to_start"]);
export type TimingStep = z.infer<typeof timingStep>;
export const maxTimingMs = 120_000;
export const timingSample = z.object({
  id: z.uuid(),
  step: timingStep,
  ms: z.number().int().min(0).max(maxTimingMs),
  measured_at: z.iso.datetime(),
}).strict();
export type TimingSample = z.infer<typeof timingSample>;
export const timingBatch = z.object({
  device: z.uuid(),
  enrollment: z.enum(["model_m11", "factory_link"]),
  samples: z.array(timingSample).min(1).max(16),
}).strict();
