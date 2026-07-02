import type { ZodType } from "zod";

import { apiErrorPayloadSchema } from "@/lib/validators/client-api-responses";

export class APIError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string
  ) {
    super(message);
    this.name = "APIError";
  }
}

export function isAuthApiError(error: unknown): error is APIError {
  return error instanceof APIError && (error.status === 401 || error.status === 403);
}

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

async function parseSuccessResponse<T>(response: Response, schema: ZodType<T>): Promise<T> {
  if (response.status === 204) {
    throw new APIError("Unexpected empty response", response.status, "EMPTY_RESPONSE");
  }

  const raw: unknown = await response.json();
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new APIError("Invalid API response shape", response.status, "INVALID_RESPONSE");
  }

  return result.data;
}

export async function apiRequest<T>(
  url: string,
  options: RequestInit | undefined,
  schema: ZodType<T>
): Promise<T> {
  const response = await fetch(url, {
    ...options,
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
  });

  if (!response.ok) {
    let message = "Unknown error";
    let code: string | undefined;

    try {
      const errorData: unknown = await response.json();
      message = extractErrorMessage(errorData, message);
      const parsed = apiErrorPayloadSchema.safeParse(errorData);
      if (parsed.success && parsed.data.error && typeof parsed.data.error === "object") {
        code = parsed.data.error.code;
      }
    } catch {
      // Expected: response may not be valid JSON, use defaults
    }

    throw new APIError(message, response.status, code);
  }

  return parseSuccessResponse(response, schema);
}

export function createApiFetcher<T>(schema: ZodType<T>) {
  return (url: string) => api.get(url, schema);
}

export const api = {
  get: <T>(url: string, schema: ZodType<T>) => apiRequest<T>(url, undefined, schema),
  post: <T>(url: string, data: unknown, schema: ZodType<T>) =>
    apiRequest<T>(
      url,
      {
        method: "POST",
        body: JSON.stringify(data),
      },
      schema
    ),
  put: <T>(url: string, data: unknown, schema: ZodType<T>) =>
    apiRequest<T>(
      url,
      {
        method: "PUT",
        body: JSON.stringify(data),
      },
      schema
    ),
  delete: <T>(url: string, schema: ZodType<T>) =>
    apiRequest<T>(
      url,
      {
        method: "DELETE",
      },
      schema
    ),
};
