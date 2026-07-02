"use client";

import { useCallback, useMemo } from "react";
import useSWR from "swr";
import { createApiFetcher } from "@/lib/client/api-error";
import { getDemoBudgetData, getDemoProjectsFinanceResponse } from "@/lib/demo/workspace-data";
import { useDemoWorkspaceMode } from "@/lib/demo/use-demo-workspace";
import type { BudgetData, ProjectBudget } from "@/lib/types/analytics";
import { projectsFinanceResponseSchema } from "@/lib/validators/client-api-responses";
import type { z } from "zod";

type ProjectsFinanceResponse = z.infer<typeof projectsFinanceResponseSchema>;

const fetchBudgetProjects = createApiFetcher(projectsFinanceResponseSchema);

function readFinanceProjects(data: ProjectsFinanceResponse | undefined): ProjectBudget[] {
  if (!data?.projects) {
    return [];
  }

  return data.projects.flatMap((project) => {
    if (typeof project.id !== "string" || typeof project.name !== "string") {
      return [];
    }

    const budgetPlan = typeof project.budgetPlan === "number" ? project.budgetPlan : 0;
    const budgetFact = typeof project.budgetFact === "number" ? project.budgetFact : 0;

    return [{ id: project.id, name: project.name, budgetPlan, budgetFact }];
  });
}

/**
 * Hook to fetch and transform project budget data for analytics
 * Fetches from /api/projects and calculates variance metrics
 */
export function useBudgetData() {
  const isDemoWorkspace = useDemoWorkspaceMode();
  const { data, error, isLoading, mutate } = useSWR<ProjectsFinanceResponse>(
    isDemoWorkspace ? null : "/api/projects?limit=50",
    fetchBudgetProjects,
    {
      revalidateOnFocus: false,
      dedupingInterval: 5000,
    }
  );

  const demoBudgetData = useMemo(() => getDemoBudgetData(), []);
  const budgetData = useMemo(() => {
    if (isDemoWorkspace) {
      return demoBudgetData;
    }

    if (!data) return [];

    return readFinanceProjects(data)
      .filter((project) => project.budgetPlan > 0) // Only include projects with budget
      .map((project) => {
        const planned = project.budgetPlan;
        const actual = project.budgetFact;
        const variance = planned - actual;
        const variancePercent = planned > 0 ? (variance / planned) * 100 : 0;

        return {
          project: project.name,
          planned,
          actual,
          variance,
          variancePercent: Math.round(variancePercent * 10) / 10, // Round to 1 decimal
        } as BudgetData;
      })
      .sort((a, b) => b.planned - a.planned); // Sort by budget size descending
  }, [data, demoBudgetData, isDemoWorkspace]);
  const demoRefresh = useCallback(async () => getDemoProjectsFinanceResponse(), []);

  return {
    data: budgetData,
    isLoading: isDemoWorkspace ? false : isLoading,
    error: isDemoWorkspace ? undefined : error,
    refresh: isDemoWorkspace ? demoRefresh : mutate,
  };
}
