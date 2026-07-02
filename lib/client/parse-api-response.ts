import type { ZodType } from "zod";

import { apiErrorPayloadSchema } from "@/lib/validators/client-api-responses";

function extractErrorMessage(payload: unknown, fallback: string): string {
  const parsed = apiErrorPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    return fallback;
  }

  const error = parsed.data.error;
  if (typeof error === "string" && error.trim()) {
    return error;
  }

  if (error && typeof error === "object" && error.message?.trim()) {
    return error.message;
  }

  return fallback;
}

export async function parseApiResponse<T>(
  response: Response,
  schema: ZodType<T>,
  options: { invalidShapeMessage?: string; errorMessage?: string } = {}
): Promise<T> {
  const raw: unknown = await response.json();

  if (!response.ok) {
    throw new Error(
      extractErrorMessage(raw, options.errorMessage ?? "Request failed")
    );
  }

  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new Error(options.invalidShapeMessage ?? "Invalid API response shape");
  }

  return result.data;
}

export function parseJsonValue<T>(
  raw: unknown,
  schema: ZodType<T>,
  options: { invalidShapeMessage?: string } = {}
): T {
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new Error(options.invalidShapeMessage ?? "Invalid API response shape");
  }

  return result.data;
}
