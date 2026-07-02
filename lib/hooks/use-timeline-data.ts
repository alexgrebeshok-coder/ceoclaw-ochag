"use client";

import { useCallback, useMemo } from "react";
import useSWR from "swr";
import { createApiFetcher } from "@/lib/client/api-error";
import { getDemoApiProjects } from "@/lib/demo/workspace-data";
import { useDemoWorkspaceMode } from "@/lib/demo/use-demo-workspace";
import type { ProjectTimeline } from "@/lib/types/timeline";
import { projectsApiResponseSchema } from "@/lib/validators/client-api-responses";
import type { z } from "zod";

type ProjectsAPIResponse = z.infer<typeof projectsApiResponseSchema>;

const fetchProjects = createApiFetcher(projectsApiResponseSchema);

/**
 * Map API status to timeline status
 */
function mapStatus(status: string): ProjectTimeline['status'] {
  switch (status) {
    case 'active':
      return 'active';
    case 'planning':
      return 'planning';
    case 'completed':
      return 'completed';
    case 'at_risk':
      return 'delayed';
    case 'on_hold':
      return 'planning';
    default:
      return 'planning';
  }
}

/**
 * Hook to fetch and transform project timeline data
 * Fetches from /api/projects and transforms for Gantt chart
 */
export function useTimelineData() {
  const isDemoWorkspace = useDemoWorkspaceMode();
  const { data, error, isLoading, mutate } = useSWR<ProjectsAPIResponse>(
    isDemoWorkspace ? null : "/api/projects?limit=50",
    fetchProjects,
    {
      revalidateOnFocus: false,
      dedupingInterval: 5000,
    }
  );

  const demoProjects = useMemo(() => getDemoApiProjects(), []);
  const timelineData = useMemo(() => {
    const projectsSource = isDemoWorkspace ? demoProjects : data?.projects;
    if (!projectsSource) return [];

    return projectsSource
      .filter((project) => project.start && project.end) // Only include projects with dates
      .map((project) => ({
        id: project.id,
        name: project.name,
        startDate: new Date(project.start!),
        endDate: new Date(project.end!),
        progress: project.progress || 0,
        status: mapStatus(project.status),
      } as ProjectTimeline))
      .sort((a, b) => a.startDate.getTime() - b.startDate.getTime()); // Sort by start date
  }, [data, demoProjects, isDemoWorkspace]);
  const demoRefresh = useCallback(async () => ({ projects: demoProjects }), [demoProjects]);

  return {
    data: timelineData,
    isLoading: isDemoWorkspace ? false : isLoading,
    error: isDemoWorkspace ? undefined : error,
    refresh: isDemoWorkspace ? demoRefresh : mutate,
  };
}
