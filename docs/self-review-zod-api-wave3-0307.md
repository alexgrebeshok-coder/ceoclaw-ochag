# Self-review: zod API rollout wave 3 (BUG-25, final)

Date: 2026-07-03. Branch: `auto/zod-api-wave3-0307`. Parent: `auto/zod-api-wave2-0307` @ `bf250c9b`. Base: `main` @ `c965ae9a`.

## tsc base ↔ HEAD (actual)

```bash
cd ~/ceoclaw-dev && git checkout main && npx tsc --noEmit 2>&1 | grep 'error TS' | sort > /tmp/tsc-base-wave3.txt
git checkout auto/zod-api-wave3-0307 && npx tsc --noEmit 2>&1 | grep 'error TS' | sort > /tmp/tsc-head-wave3.txt
diff /tmp/tsc-base-wave3.txt /tmp/tsc-head-wave3.txt; wc -l /tmp/tsc-base-wave3.txt /tmp/tsc-head-wave3.txt
```

```
      33 /tmp/tsc-base-wave3.txt
      33 /tmp/tsc-head-wave3.txt
```

`diff` output: **empty** (identical error lists).

## vitest (actual)

```bash
npx vitest run 2>&1 | tail -3
```

```
      Tests  4399 passed | 11 skipped (4410)
   Start at  00:30:09
   Duration  44.95s (transform 19.61s, setup 46.65s, import 106.18s, tests 47.00s, environment 150.92s)
```

## eslint changed files (actual)

```bash
npx eslint <17 changed paths>  # see commit
```

Exit code **0**, **0 errors**, **0 warnings** (after removing unused `useCallback` import).

## File → schema → handler

| Consumer | Schema | Handler / source |
| --- | --- | --- |
| `pilot-feedback-page.tsx` L79–151 | `pilotFeedbackListResultSchema`, `pilotFeedbackItemViewSchema` | `app/api/pilot-feedback/route.ts`, `[id]/route.ts` |
| `escalation-queue-card.tsx` | `escalationListResultSchema` | `app/api/work-reports/route.ts` (escalation filter) |
| `report-builder-form.tsx` | `createWorkReportResponseSchema` | `app/api/work-reports/route.ts` POST |
| `report-review-card.tsx` | `workReportViewSchema` | `app/api/work-reports/[id]/*` |
| `video-fact-intake-form.tsx` | `videoFactViewSchema` | work-report video-fact handlers |
| `imports-page.tsx` | `projectImportPreviewResultSchema`, `projectImportValidationResultSchema` | project import API |
| `tenant-onboarding-runbook-panel.tsx` L48–52 | `tenantOnboardingOverviewSchema`, `tenantOnboardingRunbookRecordSchema` | `app/api/tenant-onboarding/route.ts`, `[id]/route.ts` |
| `cutover-decision-register-panel.tsx` | `cutoverDecisionRegisterSchema`, `cutoverDecisionRecordSchema` | `app/api/tenant-readiness/decisions/route.ts` |
| `task-dependency-manager.tsx` L59–77 | `taskDependenciesResponseSchema`, `projectTasksArrayResponseSchema` | `app/api/tasks/[id]/dependencies`, bare array from `/api/projects/:id/tasks` |
| `yandex-integration.tsx` | `yandexDiskInfoResponseSchema` | `app/api/disk/info/route.ts` |
| `public-demo-chat.tsx` | `demoChatResponseSchema` | `app/api/demo/chat/route.ts` |
| `timer-widget.tsx` | `timeEntryResponseSchema` | `app/api/time-entries/route.ts` |
| `signup-form.tsx` | `authRegisterErrorResponseSchema` via `parseJsonValue` | `app/api/auth/register` error body |
| `use-api.ts` L46–56 | `createStaticMutator<T>` (demo SWR, not response cast) | demo workspace static data |
| `context-provider.tsx` L124–214 | `aiStoredConversationSchema`, `aiSseEventSchema` | `app/api/ai/settings`, `chat` GET; SSE from `chat` POST `stream:true` |
| `work-report-action-pilot-controller.ts` L300–312 | `apiErrorPayloadSchema` on failure; success = `blob()` | `app/api/work-reports/[id]/signal-packet/export/route.ts` |

## False positions

- `tenant-onboarding-page.tsx`, `tenant-readiness-page.tsx` — shell pages, no client `fetch`/`json()`.
- `work-reports-page.tsx` — inventory only; parsing lives in child components / controller.

## SSE / blob

- **SSE:** `aiSseEventSchema` discriminated union (`token` / `done` / `error`) mirrors `writeSse` payloads in `app/api/ai/chat/route.ts` L357–373. Full stream body is not JSON; each `data:` line is validated.
- **Blob export:** success is `application/octet-stream` / file download via `response.blob()`. Errors use `apiErrorPayloadSchema`; binary body has no JSON schema by design.

## Remainder

**Empty** — wave 3 closes BUG-25 client inventory remainder.
