import type { Prisma } from "@prisma/client";
import type { AccessProfile } from "@/lib/auth/access-profile";
import { prisma } from "@/lib/db";
import { accessibleWorkspaceIds } from "@/lib/server/tenant-scoped";

function workspaceInFilter(workspaceIds: string[]) {
  return { in: workspaceIds };
}

function materialTenantWhere(id: string, workspaceIds: string[]) {
  return {
    id,
    movements: {
      some: { project: { workspaceId: workspaceInFilter(workspaceIds) } },
    },
  };
}

/** Material lookup with select (for write paths needing id/stock only). */
export async function findMaterialTenantScopedSelect(
  profile: AccessProfile,
  id: string,
  select: { id: true; currentStock: true }
) {
  const workspaceIds = await accessibleWorkspaceIds(profile);
  if (workspaceIds.length === 0) return null;

  return prisma.material.findFirst({
    where: materialTenantWhere(id, workspaceIds),
    select,
  });
}

/** Material — глобальный каталог; tenant через movements→project.workspaceId. */
export async function findMaterialTenantScoped<T extends object>(
  profile: AccessProfile,
  id: string,
  include: T
) {
  const workspaceIds = await accessibleWorkspaceIds(profile);
  if (workspaceIds.length === 0) return null;

  return prisma.material.findFirst({
    where: materialTenantWhere(id, workspaceIds),
    include: include as never,
  });
}

/** Supplier — глобальный каталог; tenant через contracts/expenses→project.workspaceId. */
export async function findSupplierTenantScoped<T extends object>(
  profile: AccessProfile,
  id: string,
  include: T
) {
  const workspaceIds = await accessibleWorkspaceIds(profile);
  if (workspaceIds.length === 0) return null;

  const ws = workspaceInFilter(workspaceIds);
  return prisma.supplier.findFirst({
    where: {
      id,
      OR: [
        { contracts: { some: { project: { workspaceId: ws } } } },
        { expenses: { some: { project: { workspaceId: ws } } } },
      ],
    },
    include: include as never,
  });
}

/** TeamMember — глобальный; tenant через projects или workspaceMembership. */
export async function findTeamMemberTenantScoped<T extends Prisma.TeamMemberInclude>(
  profile: AccessProfile,
  id: string,
  include: T
): Promise<Prisma.TeamMemberGetPayload<{ include: T }> | null> {
  const workspaceIds = await accessibleWorkspaceIds(profile);
  if (workspaceIds.length === 0) return null;

  const ws = workspaceInFilter(workspaceIds);
  return prisma.teamMember.findFirst({
    where: {
      id,
      OR: [
        { projects: { some: { workspaceId: ws } } },
        {
          memberships: {
            some: { workspaceMemberships: { some: { workspaceId: ws } } },
          },
        },
      ],
    },
    include,
  });
}

export async function findEquipmentTenantScoped(
  profile: AccessProfile,
  id: string,
  select?: { id: true }
) {
  const workspaceIds = await accessibleWorkspaceIds(profile);
  if (workspaceIds.length === 0) return null;

  return prisma.equipment.findFirst({
    where: {
      id,
      project: { workspaceId: workspaceInFilter(workspaceIds) },
    },
    select: select ?? { id: true },
  });
}

/** Task — вложенный ресурс; tenant через project.workspaceId. */
export async function findTaskTenantScoped<S extends Prisma.TaskSelect>(
  profile: AccessProfile,
  id: string,
  select: S
): Promise<Prisma.TaskGetPayload<{ select: S }> | null> {
  const workspaceIds = await accessibleWorkspaceIds(profile);
  if (workspaceIds.length === 0) return null;

  return prisma.task.findFirst({
    where: { id, project: { workspaceId: workspaceInFilter(workspaceIds) } },
    select,
  });
}

/** Expense — вложенный ресурс; tenant через project.workspaceId. */
export async function findExpenseTenantScoped(
  profile: AccessProfile,
  id: string,
  select?: { id: true; projectId?: true }
) {
  const workspaceIds = await accessibleWorkspaceIds(profile);
  if (workspaceIds.length === 0) return null;

  return prisma.expense.findFirst({
    where: { id, project: { workspaceId: workspaceInFilter(workspaceIds) } },
    select: select ?? { id: true },
  });
}

/** Contract — вложенный ресурс; tenant через project.workspaceId. */
export async function findContractTenantScoped(
  profile: AccessProfile,
  id: string,
  select?: { id: true }
) {
  const workspaceIds = await accessibleWorkspaceIds(profile);
  if (workspaceIds.length === 0) return null;

  return prisma.contract.findFirst({
    where: { id, project: { workspaceId: workspaceInFilter(workspaceIds) } },
    select: select ?? { id: true },
  });
}

/** Document — вложенный ресурс; tenant через project.workspaceId. */
export async function findDocumentTenantScoped<S extends Prisma.DocumentSelect>(
  profile: AccessProfile,
  id: string,
  select: S
): Promise<Prisma.DocumentGetPayload<{ select: S }> | null> {
  const workspaceIds = await accessibleWorkspaceIds(profile);
  if (workspaceIds.length === 0) return null;

  return prisma.document.findFirst({
    where: { id, project: { workspaceId: workspaceInFilter(workspaceIds) } },
    select,
  });
}

/** TimeEntry — tenant через task.project.workspaceId. */
export async function findTimeEntryTenantScoped(
  profile: AccessProfile,
  id: string,
  select?: { id: true; startTime?: true; endTime?: true }
) {
  const workspaceIds = await accessibleWorkspaceIds(profile);
  if (workspaceIds.length === 0) return null;

  return prisma.timeEntry.findFirst({
    where: { id, task: { project: { workspaceId: workspaceInFilter(workspaceIds) } } },
    select: select ?? { id: true },
  });
}

export async function findProjectTenantScoped(
  profile: AccessProfile,
  id: string,
  select?: { id: true }
) {
  const workspaceIds = await accessibleWorkspaceIds(profile);
  if (workspaceIds.length === 0) return null;

  return prisma.project.findFirst({
    where: { id, workspaceId: workspaceInFilter(workspaceIds) },
    select: select ?? { id: true },
  });
}

/** Agent — прямой workspaceId на модели. */
export async function findAgentTenantScoped(
  profile: AccessProfile,
  id: string,
  select?: { id: true; workspaceId?: true }
) {
  const workspaceIds = await accessibleWorkspaceIds(profile);
  if (workspaceIds.length === 0) return null;

  return prisma.agent.findFirst({
    where: { id, workspaceId: workspaceInFilter(workspaceIds) },
    select: select ?? { id: true },
  });
}

export async function findHeartbeatRunTenantScoped<T extends object>(
  profile: AccessProfile,
  id: string,
  include: T
) {
  const workspaceIds = await accessibleWorkspaceIds(profile);
  if (workspaceIds.length === 0) return null;

  return prisma.heartbeatRun.findFirst({
    where: { id, workspaceId: workspaceInFilter(workspaceIds) },
    include: include as never,
  });
}
