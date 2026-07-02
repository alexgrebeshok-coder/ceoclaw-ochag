"use client";

import { useState } from "react";
import useSWR from "swr";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/client/api-error";
import { oneCExpenseSyncPreviewSchema } from "@/lib/validators/client-api-responses";
import type { z } from "zod";

type OneCExpenseSyncPreview = z.infer<typeof oneCExpenseSyncPreviewSchema>;

function formatAmount(value: number, currency: string) {
  return new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(value);
}

function readSyncSummary(data: OneCExpenseSyncPreview | undefined) {
  const summary = data?.summary;
  if (!summary || typeof summary !== "object" || Array.isArray(summary)) {
    return {
      sourceProjectCount: 0,
      matchedProjectCount: 0,
      readyToSyncCount: 0,
      skippedCount: 0,
    };
  }

  return {
    sourceProjectCount: readRecordNumber(summary, "sourceProjectCount") ?? 0,
    matchedProjectCount: readRecordNumber(summary, "matchedProjectCount") ?? 0,
    readyToSyncCount: readRecordNumber(summary, "readyToSyncCount") ?? 0,
    skippedCount: readRecordNumber(summary, "skippedCount") ?? 0,
  };
}

function readRecordNumber(record: unknown, key: string): number | undefined {
  if (!record || typeof record !== "object" || Array.isArray(record)) {
    return undefined;
  }

  const value = (record as Record<string, unknown>)[key];
  return typeof value === "number" ? value : undefined;
}

function readMissingSecrets(data: OneCExpenseSyncPreview | undefined): string[] {
  if (!Array.isArray(data?.missingSecrets)) {
    return [];
  }

  return data.missingSecrets.filter((secret): secret is string => typeof secret === "string");
}

type SyncPreviewItem = {
  oneCRef: string;
  sourceProjectName: string | null;
  matchedProjectName: string | null;
  amount: number;
  currency: string;
  date: string;
  action: "upsert" | "skip";
  reason?: string;
  budgetDeltaStatus: "on_plan" | "over_plan" | "under_plan" | "unknown";
};

function readSyncItems(data: OneCExpenseSyncPreview | undefined): SyncPreviewItem[] {
  if (!Array.isArray(data?.items)) {
    return [];
  }

  return data.items.flatMap((item) => {
    if (!item || typeof item !== "object" || !("oneCRef" in item)) {
      return [];
    }

    const oneCRef = item.oneCRef;
    if (typeof oneCRef !== "string") {
      return [];
    }

    return [
      {
        oneCRef,
        sourceProjectName:
          "sourceProjectName" in item && (typeof item.sourceProjectName === "string" || item.sourceProjectName === null)
            ? item.sourceProjectName
            : null,
        matchedProjectName:
          "matchedProjectName" in item && (typeof item.matchedProjectName === "string" || item.matchedProjectName === null)
            ? item.matchedProjectName
            : null,
        amount: "amount" in item && typeof item.amount === "number" ? item.amount : 0,
        currency: "currency" in item && typeof item.currency === "string" ? item.currency : "RUB",
        date: "date" in item && typeof item.date === "string" ? item.date : "",
        action:
          "action" in item && (item.action === "upsert" || item.action === "skip")
            ? item.action
            : "skip",
        reason: "reason" in item && typeof item.reason === "string" ? item.reason : undefined,
        budgetDeltaStatus:
          "budgetDeltaStatus" in item &&
          (item.budgetDeltaStatus === "on_plan" ||
            item.budgetDeltaStatus === "over_plan" ||
            item.budgetDeltaStatus === "under_plan" ||
            item.budgetDeltaStatus === "unknown")
            ? item.budgetDeltaStatus
            : "unknown",
      },
    ];
  });
}

export function OneCExpenseSyncCard() {
  const [isSyncing, setIsSyncing] = useState(false);
  const { data, mutate, isLoading } = useSWR<OneCExpenseSyncPreview>(
    "/api/connectors/one-c/expenses",
    (url: string) => api.get(url, oneCExpenseSyncPreviewSchema)
  );

  const handleSync = async () => {
    setIsSyncing(true);
    try {
      await api.post("/api/connectors/one-c/expenses", {}, oneCExpenseSyncPreviewSchema);
      await mutate();
    } catch (error) {
      console.error("1C expense sync failed:", error);
      alert("Не удалось выполнить 1C sync. Проверьте консоль.");
    } finally {
      setIsSyncing(false);
    }
  };

  const summary = readSyncSummary(data);
  const missingSecrets = readMissingSecrets(data);
  const items = readSyncItems(data);
  const isConfigured = data?.configured === true;

  return (
    <Card className="min-w-0">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <CardTitle>1C → Expense sync</CardTitle>
            <CardDescription>
              Preview показывает, какие 1C finance truth records могут быть upsert в `Expense` как
              latest actual budget snapshot.
            </CardDescription>
          </div>
          <Button onClick={handleSync} disabled={isLoading || isSyncing || !isConfigured}>
            {isSyncing ? "Sync..." : "Run sync"}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Summary label="Source projects" value={`${summary.sourceProjectCount}`} />
          <Summary label="Matched" value={`${summary.matchedProjectCount}`} />
          <Summary label="Ready" value={`${summary.readyToSyncCount}`} />
          <Summary label="Skipped" value={`${summary.skippedCount}`} />
        </div>

        {missingSecrets.length ? (
          <div className="rounded-[16px] border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            Missing secrets: {missingSecrets.join(", ")}
          </div>
        ) : null}

        <div className="grid gap-3">
          {items.slice(0, 6).map((item) => (
            <div
              key={item.oneCRef}
              className="rounded-[16px] border border-[var(--line)] bg-[var(--panel-soft)] p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-medium text-[var(--ink)]">
                    {item.sourceProjectName ?? item.oneCRef}
                  </div>
                  <div className="mt-1 text-xs text-[var(--ink-soft)]">
                    {item.matchedProjectName ? `→ ${item.matchedProjectName}` : item.reason ?? "No mapping"}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Badge variant={item.action === "upsert" ? "success" : "warning"}>
                    {item.action}
                  </Badge>
                  <Badge variant={item.budgetDeltaStatus === "over_plan" ? "danger" : "info"}>
                    {item.budgetDeltaStatus}
                  </Badge>
                </div>
              </div>
              <div className="mt-2 text-sm text-[var(--ink-soft)]">
                {formatAmount(item.amount, item.currency)} · {new Date(item.date).toLocaleDateString("ru-RU")}
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[16px] border border-[var(--line)] bg-[var(--panel-soft)] p-4">
      <div className="text-xs uppercase tracking-[0.18em] text-[var(--ink-soft)]">{label}</div>
      <div className="mt-2 text-lg font-semibold text-[var(--ink)]">{value}</div>
    </div>
  );
}
