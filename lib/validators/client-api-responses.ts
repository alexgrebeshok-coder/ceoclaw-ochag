import { z } from "zod";

export const apiErrorPayloadSchema = z.object({
  error: z
    .union([
      z.string(),
      z.object({
        message: z.string().optional(),
        code: z.string().optional(),
      }),
    ])
    .optional(),
  success: z.literal(false).optional(),
});

export const aiChatResponseSchema = z.object({
  success: z.boolean().optional(),
  response: z.string().optional(),
  error: z.string().optional(),
  provider: z.string().optional(),
  model: z.string().optional(),
  runId: z.string().optional(),
  status: z.string().optional(),
  facts: z.unknown().optional(),
  confidence: z.unknown().optional(),
});

export const aiRunRecordSchema = z
  .object({
    id: z.string(),
    status: z.string(),
    prompt: z.string().optional(),
    createdAt: z.string().optional(),
    updatedAt: z.string().optional(),
    errorMessage: z.string().nullable().optional(),
  })
  .passthrough();

export const notificationsListSchema = z.object({
  notifications: z.array(
    z
      .object({
        id: z.string(),
        type: z.string(),
        title: z.string(),
        message: z.string(),
        read: z.boolean(),
        createdAt: z.string(),
        entityType: z.string().optional(),
        entityId: z.string().optional(),
      })
      .passthrough()
  ),
  unreadCount: z.number(),
});

export const pilotReviewDeliveryStateSchema = z.object({
  policies: z.array(z.record(z.string(), z.unknown())).optional(),
  history: z.array(z.record(z.string(), z.unknown())).optional(),
});

export type ParsedAIChatResponse = z.infer<typeof aiChatResponseSchema>;
export type ParsedAIRunRecord = z.infer<typeof aiRunRecordSchema>;
