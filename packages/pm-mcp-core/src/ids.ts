/**
 * @ceoclaw/pm-mcp-core — ID generation (byte-for-byte from standalone MCP)
 *
 * genId() ported EXACTLY from freeclaude-dev/mcp-servers/ceoclaw-pm/src/index.ts
 * Format: {timestamp-base36}{random-base36}
 */

export function genId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
