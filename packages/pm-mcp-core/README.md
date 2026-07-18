# @ceoclaw/pm-mcp-core

**CEOClaw PM MCP Core** — shared package for PM tools unification across MCP implementations.

## Status

**🟢 Phase 3 (cutover)** — default backend switched `json` → `api` (Postgres via CEOClaw REST API). `json`/`dual` still available via explicit `PM_STORAGE_BACKEND`. No migration CLI exists yet — pre-cutover JSON history (`~/.freeclaude/pm/*.json`) is NOT auto-imported into Postgres; only new writes after cutover land in the API. See "Migration status" below before relying on the default in an environment with existing JSON data.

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
- `api` (default) — CeoclawApiAdapter, requires CEOCLAW_API_KEY + CEOCLAW_WORKSPACE_ID (CEOCLAW_API_URL optional, defaults to `http://localhost:3000`)
- `json` — JsonFileAdapter, legacy `~/.freeclaude/pm/*.json` behavior (explicit opt-in)
- `dual` — DualAdapter: writes json + api (best-effort), reads json, structured report log

### Migration status (as of phase 3 cutover)

There is **no migration/import script** in this package. `CeoclawApiAdapter` only talks to the
REST API (create/read/update via HTTP) — it never reads the JSON files, and `DualAdapter` only
mirrors *new* writes going forward (json stays the read path there too). Practical implication:
flipping the default to `api` does not backfill history — any project/task/EVM data that only
exists in `~/.freeclaude/pm/*.json` from a prior `json`/unset-default run stays invisible to the
API-backed dashboard until a real migration script is written and run by hand. Environments that
still need the legacy JSON data must either keep `PM_STORAGE_BACKEND=json`/`dual` explicitly, or
get a one-time import script (not built yet) run before switching.

## Phase 3 scope (this branch)

- ✅ Cutover default → `api` (`createStorage()` with no options/env now returns `CeoclawApiAdapter`)
- ✅ DualAdapter (`PM_STORAGE_BACKEND=dual`)
- ✅ Consolidated handlers: `standalone`, `inprocess`, `bidi` subpath exports
- ✅ Contract + dual adapter tests
- ✅ Pyrfor bridge accepts `dual`/`api` backend when `PM_USE_MCP_CORE=1`
- 🔜 Migration CLI (one-time JSON → Postgres backfill) — not built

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

// Reads PM_STORAGE_BACKEND env, defaults to 'api' (Postgres via CEOClaw REST)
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
