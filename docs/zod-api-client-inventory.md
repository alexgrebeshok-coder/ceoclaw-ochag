# Zod API client validation inventory (BUG-25)

Base: `c652994d`. Wave 1 branch: `auto/zod-api-0207` (merged). Wave 2 branch: `auto/zod-api-wave2-0307`.

## Covered (zod parse at boundary)

| Area | Schema / helper | Consumer |
| --- | --- | --- |
| API client core | `parseApiResponse`, `api.get` + schemas | `lib/client/api-error.ts`, hooks |
| Dashboard snapshot | `projectsListResponseSchema`, task/team/risk schemas | `use-api.ts`, `dashboard-provider-*` |
| Analytics overview | `analyticsOverviewResponseSchema` | `use-analytics-overview.ts`, dashboards, goals, portfolio |
| Analytics team | `teamPerformanceResponseSchema` | `use-analytics-team-performance.ts`, team-performance |
| Analytics recommendations | `analyticsRecommendationsResponseSchema` | `use-analytics-recommendations.ts`, portfolio-cockpit |
| Budget / risks / timeline | dedicated response schemas | `use-budget-data`, `use-risk-data`, `use-timeline-data` |
| AI settings / chat | `aiSettingsResponseSchema`, `aiChatGetResponseSchema` | `hooks/use-ai-chat.ts`, AI settings page |
| Billing / auth register | checkout/portal/register schemas | billing page, signup |
| Finance / resources pages | EVM, team, equipment, materials schemas | `app/finance`, `app/resources` |
| AI ops snapshot | `opsSnapshotSchema` (alerts, webhook/mirror deliveries, circuit breakers) | `app/settings/ai/ops/page.tsx` |
| Kanban / calendar / onboarding | board/calendar/onboarding schemas | kanban, calendar, wizard |
| Notifications / pilot review list | list schemas | dashboard actions, ai-run-inspector |
| Meeting → action | `meetingToActionPacketResponseSchema` + `parseMeetingToActionPacketResponse` | `meeting-to-action-page.tsx` |
| Work-report signal packet | `workReportSignalPacketResponseSchema`, delivery/history/trace schemas + parsers | `work-report-action-pilot-controller.ts` |
| AI run poll/apply | `aiRunRecordSchema` + `toAIRunRecord` / `parseAIRunRecordResponse` | meeting page, work-report pilot, `gateway-adapter.ts` |
| AI run trace | `aiRunTraceSchema` + `parseAIRunTraceResponse` | work-report pilot |
| Brief delivery (telegram/email) | `telegramBriefDeliveryResponseSchema`, `emailBriefDeliveryResponseSchema` | brief delivery panels |
| Brief policies (telegram) | `telegramBriefPoliciesListResponseSchema`, `telegramBriefPolicyRecordSchema` | telegram-brief-policy-panel |
| Command center inbox | `exceptionInboxResultSchema` | command-center-page, utils |
| Reconciliation casefiles | `reconciliationCasefileListResultSchema` | reconciliation-casefiles-card |
| Evidence ledger / analyze | `evidenceListResultSchema`, `evidenceAnalysisResultSchema` | evidence-ledger-card |
| Pilot review delivery | `pilotReviewDeliveryStateSchema` (tightened), execution summary | pilot-review-delivery-panel |

## Remainder (raw `response.json()` and/or `as` — wave 3+)

| File | Notes |
| --- | --- |
| `components/pilot-feedback/pilot-feedback-page.tsx` | Feedback list |
| `components/work-reports/escalation-queue-card.tsx` | Escalation list |
| `components/work-reports/report-builder-form.tsx` | Create report response |
| `components/work-reports/report-review-card.tsx` | Review actions |
| `components/work-reports/video-fact-intake-form.tsx` | Video fact intake |
| `components/imports/imports-page.tsx` | Import result |
| `components/tenant-onboarding/*`, `tenant-readiness/*` | Onboarding runbook / cutover |
| `components/tasks/task-dependency-manager.tsx` | Dependencies (typed locals, no zod) |
| `components/settings/yandex-integration.tsx` | Yandex disk info |
| `components/demo/public-demo-chat.tsx` | Demo chat (partial schema elsewhere) |
| `components/time/timer-widget.tsx` | Timer API |
| `components/auth/signup-form.tsx` | Error payload only |
| `lib/hooks/use-api.ts` | Demo mutate typing bridges (`as MutateFn`) — not API response casts |
| `lib/ai/context-provider.tsx` | SSE `onDone` stream payload |
| Export blob path in work-report pilot | Binary export uses `apiErrorPayloadSchema` on failure only |

## Self-review: `z.unknown()` downstream

| Schema field | Downstream reads? | Verdict |
| --- | --- | --- |
| `aiChatResponseSchema.facts/confidence/context` | Chat UI reads optional fields | Kept loose; chat hook validates envelope only |
| `evmSnapshotResponseSchema.snapshot/metrics/source` | Finance page reads typed EVM after parse | **Remainder** — finance uses separate typed parse path; z.unknown retained for snapshot blob |
| `pilotReviewDeliveryStateSchema` policies/history | Pilot panel | **Tightened** (wave 2) |
| `portfolioEvmResponseSchema.summary` | Portfolio finance widgets | Record passthrough; fields accessed by key in UI — acceptable with `.passthrough()` |
| Ops / analytics / settings (this iteration) | Ops page, analytics dashboards, AI settings | **Tightened** — no `z.record(z.unknown())` on hot paths |

## tsc baseline check

```
base (c652994d): 33 errors
HEAD:            33 errors
diff:            empty (identical error list)
```
