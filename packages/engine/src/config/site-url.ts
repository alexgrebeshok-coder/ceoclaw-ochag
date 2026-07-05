const DEFAULT_SITE_URL = "http://localhost:3000";

function normalizeSiteUrl(rawUrl: string): URL {
  const trimmed = rawUrl.trim();
  const candidate =
    trimmed.startsWith("http://") || trimmed.startsWith("https://") ? trimmed : `https://${trimmed}`;

  try {
    const parsed = new URL(candidate);
    if (!parsed.hostname) {
      throw new Error("missing hostname");
    }
    return parsed;
  } catch {
    return new URL(DEFAULT_SITE_URL);
  }
}

export function getSiteUrl(): URL {
  const configuredUrl = process.env.NEXT_PUBLIC_SITE_URL ?? process.env.VERCEL_URL ?? DEFAULT_SITE_URL;
  return normalizeSiteUrl(configuredUrl);
}

export const siteUrl = getSiteUrl();
