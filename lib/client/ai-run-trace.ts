import type { z } from "zod";

import type { AIRunTrace } from "@/lib/ai/trace";
import { parseApiResponse } from "@/lib/client/parse-api-response";
import { aiRunTraceSchema } from "@/lib/validators/client-api-responses";

type ParsedAIRunTrace = z.infer<typeof aiRunTraceSchema>;

export function toAIRunTrace(value: ParsedAIRunTrace): AIRunTrace {
  return value as unknown as AIRunTrace;
}

export async function parseAIRunTraceResponse(
  response: Response,
  options: { invalidShapeMessage?: string; errorMessage?: string } = {}
): Promise<AIRunTrace> {
  const parsed = await parseApiResponse(response, aiRunTraceSchema, options);
  return toAIRunTrace(parsed);
}
