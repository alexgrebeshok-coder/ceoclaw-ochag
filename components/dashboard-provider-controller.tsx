"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { toast } from "sonner";

import { useLocale } from "@/contexts/locale-context";
import { api } from "@/lib/client/api-error";
import { buildDashboardStateFromApi } from "@/lib/client/normalizers";
import type {
  ApiProject,
  ApiRisk,
  ApiTask,
  ApiTeamMember,
} from "@/lib/client/normalizers";
import {
  apiProjectSchema,
  apiRiskSchema,
  apiTaskSchema,
  projectsListResponseSchema,
  risksListResponseSchema,
  tasksListResponseSchema,
  teamListResponseSchema,
} from "@/lib/validators/client-api-responses";
import type { z } from "zod";
import { demoDashboardState } from "@/lib/demo/workspace-data";
import { isDemoWorkspacePath } from "@/lib/demo/workspace-paths";
import { isPublicAppPath } from "@/lib/public-paths";
import type { DashboardState } from "@/lib/types";
import { createDashboardActions } from "@/components/dashboard-provider-actions";
import {
  buildNotifications,
  emptyDashboardState,
  isExpectedDashboardLoadError,
  readCachedState,
  writeCachedState,
  writeCachedStateDebounced,
} from "@/components/dashboard-provider-helpers";
import type { DashboardContextValue } from "@/components/dashboard-provider.types";

const IS_PRODUCTION = process.env.NODE_ENV === "production";

type ParsedApiProject = z.infer<typeof apiProjectSchema>;

function coerceApiProject(project: ParsedApiProject): ApiProject {
  return {
    id: project.id,
    name: project.name,
    status: project.status,
    progress: project.progress,
    direction: typeof project.direction === "string" ? project.direction : "",
    priority: typeof project.priority === "string" ? project.priority : "medium",
    health:
      typeof project.health === "string" || typeof project.health === "number"
        ? project.health
        : 0,
    createdAt: typeof project.createdAt === "string" ? project.createdAt : "",
    updatedAt: typeof project.updatedAt === "string" ? project.updatedAt : "",
    description:
      typeof project.description === "string" || project.description === null
        ? project.description
        : undefined,
    budgetPlan:
      typeof project.budgetPlan === "number" || project.budgetPlan === null
        ? project.budgetPlan
        : undefined,
    budgetFact:
      typeof project.budgetFact === "number" || project.budgetFact === null
        ? project.budgetFact
        : undefined,
    start: typeof project.start === "string" ? project.start : undefined,
    end: typeof project.end === "string" ? project.end : undefined,
    location:
      typeof project.location === "string" || project.location === null
        ? project.location
        : undefined,
    tasks: Array.isArray(project.tasks)
      ? project.tasks
          .filter((task): task is z.infer<typeof apiTaskSchema> => apiTaskSchema.safeParse(task).success)
          .map(coerceApiTask)
      : undefined,
    team: Array.isArray(project.team)
      ? project.team.filter(
          (member): member is ApiTeamMember =>
            typeof member === "object" &&
            member !== null &&
            "id" in member &&
            typeof member.id === "string"
        )
      : undefined,
    risks: Array.isArray(project.risks)
      ? project.risks
          .filter((risk): risk is z.infer<typeof apiRiskSchema> => apiRiskSchema.safeParse(risk).success)
          .map(coerceApiRisk)
      : typeof project.risks === "number"
        ? project.risks
        : undefined,
    milestones: Array.isArray(project.milestones) ? project.milestones : undefined,
    documents: Array.isArray(project.documents) ? project.documents : undefined,
    budget:
      project.budget && typeof project.budget === "object" && !Array.isArray(project.budget)
        ? {
            planned: readNestedNullableNumber(project.budget, "planned"),
            actual: readNestedNullableNumber(project.budget, "actual"),
            currency: readNestedNullableString(project.budget, "currency"),
          }
        : undefined,
    dates:
      project.dates && typeof project.dates === "object" && !Array.isArray(project.dates)
        ? {
            start: readNestedNullableString(project.dates, "start"),
            end: readNestedNullableString(project.dates, "end"),
          }
        : undefined,
    nextMilestone:
      project.nextMilestone &&
      typeof project.nextMilestone === "object" &&
      !Array.isArray(project.nextMilestone)
        ? {
            name: readNestedNullableString(project.nextMilestone, "name"),
            date: readNestedNullableString(project.nextMilestone, "date"),
          }
        : undefined,
    history: Array.isArray(project.history) ? project.history : undefined,
  };
}

function readNestedNullableString(record: unknown, key: string): string | null | undefined {
  if (!record || typeof record !== "object" || Array.isArray(record)) {
    return undefined;
  }

  const value = (record as Record<string, unknown>)[key];
  return typeof value === "string" || value === null ? value : undefined;
}

function readNestedNullableNumber(record: unknown, key: string): number | null | undefined {
  if (!record || typeof record !== "object" || Array.isArray(record)) {
    return undefined;
  }

  const value = (record as Record<string, unknown>)[key];
  return typeof value === "number" || value === null ? value : undefined;
}

function coerceApiTask(task: z.infer<typeof apiTaskSchema>): ApiTask {
  return {
    id: task.id,
    title: task.title,
    status: task.status,
    priority: task.priority,
    order: task.order,
    dueDate: task.dueDate,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
    projectId: task.projectId,
    description: typeof task.description === "string" ? task.description : undefined,
    assigneeId:
      typeof task.assigneeId === "string" || task.assigneeId === null
        ? task.assigneeId
        : undefined,
  };
}

