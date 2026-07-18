import { z } from "zod";

const isoDateSchema = z.string().refine((value) => !Number.isNaN(Date.parse(value)), {
  message: "Invalid date",
});

/** Body sent by @ceoclaw/pm-mcp-core CeoclawApiAdapter.recordEVM (EVMData). */
export const recordEvmSchema = z.object({
  projectId: z.string().trim().min(1),
  date: isoDateSchema,
  pv: z.number().finite().nonnegative(),
  ev: z.number().finite().nonnegative(),
  ac: z.number().finite().nonnegative(),
  bac: z.number().finite().nonnegative(),
});
