"use client";

import { useMemo } from "react";
import type { z } from "zod";
import useSWR, { mutate, useSWRConfig, type KeyedMutator, type MutatorCallback } from "swr";

import { api, createApiFetcher, isAuthApiError } from "@/lib/client/api-error";
import {
  buildDashboardStateFromApi,
  normalizeProject,
  normalizeRisk,
  normalizeTask,
  normalizeTeamMember,
  type ApiProject,
  type ApiRisk,
  type ApiTask,
  type ApiTeamMember,
} from "@/lib/client/normalizers";
import {
  demoDashboardState,
  getDemoApiProjects,
  getDemoApiRisks,
  getDemoApiTasks,
  getDemoApiTeam,
} from "@/lib/demo/workspace-data";
import {
  projectsListResponseSchema,
  risksListResponseSchema,
  tasksListResponseSchema,
  teamListResponseSchema,
  apiProjectSchema,
  deletedProjectResponseSchema,
} from "@/lib/validators/client-api-responses";
import { useDemoWorkspaceMode } from "@/lib/demo/use-demo-workspace";

const fetchProjects = createApiFetcher(projectsListResponseSchema);
const fetchTasks = createApiFetcher(tasksListResponseSchema);
const fetchTeam = createApiFetcher(teamListResponseSchema);
const fetchRisks = createApiFetcher(risksListResponseSchema);
type MutateFn<T> = KeyedMutator<T>;
type ProjectsListResponse = z.infer<typeof projectsListResponseSchema>;
type TasksListResponse = z.infer<typeof tasksListResponseSchema>;
type TeamListResponse = z.infer<typeof teamListResponseSchema>;
type RisksListResponse = z.infer<typeof risksListResponseSchema>;

function createStaticMutator<T>(getData: () => T): KeyedMutator<T> {
  return async (update?, _options?) => {
    if (typeof update === "function") {
      return (update as MutatorCallback<T>)(getData());
    }
    if (update !== undefined) {
      return update;
    }
    return getData();
  };
}

function buildQuery(filters?: Record<string, string | undefined>): string {
  const params = new URLSearchParams();

  Object.entries(filters ?? {}).forEach(([key, value]) => {
    if (value) {
      params.set(key, value);
    }
  });

  const query = params.toString();
  return query ? `?${query}` : "";
}

export function useProjects(filters?: { status?: string; direction?: string }): {
  projects: ReturnType<typeof normalizeProject>[];
  isLoading: boolean;
  error: unknown;
  mutate: KeyedMutator<ProjectsListResponse>;
} {
  const isDemoWorkspace = useDemoWorkspaceMode();
  const key = `/api/projects${buildQuery(filters)}`;
  const { data, error, isLoading, mutate: boundMutate } = useSWR<ProjectsListResponse>(
    isDemoWorkspace ? null : key,
    fetchProjects,
    {
      revalidateOnFocus: false,
      dedupingInterval: 5000,
    }
  );
  const demoProjects = useMemo(() => {
    const projects = getDemoApiProjects();
    return projects.filter((project) => {
      const statusMatch = filters?.status ? project.status === filters.status : true;
      const directionMatch = filters?.direction ? project.direction === filters.direction : true;
      return statusMatch && directionMatch;
    });
  }, [filters?.direction, filters?.status]);
  const projects = useMemo(
    () =>
      isDemoWorkspace
        ? demoProjects.map(normalizeProject)
        : (data?.projects ?? []).map((project) => normalizeProject(project as unknown as ApiProject)),
    [data, demoProjects, isDemoWorkspace]
  );
  const demoMutate = useMemo(
    () =>
      createStaticMutator<ProjectsListResponse>(() => ({
        projects: demoProjects as ProjectsListResponse["projects"],
      })),
    [demoProjects]
  );

  return {
    projects,
    isLoading: isDemoWorkspace ? false : isLoading,
    error: isDemoWorkspace ? undefined : error,
    mutate: isDemoWorkspace ? demoMutate : boundMutate,
  };
}

