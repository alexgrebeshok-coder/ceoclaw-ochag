# Self-review: zod API rollout wave 2 (BUG-25)

Date: 2026-07-02. Branch: `auto/zod-api-wave2-0307`. Base: `main` @ merge `c965ae9a`.

## tsc base ↔ HEAD

```bash
cd ~/ceoclaw-dev && git stash -u 2>/dev/null; git checkout main && npx tsc --noEmit 2>&1 | grep 'error TS' | sort > /tmp/tsc-base.txt
git checkout auto/zod-api-wave2-0307 && npx tsc --noEmit 2>&1 | grep 'error TS' | sort > /tmp/tsc-head.txt
diff /tmp/tsc-base.txt /tmp/tsc-head.txt
wc -l /tmp/tsc-base.txt /tmp/tsc-head.txt
```

Expected: 33 errors each, diff empty.

## z.unknown() audit (new/changed)

- **Tightened:** `pilotReviewDeliveryStateSchema` — policies/history now typed arrays (was `z.record(z.unknown())`).
- **New typed schemas:** brief delivery (telegram/email), telegram policies, exception inbox, reconciliation casefiles, evidence list/analyze, pilot review execution summary.
- **Metadata fields:** `derivedSyncCheckpointViewSchema.metadata`, `evidenceMetadataSchema` use `z.record(z.string(), z.union([string, number, boolean, null]))` — no `z.unknown()`.
- **Kept loose (prior waves, unchanged):** `aiChatResponseSchema` optional facts/confidence/context; `evmSnapshotResponseSchema` snapshot blob.

## Tests

- `npx vitest run`: expect 4399+ pass, 11 skip, 0 fail.
- `npx eslint` on changed files: 0 errors.

## Inventory

See `docs/zod-api-client-inventory.md` — wave 2 covered rows added; remainder starts at pilot-feedback.
