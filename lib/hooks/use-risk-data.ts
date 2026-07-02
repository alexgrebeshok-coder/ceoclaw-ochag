"use client";

import { useCallback, useMemo } from "react";
import useSWR from "swr";
import { createApiFetcher } from "@/lib/client/api-error";
import { getDemoRiskData } from "@/lib/demo/workspace-data";
import { useDemoWorkspaceMode } from "@/lib/demo/use-demo-workspace";
import type { RiskData } from "@/lib/types/analytics";
import { getRiskLevel } from "@/lib/utils/risk-helpers";
import { risksApiResponseSchema } from "@/lib/validators/client-api-responses";
import type { z } from "zod";

type RisksAPIResponse = z.infer<typeof risksApiResponseSchema>;
type RiskAPIResponse = RisksAPIResponse["risks"][number];

const fetchRisks = createApiFetcher(risksApiResponseSchema);

function readRiskString(risk: RiskAPIResponse, key: string): string {
  const extra: Record<string, unknown> = { ...risk };
  const value = extra[key];
  return typeof value === "string" ? value : "";
}

function readRiskProjectName(risk: RiskAPIResponse): string {
  const extra: Record<string, unknown> = { ...risk };
  const project = extra.project;

  if (typeof project === "object" && project !== null && "name" in project) {
    const name = project.name;
    return typeof name === "string" ? name : "";
  }

  return "";
}

/**
 * Hook to fetch and transform risk data for analytics
 * Fetches from /api/risks and calculates severity/level metrics
 */
export function useRiskData(projectId?: string) {
  const isDemoWorkspace = useDemoWorkspaceMode();
  const { data, error, isLoading, mutate } = useSWR<RisksAPIResponse>(
    isDemoWorkspace ? null : projectId ? `/api/risks?projectId=${projectId}` : "/api/risks",
    fetchRisks,
    {
      revalidateOnFocus: false,
      dedupingInterval: 5000,
    }
  );

  const demoRiskData = useMemo(() => getDemoRiskData(projectId), [projectId]);
  const riskData = useMemo(() => {
    if (isDemoWorkspace) {
      return demoRiskData;
    }

    if (!data?.risks) return [];

    return data.risks.map((risk) => {
      // Map string probability/impact to numeric 1-5
      const probability = mapSeverityToNumber(readRiskString(risk, "probability"));
      const impact = mapSeverityToNumber(readRiskString(risk, "impact"));
      const severity = probability * impact;
      const level = getRiskLevel(severity);

      return {
        id: risk.id,
        projectId: risk.projectId,
        projectName: readRiskProjectName(risk),
        title: risk.title,
        probability,
        impact,
        severity,
        level,
        status: risk.status === "mitigated" ? "mitigating" : risk.status as 'open' | 'mitigating' | 'closed',
        category: getCategoryFromTitle(risk.title), // Infer category from title
        createdAt: readRiskString(risk, "createdAt"),
        updatedAt: readRiskString(risk, "updatedAt"),
      } as RiskData;
    });
  }, [data, demoRiskData, isDemoWorkspace]);
  const demoRefresh = useCallback(async () => ({ risks: [] }), []);

  return {
    data: riskData,
    isLoading: isDemoWorkspace ? false : isLoading,
    error: isDemoWorkspace ? undefined : error,
    refresh: isDemoWorkspace ? demoRefresh : mutate,
  };
}

/**
 * Map string severity to numeric 1-5
 */
function mapSeverityToNumber(severity: string): number {
  const map: Record<string, number> = {
    low: 1,
    medium: 3,
    high: 5,
  };
  return map[severity] ?? 3;
}

/**
 * Infer category from risk title
 * In production, this should come from the database
 */
function getCategoryFromTitle(title: string): string {
  const lowerTitle = title.toLowerCase();
  
  if (lowerTitle.includes('технич') || lowerTitle.includes('оборудован') || lowerTitle.includes('систем')) {
    return 'Технические';
  }
  if (lowerTitle.includes('финанс') || lowerTitle.includes('бюджет') || lowerTitle.includes('стоимост')) {
    return 'Финансовые';
  }
  if (lowerTitle.includes('кадр') || lowerTitle.includes('персонал') || lowerTitle.includes('команд')) {
    return 'Кадровые';
  }
  if (lowerTitle.includes('срок') || lowerTitle.includes('поставк') || lowerTitle.includes('договор')) {
    return 'Организационные';
  }
  if (lowerTitle.includes('прав') || lowerTitle.includes('документ') || lowerTitle.includes('лицензи')) {
    return 'Правовые';
  }
  
  return 'Прочие';
}
