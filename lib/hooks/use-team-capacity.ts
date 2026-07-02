"use client";

import { useCallback, useMemo } from "react";
import useSWR from "swr";

import { createApiFetcher } from "@/lib/client/api-error";
import type { ApiTeamMember } from "@/lib/client/normalizers";
import { getDemoApiTeam } from "@/lib/demo/workspace-data";
import { useDemoWorkspaceMode } from "@/lib/demo/use-demo-workspace";
import { teamListResponseSchema } from "@/lib/validators/client-api-responses";
import type { z } from "zod";

type TeamListResponse = z.infer<typeof teamListResponseSchema>;

const fetchTeam = createApiFetcher(teamListResponseSchema);

function coerceTeamMember(member: TeamListResponse["team"][number]): ApiTeamMember {
  const extra: Record<string, unknown> = { ...member };

  return {
    id: member.id,
    name: member.name,
    role: member.role,
    capacity: member.capacity,
    capacityUsed: typeof extra.capacityUsed === "number" ? extra.capacityUsed : undefined,
    projects: Array.isArray(extra.projects) ? extra.projects : undefined,
  };
}

export interface TeamCapacityRow {
  memberName: string;
  allocated: number;
  capacity: number;
  projectsCount: number;
  status: "🟢" | "🟡" | "🟠" | "🔴";
}

export interface TeamCapacityTotals {
  allocated: number;
  capacity: number;
  available: number;
  overloaded: number;
}

export function useTeamCapacity() {
  const isDemoWorkspace = useDemoWorkspaceMode();
  const { data, error, isLoading, mutate } = useSWR<TeamListResponse>(
    isDemoWorkspace ? null : "/api/team",
    fetchTeam,
    {
      revalidateOnFocus: false,
      dedupingInterval: 5000,
    }
  );

  const demoTeam = useMemo(() => getDemoApiTeam(), []);
  const team = useMemo(
    () => (isDemoWorkspace ? demoTeam : data?.team.map(coerceTeamMember) ?? []),
    [data?.team, demoTeam, isDemoWorkspace]
  );

  const totals = useMemo<TeamCapacityTotals>(() => {
    const totalCapacity = team.reduce((sum, member) => sum + (member.capacity ?? 0), 0);
    const totalAllocated = team.reduce((sum, member) => sum + (member.capacityUsed ?? 0), 0);
    const overloaded = Math.max(0, totalAllocated - totalCapacity);
    const available = Math.max(totalCapacity - totalAllocated, 0);
    const allocated = Math.min(totalAllocated, totalCapacity);

    return {
      allocated,
      capacity: totalCapacity,
      available,
      overloaded,
    };
  }, [team]);

  const rows = useMemo<TeamCapacityRow[]>(() => {
    return team.map((member) => {
      const capacity = member.capacity ?? 0;
      const allocatedValue = member.capacityUsed ?? 0;
      const utilization = capacity > 0 ? Math.round((allocatedValue / capacity) * 100) : 0;
      let status: TeamCapacityRow["status"] = "🟢";

      if (allocatedValue > capacity || utilization >= 100) {
        status = "🔴";
      } else if (utilization >= 85) {
        status = "🟠";
      } else if (utilization >= 65) {
        status = "🟡";
      }

      const projectsCount = Array.isArray(member.projects) ? member.projects.length : 0;

      return {
        memberName: member.name,
        allocated: Math.round(allocatedValue),
        capacity: Math.round(capacity),
        projectsCount,
        status,
      };
    });
  }, [team]);
  const demoRefresh = useCallback(async () => ({ team: demoTeam }), [demoTeam]);

  return {
    team,
    rows,
    totals,
    error: isDemoWorkspace ? undefined : error,
    isLoading: isDemoWorkspace ? false : isLoading,
    refresh: isDemoWorkspace ? demoRefresh : mutate,
  };
}
