/**
 * @ceoclaw/pm-mcp-core — Dual-write report log types
 *
 * Structured entries for API failures and json↔api divergences (no throws).
 */

export type DualReportKind = 'api_error' | 'divergence';

export interface DualReportEntry {
  timestamp: string;
  operation: string;
  kind: DualReportKind;
  details: Record<string, unknown>;
}

export type DualReportCallback = (entry: DualReportEntry) => void;

export function createReportEntry(
  operation: string,
  kind: DualReportKind,
  details: Record<string, unknown>,
): DualReportEntry {
  return {
    timestamp: new Date().toISOString(),
    operation,
    kind,
    details,
  };
}