function coerceApiTeamMember(
  member: z.infer<typeof teamListResponseSchema>["team"][number]
): ApiTeamMember {
  return {
    id: member.id,
    name: member.name,
    role: member.role,
    capacity: member.capacity,
    initials: typeof member.initials === "string" ? member.initials : undefined,
    email: typeof member.email === "string" ? member.email : undefined,
    projects: Array.isArray(member.projects) ? member.projects : undefined,
  };
}

function coerceApiRisk(risk: z.infer<typeof apiRiskSchema>): ApiRisk {
  return {
    id: risk.id,
    title: risk.title,
    probability: risk.probability,
    impact: risk.impact,
    severity: risk.severity,
    status: risk.status,
    projectId: risk.projectId,
    description: typeof risk.description === "string" ? risk.description : undefined,
    ownerId:
      typeof risk.ownerId === "string" || risk.ownerId === null ? risk.ownerId : undefined,
  };
}

const DashboardContext = createContext<DashboardContextValue | null>(null);
export { DashboardContext };

export function DashboardProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "/";
  const isPublicPage = isPublicAppPath(pathname);
  const isDemoWorkspace = isDemoWorkspacePath(pathname);
  const { enumLabel, t } = useLocale();
  const [state, setState] = useState<DashboardState>(
    isDemoWorkspace ? demoDashboardState : emptyDashboardState
  );
  const [isLoading, setIsLoading] = useState(!isPublicPage && !isDemoWorkspace);
  const [error, setError] = useState<string | null>(null);
  // P3-2: Track degraded mode (using cached/mock data)
  const [isDegradedMode, setIsDegradedMode] = useState(false);

  const loadDashboardData = useCallback(async (options?: { silent?: boolean }) => {
    if (isDemoWorkspace) {
      setState(demoDashboardState);
      setError(null);
      setIsDegradedMode(false);
      setIsLoading(false);
      return demoDashboardState;
    }

    try {
      if (!options?.silent) {
        setIsLoading(true);
      }
      setError(null);

      const [projectsRes, tasksRes, teamRes, risksRes] = await Promise.all([
        api.get(
          "/api/projects?includeTeam=true&includeRisks=true&includeMilestones=true&includeDocuments=true",
          projectsListResponseSchema
        ),
        api.get("/api/tasks", tasksListResponseSchema),
        api.get("/api/team", teamListResponseSchema),
        api.get("/api/risks", risksListResponseSchema),
      ]);

      const nextState = buildDashboardStateFromApi({
        projects: projectsRes.projects.map(coerceApiProject),
        tasks: tasksRes.tasks.map(coerceApiTask),
        team: teamRes.team.map(coerceApiTeamMember),
        risks: risksRes.risks.map(coerceApiRisk),
      });

      setState(nextState);
      writeCachedState(nextState);
      return nextState;
    } catch (loadError) {
      if (!isExpectedDashboardLoadError(loadError)) {
        console.error("Failed to load dashboard data", loadError);
      }
      setError(loadError instanceof Error ? loadError.message : t("error.loadDescription"));

      setIsDegradedMode(true);

      if (!IS_PRODUCTION) {
        const cachedState = readCachedState();
        if (cachedState && cachedState.projects.length > 0) {
          setState(cachedState);
          return cachedState;
        }
      }

      setState(emptyDashboardState);
      return emptyDashboardState;
    } finally {
      setIsLoading(false);
    }
  }, [isDemoWorkspace, t]);

  useEffect(() => {
    if (isDemoWorkspace) {
      setState(demoDashboardState);
      setError(null);
      setIsDegradedMode(false);
      setIsLoading(false);
      return;
    }

    if (isPublicPage) {
      setState(emptyDashboardState);
      setError(null);
      setIsDegradedMode(false);
      setIsLoading(false);
      return;
    }

    void loadDashboardData();
  }, [isDemoWorkspace, isPublicPage, loadDashboardData]);

  useEffect(() => {
    if (isPublicPage || isDemoWorkspace || isLoading) return;
    // P3-2: Use debounced write to avoid excessive localStorage writes
    writeCachedStateDebounced(state);
  }, [isDemoWorkspace, isPublicPage, isLoading, state]);

  const notifications = useMemo(() => buildNotifications(state, t), [state, t]);

  const retry = useCallback(() => {
    if (isDemoWorkspace) {
      setState(demoDashboardState);
      setError(null);
      setIsDegradedMode(false);
      setIsLoading(false);
      return;
    }

    setIsDegradedMode(false);
    void loadDashboardData();
  }, [isDemoWorkspace, loadDashboardData]);

  const notifyDemoReadonly = useCallback(() => {
    toast.info("Публичное demo работает в режиме read-only", {
      description: "Сначала смотрим сценарии и метрики, а боевые изменения остаются за логином.",
    });
  }, []);

  const actions = useMemo(
    () =>
      createDashboardActions({
        enumLabel,
        isDemoWorkspace,
        loadDashboardData,
        notifyDemoReadonly,
        setState,
        state,
        t,
      }),
    [enumLabel, isDemoWorkspace, loadDashboardData, notifyDemoReadonly, state, t]
  );

  const value = useMemo<DashboardContextValue>(
    () => ({
      ...state,
      isHydrating: isLoading,
      isLoading,
      error,
      isDegradedMode,
      notifications,
      retry,
      ...actions,
    }),
    [actions, error, isDegradedMode, isLoading, notifications, retry, state]
  );

  return (
    <DashboardContext.Provider value={value}>{children}</DashboardContext.Provider>
  );
}

export function useDashboard() {
  const context = useContext(DashboardContext);
  if (!context) {
    throw new Error("useDashboard must be used within DashboardProvider");
  }

  return context;
}
