"use client";

import { useCallback } from "react";
import useSWR from "swr";

import { createApiFetcher } from "@/lib/client/api-error";
import { getDemoTeamPerformance } from "@/lib/demo/workspace-data";
import { useDemoWorkspaceMode } from "@/lib/demo/use-demo-workspace";
import { teamPerformanceResponseSchema } from "@/lib/validators/client-api-responses";
import type { z } from "zod";

type TeamPerformanceResponse = z.infer<typeof teamPerformanceResponseSchema>;

const fetchTeamPerformance = createApiFetcher(teamPerformanceResponseSchema);

export function useAnalyticsTeamPerformance(projectId?: string) {
  const isDemoWorkspace = useDemoWorkspaceMode();
  const key = projectId ? `/api/analytics/team-performance?projectId=${projectId}` : "/api/analytics/team-performance";
  const { data, error, isLoading, mutate } = useSWR<TeamPerformanceResponse>(
    isDemoWorkspace ? null : key,
    fetchTeamPerformance,
    {
      revalidateOnFocus: false,
      dedupingInterval: 5000,
    }
  );
  const demoData = getDemoTeamPerformance();
  const demoRefresh = useCallback(async () => demoData, [demoData]);

  return {
    data: isDemoWorkspace ? demoData : data,
    error: isDemoWorkspace ? undefined : error,
    isLoading: isDemoWorkspace ? false : isLoading,
    refresh: isDemoWorkspace ? demoRefresh : mutate,
  };
}