export function useTasks(filters?: {
  status?: string;
  priority?: string;
  projectId?: string;
  assigneeId?: string;
}): {
  tasks: ReturnType<typeof normalizeTask>[];
  isLoading: boolean;
  error: unknown;
  mutate: MutateFn<TasksListResponse>;
} {
  const isDemoWorkspace = useDemoWorkspaceMode();
  const key = `/api/tasks${buildQuery(filters)}`;
  const { data, error, isLoading, mutate: boundMutate } = useSWR<TasksListResponse>(
    isDemoWorkspace ? null : key,
    fetchTasks,
    {
      revalidateOnFocus: false,
      dedupingInterval: 5000,
    }
  );
  const demoTasks = useMemo(() => {
    return getDemoApiTasks().filter((task) => {
      const statusMatch = filters?.status ? task.status === filters.status : true;
      const priorityMatch = filters?.priority ? task.priority === filters.priority : true;
      const projectMatch = filters?.projectId ? task.projectId === filters.projectId : true;
      const assigneeMatch = filters?.assigneeId ? task.assigneeId === filters.assigneeId : true;
      return statusMatch && priorityMatch && projectMatch && assigneeMatch;
    });
  }, [filters?.assigneeId, filters?.priority, filters?.projectId, filters?.status]);
  const tasks = useMemo(
    () => (isDemoWorkspace ? demoTasks.map(normalizeTask) : data?.tasks?.map(normalizeTask) ?? []),
    [data, demoTasks, isDemoWorkspace]
  );
  const demoMutate = useMemo(
    () =>
      createStaticMutator<TasksListResponse>(() => ({
        tasks: demoTasks as TasksListResponse["tasks"],
      })),
    [demoTasks]
  );

  return {
    tasks,
    isLoading: isDemoWorkspace ? false : isLoading,
    error: isDemoWorkspace ? undefined : error,
    mutate: isDemoWorkspace ? demoMutate : boundMutate,
  };
}

export function useTeam(): {
  team: ReturnType<typeof normalizeTeamMember>[];
  isLoading: boolean;
  error: unknown;
  mutate: MutateFn<TeamListResponse>;
} {
  const isDemoWorkspace = useDemoWorkspaceMode();
  const key = "/api/team";
  const { data, error, isLoading, mutate: boundMutate } = useSWR<TeamListResponse>(
    isDemoWorkspace ? null : key,
    fetchTeam,
    {
      revalidateOnFocus: false,
      dedupingInterval: 10000,
    }
  );
  const demoTeam = useMemo(() => getDemoApiTeam(), []);
  const team = useMemo(
    () => (isDemoWorkspace ? demoTeam.map(normalizeTeamMember) : data?.team?.map(normalizeTeamMember) ?? []),
    [data, demoTeam, isDemoWorkspace]
  );
  const demoMutate = useMemo(
    () =>
      createStaticMutator<TeamListResponse>(() => ({
        team: demoTeam as TeamListResponse["team"],
      })),
    [demoTeam]
  );

  return {
    team,
    isLoading: isDemoWorkspace ? false : isLoading,
    error: isDemoWorkspace ? undefined : error,
    mutate: isDemoWorkspace ? demoMutate : boundMutate,
  };
}

export function useRisks(filters?: { projectId?: string; status?: string }): {
  risks: ReturnType<typeof normalizeRisk>[];
  isLoading: boolean;
  error: unknown;
  mutate: MutateFn<RisksListResponse>;
} {
  const isDemoWorkspace = useDemoWorkspaceMode();
  const key = `/api/risks${buildQuery(filters)}`;
  const { data: response, error, isLoading, mutate: boundMutate } = useSWR<RisksListResponse>(
    isDemoWorkspace ? null : key,
    fetchRisks,
    {
      revalidateOnFocus: false,
      dedupingInterval: 5000,
    }
  );
  const demoRisks = useMemo(() => {
    return getDemoApiRisks().filter((risk) => {
      const projectMatch = filters?.projectId ? risk.projectId === filters.projectId : true;
      const statusMatch = filters?.status ? risk.status === filters.status : true;
      return projectMatch && statusMatch;
    });
  }, [filters?.projectId, filters?.status]);
  const risks = useMemo(
    () => (isDemoWorkspace ? demoRisks.map(normalizeRisk) : response?.risks?.map(normalizeRisk) ?? []),
    [demoRisks, isDemoWorkspace, response]
  );
  const demoMutate = useMemo(
    () =>
      createStaticMutator<RisksListResponse>(() => ({
        risks: demoRisks as RisksListResponse["risks"],
      })),
    [demoRisks]
  );

  return {
    risks,
    isLoading: isDemoWorkspace ? false : isLoading,
    error: isDemoWorkspace ? undefined : error,
    mutate: isDemoWorkspace ? demoMutate : boundMutate,
  };
}

