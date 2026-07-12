/**
 * @ceoclaw/pm-mcp-core — EVM calculation (byte-for-byte from standalone MCP)
 *
 * Ported EXACTLY from freeclaude-dev/mcp-servers/ceoclaw-pm/src/index.ts
 */

import type { EVMetrics } from './types.js';

export function calculateEVM(bac: number, pv: number, ev: number, ac: number): EVMetrics {
  const cv = ev - ac; // Cost Variance
  const sv = ev - pv; // Schedule Variance
  const cpi = ac > 0 ? ev / ac : 0; // Cost Performance Index
  const spi = pv > 0 ? ev / pv : 0; // Schedule Performance Index
  const eac = cpi > 0 ? bac / cpi : bac * 2; // Estimate at Completion
  const etc = eac - ac; // Estimate to Complete
  const tcpi = (bac - ev) / (bac - ac); // To-Complete Performance Index
  const vac = bac - eac; // Variance at Completion
  const completePct = bac > 0 ? (ev / bac) * 100 : 0; // % Complete

  return {
    cv,
    sv,
    cpi,
    spi,
    eac,
    etc,
    tcpi,
    vac,
    completePct,
    health: cpi >= 0.9 && spi >= 0.9 ? '🟢 Healthy' : cpi >= 0.8 && spi >= 0.8 ? '🟡 Warning' : '🔴 Critical',
  };
}
