"use client";

import { useCallback } from "react";
import useSWR from "swr";

import { createApiFetcher } from "@/lib/client/api-error";
import { getDemoAnalyticsRecommendations } from "@/lib/demo/workspace-data";
import { useDemoWorkspaceMode } from "@/lib/demo/use-demo-workspace";
import { analyticsRecommendationsResponseSchema } from "@/lib/validators/client-api-responses";
import type { z } from "zod";

type AnalyticsRecommendationsResponse = z.infer<typeof analyticsRecommendationsResponseSchema>;

const fetchRecommendations = createApiFetcher(analyticsRecommendationsResponseSchema);

export function useAnalyticsRecommendations() {
  const isDemoWorkspace = useDemoWorkspaceMode();
  const { data, error, isLoading, mutate } = useSWR<AnalyticsRecommendationsResponse>(
    isDemoWorkspace ? null : "/api/analytics/recommendations",
    fetchRecommendations,
    {
      revalidateOnFocus: false,
      dedupingInterval: 5000,
    }
  );
  const demoData = getDemoAnalyticsRecommendations();
  const demoRefresh = useCallback(async () => demoData, [demoData]);

  return {
    recommendations: isDemoWorkspace ? demoData.recommendations : data?.recommendations ?? [],
    summary: isDemoWorkspace ? demoData.summary : data?.summary,
    error: isDemoWorkspace ? undefined : error,
    isLoading: isDemoWorkspace ? false : isLoading,
    refresh: isDemoWorkspace ? demoRefresh : mutate,
  };
}