export function useDashboardSnapshot(): {
  projects: ReturnType<typeof normalizeProject>[];
  tasks: ReturnType<typeof normalizeTask>[];
  team: ReturnType<typeof normalizeTeamMember>[];
  risks: ReturnType<typeof normalizeRisk>[];
  documents: NonNullable<ReturnType<typeof buildDashboardStateFromApi>["documents"]>;
  milestones: NonNullable<ReturnType<typeof buildDashboardStateFromApi>["milestones"]>;
  dashboard: ReturnType<typeof buildDashboardStateFromApi> | undefined;
  isLoading: boolean;
  error: unknown;
  mutate: MutateFn<ReturnType<typeof buildDashboardStateFromApi>>;
  retry: MutateFn<ReturnType<typeof buildDashboardStateFromApi>>;
} {
  const isDemoWorkspace = useDemoWorkspaceMode();
  const key = "dashboard-snapshot";
  const { data, error, isLoading, mutate: boundMutate } = useSWR(
    isDemoWorkspace ? null : key,
    async () => {
      try {
        const [projectsResponse, tasksResponse, teamResponse, risksResponse] = await Promise.all([
          fetchProjects("/api/projects"),
          fetchTasks("/api/tasks"),
          fetchTeam("/api/team"),
          fetchRisks("/api/risks"),
        ]);

        const projects = projectsResponse.projects ?? [];
        const tasks = tasksResponse.tasks ?? [];
        const team = teamResponse.team ?? [];
        const risks = risksResponse.risks ?? [];
        return buildDashboardStateFromApi({
          projects: projects as unknown as ApiProject[],
          tasks: tasks as unknown as ApiTask[],
          team: team as unknown as ApiTeamMember[],
          risks: risks as unknown as ApiRisk[],
        });
      } catch (snapshotError) {
        if (isAuthApiError(snapshotError)) {
          return buildDashboardStateFromApi({
            projects: [],
            tasks: [],
            team: [],
            risks: [],
          });
        }

        throw snapshotError;
      }
    },
    {
      revalidateOnFocus: false,
      dedupingInterval: 5000,
    }
  );
  const demoMutate = useMemo(() => createStaticMutator(() => demoDashboardState), []);

  return {
    projects: isDemoWorkspace ? demoDashboardState.projects : data?.projects ?? [],
    tasks: isDemoWorkspace ? demoDashboardState.tasks : data?.tasks ?? [],
    team: isDemoWorkspace ? demoDashboardState.team : data?.team ?? [],
    risks: isDemoWorkspace ? demoDashboardState.risks : data?.risks ?? [],
    documents: isDemoWorkspace ? demoDashboardState.documents : data?.documents ?? [],
    milestones: isDemoWorkspace ? demoDashboardState.milestones : data?.milestones ?? [],
    dashboard: isDemoWorkspace ? demoDashboardState : data,
    isLoading: isDemoWorkspace ? false : isLoading,
    error: isDemoWorkspace ? undefined : error,
    mutate: isDemoWorkspace ? demoMutate : boundMutate,
    retry: isDemoWorkspace ? demoMutate : boundMutate,
  };
}

export function useMutation<T, P = void>(
  key: string,
  mutationFn: (params: P) => Promise<T>
): (params: P) => Promise<T> {
  const { mutate: globalMutate } = useSWRConfig();

  return async (params: P) => {
    const result = await mutationFn(params);
    await globalMutate((candidateKey) => candidateKey === key || candidateKey === "dashboard-snapshot");
    return result;
  };
}

export function useProjectMutations(): {
  createProject: (data: Record<string, unknown>) => Promise<unknown>;
  updateProject: (data: { id: string; payload: Record<string, unknown> }) => Promise<unknown>;
  deleteProject: (id: string) => Promise<unknown>;
} {
  const createProject = useMutation("/api/projects", (data: Record<string, unknown>) =>
    api.post("/api/projects", data, apiProjectSchema)
  );

  const updateProject = useMutation(
    "/api/projects",
    (data: { id: string; payload: Record<string, unknown> }) =>
      api.put(`/api/projects/${data.id}`, data.payload, apiProjectSchema)
  );

  const deleteProject = useMutation("/api/projects", (id: string) =>
    api.delete(`/api/projects/${id}`, deletedProjectResponseSchema)
  );

  return { createProject, updateProject, deleteProject };
}

export function revalidateAll(): void {
  void mutate((key) => typeof key === "string" && key.startsWith("/api/"));
  void mutate("dashboard-snapshot");
}
