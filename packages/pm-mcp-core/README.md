# @ceoclaw/pm-mcp-core

**CEOClaw PM MCP Core** — shared package for PM tools unification across MCP implementations.

## Status

**🟢 Phase 3 (cutover)** — default backend switched `json` → `api` (Postgres via CEOClaw REST API). `json`/`dual` still available via explicit `PM_STORAGE_BACKEND`. A `pm-backfill` CLI now exists (`src/cli/backfill.ts`) to import pre-cutover JSON history into Postgres, but **it has not been run against any live environment/data yet** — only new writes after cutover land in the API automatically. See "Migration status" below before relying on the default in an environment with existing JSON data.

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

`CeoclawApiAdapter` only talks to the REST API (create/read/update via HTTP) — it never reads
the JSON files, and `DualAdapter` only mirrors *new* writes going forward (json stays the read
path there too). Practical implication: flipping the default to `api` does not backfill history
by itself — any project/task/EVM data that only exists in `~/.freeclaude/pm/*.json` from a prior
`json`/unset-default run stays invisible to the API-backed dashboard until `pm-backfill` (or an
equivalent) is run by hand. Environments that still need the legacy JSON data must either keep
`PM_STORAGE_BACKEND=json`/`dual` explicitly, or run `pm-backfill --apply` once before switching.

**`pm-backfill` CLI** (`src/cli/backfill.ts`, exported functions `runBackfill`/`parseArgs`):
reads `projects.json`/`tasks.json`/`evm.json` from a JSON storage dir (default same as
`JsonFileAdapter`: `~/.freeclaude/pm`) and creates them via a `CeoclawApiAdapter`, in order
(projects → tasks → evm) since tasks/evm need the new api-side `projectId`.

```bash
# Dry run (default) — read-only, no network/credentials required, prints a plan + counters
pnpm exec tsx packages/pm-mcp-core/src/cli/backfill.ts --dir ~/.freeclaude/pm

# Apply — requires CEOCLAW_API_URL / CEOCLAW_API_KEY / CEOCLAW_WORKSPACE_ID
pnpm exec tsx packages/pm-mcp-core/src/cli/backfill.ts --dir ~/.freeclaude/pm --apply
```

- **Idempotent by ledger, not by id.** The api mints its own ids on create (POST handlers set
  `id: randomUUID()` server-side; client-supplied id is never honored), so re-running can't
  dedupe by id-equality against the api. Instead a local ledger file
  (`<dir>/.pm-backfill-ledger.json` by default) maps `jsonId → apiId` for everything already
  migrated; re-running the same `--dir`/`--ledger` skips anything already in the ledger and
  creates nothing twice.
- **Orphan detection.** A task/evm record whose `projectId` doesn't resolve to any project in
  `projects.json` (and isn't already migrated) is skipped and counted as an error, not silently
  attached to the wrong project.
- **Known gaps found while building this** (not fixed here, tracked for later):
  - `CeoclawApiAdapter.createTask` does not forward `actualHours` in its POST body — actual-cost
    history will not carry over even once tasks are backfilled.
  - `CeoclawApiAdapter.recordEVM` POSTs `/api/evm/record`, which doesn't exist in `app/api/evm/*`
    yet (only `GET /`, `/snapshot`, `/history`). EVM backfill will error against a real server
    until that endpoint ships; failures are caught per-record (`evm.errors`) and don't abort the
    rest of the run.
- **Not run against live data.** This CLI has only been exercised against json fixtures + a mock
  adapter (`src/__tests__/backfill.spec.ts`). Running `--apply` against a real workspace is a
  separate, deliberate step — take a Postgres/JSON backup first, dry-run to review the plan, then
  apply.

## Phase 3 scope (this branch)

- ✅ Cutover default → `api` (`createStorage()` with no options/env now returns `CeoclawApiAdapter`)
- ✅ DualAdapter (`PM_STORAGE_BACKEND=dual`)
- ✅ Consolidated handlers: `standalone`, `inprocess`, `bidi` subpath exports
- ✅ Contract + dual adapter tests
- ✅ Pyrfor bridge accepts `dual`/`api` backend when `PM_USE_MCP_CORE=1`
- ✅ Migration CLI (`pm-backfill`, one-time JSON → Postgres backfill) — built + tested against
  fixtures/mock adapter; 🔜 not yet run against a live environment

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
# includes src/__tests__/backfill.spec.ts (pm-backfill: dry-run plan, apply + idempotent re-run,
# projectId remap, orphan detection, per-record error isolation — mock adapter, no network)
cd packages/pm-mcp-core && pnpm test

# Typecheck
pnpm exec tsc --noEmit -p packages/pm-mcp-core/tsconfig.json
```
