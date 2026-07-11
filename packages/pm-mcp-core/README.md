# @ceoclaw/pm-mcp-core

**CEOClaw PM MCP Core** — shared package for PM tools unification across MCP implementations.

## Status

**🟡 Phase 2 (Dual-write + consolidation)** — DualAdapter + consolidated handler modules. Default `json` behavior preserved.

## What It Provides

### 1. StorageAdapter Interface

Unified abstraction over two backends:
- **JsonFileAdapter** — legacy `~/.freeclaude/pm/*.json` files (byte-for-byte compatible)
- **CeoclawApiAdapter** — CEOClaw REST API client (default-OFF in phase 0)

### 2. Type Normalization

Both `id` and `taskId` are accepted (adapter normalizes internally). Status normalization: `in-progress` ↔ `in_progress`.

### 3. EVM Calculation

Ported byte-for-byte from standalone MCP: CPI, SPI, EAC, ETC, health (🟢/🟡/🔴).

### 4. PM_STORAGE_BACKEND Flag

Environment variable controls backend:
- `json` (default) — JsonFileAdapter, current behavior
- `api` — CeoclawApiAdapter, requires CEOCLAW_API_URL + CEOCLAW_API_KEY
- `dual` — DualAdapter: writes json + api (best-effort), reads json, structured report log

## Phase 2 scope (this branch)

- ✅ DualAdapter (`PM_STORAGE_BACKEND=dual`)
- ✅ Consolidated handlers: `standalone`, `inprocess`, `bidi` subpath exports
- ✅ Contract + dual adapter tests
- ✅ Pyrfor bridge accepts `dual` backend when `PM_USE_MCP_CORE=1`
- 🔜 Migration CLI, cutover default → `api` (phase 3)

## Phase 0 / F0 skeleton (phase 1)

This skeleton includes:
- ✅ StorageAdapter interface
- ✅ Project/Task/EVMData types
- ✅ id/taskId normalization
- ✅ JsonFileAdapter (byte-for-byte JSON compat with `~/.freeclaude/pm`)
- ✅ CeoclawApiAdapter (default-OFF; REST client, live API not required for tests)
- ✅ `PM_STORAGE_BACKEND=json|api|dual` factory (`dual` → clear phase-2 error)
- ✅ Contract tests (same suite vs Json + mocked Api)
- ✅ JSON compat tests (genId format, writeJSON 2-space + trailing `\\n`)
- ✅ Optional reference wiring: `packages/engine` pyrfor bridge via `PM_USE_MCP_CORE=1`

## Phase 3+ (not this branch)

## Usage (Phase 0 — for testing / flag-gated only)

```typescript
import { createStorage, JsonFileAdapter } from '@ceoclaw/pm-mcp-core';

// Reads PM_STORAGE_BACKEND env, defaults to 'json' (current behavior)
const storage = createStorage();

// Explicit
const jsonAdapter = new JsonFileAdapter({ dir: '/tmp/pm-test' });
```

Pyrfor reference (default OFF):

```bash
PM_USE_MCP_CORE=1 PM_STORAGE_BACKEND=json  # → createStorageBackedCeoclawClient()
```

## Testing

```bash
# Package tests only (isolated vitest 3 + vite 6 — does not use root broken peer chain)
cd packages/pm-mcp-core && pnpm test

# Typecheck
pnpm exec tsc --noEmit -p packages/pm-mcp-core/tsconfig.json
```
