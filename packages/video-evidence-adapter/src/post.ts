import type { EvidenceUpsertInput, PostResult } from './types.js';

export type FetchLike = typeof fetch;

const PRODUCTION_HOST_PATTERNS = [
  /^ceoclaw\.vercel\.app$/i,
  /^www\.ceoclaw\./i,
  /\.neon\.tech$/i,
];

export function resolveApiToken(env: NodeJS.ProcessEnv = process.env): string | null {
  return (
    env.CEOCLAW_API_TOKEN?.trim() ||
    env.CEOCLAW_API_KEY?.trim() ||
    env.DASHBOARD_API_KEY?.trim() ||
    null
  );
}

/** Block prod / Neon — staging and localhost only until owner approves live ingest. */
export function assertSafePostTarget(baseUrl: string): void {
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new Error(`Invalid base URL: ${baseUrl}`);
  }

  const host = url.hostname.toLowerCase();
  if (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.local')) {
    return;
  }
  if (host.includes('staging') || host.includes('preview') || host.includes('vercel.app')) {
    // preview deployments are allowed; explicit production hostnames are not
    if (PRODUCTION_HOST_PATTERNS.some((pattern) => pattern.test(host))) {
      throw new Error(`POST blocked for production host: ${host}`);
    }
    return;
  }

  throw new Error(
    `POST blocked: ${host} is not localhost/staging. Use --dry-run or a local CEOClaw instance.`
  );
}

export async function postEvidenceRecords(
  baseUrl: string,
  records: EvidenceUpsertInput[],
  options: {
    token?: string | null;
    fetchImpl?: FetchLike;
    endpointPath?: string;
  } = {}
): Promise<PostResult> {
  if (records.length === 0) {
    return { posted: 0, skipped: 0, errors: [] };
  }

  assertSafePostTarget(baseUrl);
  const token = options.token ?? resolveApiToken();
  if (!token) {
    throw new Error(
      'API token missing: set CEOCLAW_API_TOKEN (or CEOCLAW_API_KEY / DASHBOARD_API_KEY).'
    );
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const endpoint = new URL(options.endpointPath ?? '/api/evidence', baseUrl).toString();
  const response = await fetchImpl(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(records),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Evidence POST failed (${response.status}): ${body.slice(0, 500)}`);
  }

  const payload = (await response.json()) as { count?: number; records?: unknown[] };
  const posted = payload.count ?? records.length;
  return { posted, skipped: 0, errors: [] };
}
