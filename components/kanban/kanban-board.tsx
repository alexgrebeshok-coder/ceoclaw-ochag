"use client";

import { useState, useEffect, useCallback } from "react";
import { DndContext, DragOverlay, closestCorners, PointerSensor, KeyboardSensor, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from "@dnd-kit/core";
import { SortableContext, horizontalListSortingStrategy } from "@dnd-kit/sortable";
import { KanbanColumn } from "./kanban-column";
import { KanbanTaskCard } from "./kanban-task-card";
import { ErrorFallbackCard } from "@/components/error-fallback-card";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useLocale } from "@/contexts/locale-context";
import { api } from "@/lib/client/api-error";
import { boardSchema } from "@/lib/validators/client-api-responses";
import type { z } from "zod";
import { Plus } from "lucide-react";
import { TaskFormModal } from "@/components/tasks/task-form-modal";
import type { Board, ProjectStatus, Task } from "@/lib/types";

type ParsedBoard = z.infer<typeof boardSchema>;
type LoadedBoard = ParsedBoard & { columns: NonNullable<ParsedBoard["columns"]> };

function normalizeProjectStatus(status: string): ProjectStatus | undefined {
  switch (status) {
    case "active":
    case "planning":
    case "on-hold":
    case "completed":
    case "at-risk":
      return status;
    case "at_risk":
      return "at-risk";
    case "on_hold":
      return "on-hold";
    default:
      return undefined;
  }
}

function readBoardProject(board: ParsedBoard): Board["project"] {
  const project = board.project;
  if (!project || typeof project !== "object" || Array.isArray(project)) {
    return undefined;
  }

  const id = "id" in project && typeof project.id === "string" ? project.id : undefined;
  const name = "name" in project && typeof project.name === "string" ? project.name : undefined;
  if (!id || !name) {
    return undefined;
  }

  const status =
    "status" in project && typeof project.status === "string"
      ? normalizeProjectStatus(project.status)
      : undefined;

  return {
    id,
    name,
    status,
    progress: "progress" in project && typeof project.progress === "number" ? project.progress : undefined,
  };
}

function readColumnTasks(column: LoadedBoard["columns"][number]): Task[] {
  if (!Array.isArray(column.tasks)) {
    return [];
  }

  return column.tasks.filter(
    (task): task is Task =>
      Boolean(task) &&
      typeof task === "object" &&
      "id" in task &&
      typeof task.id === "string" &&
      "title" in task &&
      typeof task.title === "string"
  );
}

function toBoardView(board: LoadedBoard): Board {
  return {
    id: board.id,
    name: board.name,
    projectId: board.projectId,
    columns: board.columns.map((column) => ({
      id: column.id,
      title: column.title,
      order: column.order,
      boardId: column.boardId,
      tasks: readColumnTasks(column),
      createdAt: typeof column.createdAt === "string" ? column.createdAt : "",
      updatedAt: typeof column.updatedAt === "string" ? column.updatedAt : "",
      color: typeof column.color === "string" ? column.color : undefined,
    })),
    createdAt: typeof board.createdAt === "string" ? board.createdAt : "",
    updatedAt: typeof board.updatedAt === "string" ? board.updatedAt : "",
    project: readBoardProject(board),
  };
}

interface KanbanBoardProps {
  boardId: string;
}

export function KanbanBoard({ boardId }: KanbanBoardProps) {
  const { t } = useLocale();
  const [board, setBoard] = useState<Board | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [activeTask, setActiveTask] = useState<Task | null>(null);
  const [taskModalOpen, setTaskModalOpen] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(KeyboardSensor)
  );

  // Fetch board data
  const fetchBoard = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const data = await api.get(`/api/boards/${boardId}`, boardSchema);
      if (!data.columns || !Array.isArray(data.columns)) {
        throw new Error(t("error.loadDescription"));
      }
      setBoard(toBoardView({ ...data, columns: data.columns }));
    } catch (error) {
      console.error("[KanbanBoard] Error fetching board:", error);
      setBoard(null);
      setError(
        error instanceof Error ? error : new Error(t("error.loadDescription"))
      );
    } finally {
      setLoading(false);
    }
  }, [boardId, t]);

  useEffect(() => {
    fetchBoard();
  }, [fetchBoard]);

  const handleDragEnd = useCallback(async (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveTask(null);

    if (!over || !board) return;

    const taskId = active.id as string;
    const overId = over.id as string;

    // Find target column
    const targetColumn = board.columns.find((col) => col.id === overId);
    if (!targetColumn) return;

    // Find current task column
    const currentColumn = board.columns.find((col) =>
      col.tasks.some((t) => t.id === taskId)
    );

    // Skip if same column and not reordering
    if (currentColumn?.id === targetColumn.id) return;

    // Optimistic update - update UI immediately
    const task = currentColumn?.tasks.find((t) => t.id === taskId);
    if (task) {
      setBoard((prevBoard) => {
        if (!prevBoard) return prevBoard;
        
        return {
          ...prevBoard,
          columns: prevBoard.columns.map((col) => {
            if (col.id === currentColumn?.id) {
              // Remove from current column
              return { ...col, tasks: col.tasks.filter((t) => t.id !== taskId) };
            }
            if (col.id === targetColumn.id) {
              // Add to target column
              return { ...col, tasks: [...col.tasks, { ...task, columnId: targetColumn.id }] };
            }
            return col;
          }),
        };
      });
    }

    // Move task to new column (API)
    try {
      await fetch(`/api/tasks/${taskId}/move`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          columnId: targetColumn.id,
          order: targetColumn.tasks.length,
        }),
      });
      // No refetch needed - optimistic update already applied
    } catch (error) {
      console.error("[KanbanBoard] Error moving task:", error);
      // Rollback on error
      fetchBoard();
    }
  }, [board, fetchBoard]);

  const handleDragStart = useCallback((event: DragStartEvent) => {
    const { active } = event;
    const taskId = active.id as string;

    // Find task in columns
    const task = board?.columns
      .flatMap((col) => col.tasks)
      .find((t) => t.id === taskId);

    if (task) {
      setActiveTask(task);
    }
  }, [board]);

  if (loading) {
    return (
      <div className="grid gap-3" data-testid="kanban-board-loading">
        <Card className="flex items-center justify-between gap-3 px-3 py-2.5">
          <div className="min-w-0 space-y-1">
            <div className="h-3 w-24 animate-pulse rounded bg-[var(--surface-secondary)]" />
            <div className="h-4 w-56 animate-pulse rounded bg-[var(--surface-secondary)]" />
          </div>
          <div className="h-8 w-28 animate-pulse rounded-md bg-[var(--surface-secondary)]" />
        </Card>
        <div className="flex gap-2.5 overflow-x-auto px-1 pb-4">
          {[...Array(4)].map((_, index) => (
            <Card key={index} className="flex w-60 min-w-[256px] flex-col">
              <div className="flex items-center gap-2 border-b border-[var(--line)] px-2 py-1.5">
                <div className="h-2.5 w-2.5 rounded-full bg-[var(--surface-secondary)]" />
                <div className="h-3 w-24 animate-pulse rounded bg-[var(--surface-secondary)]" />
                <div className="ml-auto h-3 w-4 animate-pulse rounded bg-[var(--surface-secondary)]" />
              </div>
              <div className="space-y-1 p-1.5">
                {[...Array(3)].map((__, taskIndex) => (
                  <div
                    key={taskIndex}
                    className="h-16 animate-pulse rounded-lg border border-[var(--line)] bg-[var(--surface-secondary)]/60"
                  />
                ))}
              </div>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <ErrorFallbackCard
        error={error}
        onRetry={() => {
          void fetchBoard();
        }}
      />
    );
  }

  if (!board) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-[var(--ink-muted)]">{t("error.loadDescription")}</p>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col" data-testid="kanban-board">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[var(--line)] px-3 py-2.5 sm:px-4 sm:py-3">
        <div>
          <h1 className="text-lg font-semibold">{board.name}</h1>
          <p className="text-xs text-[var(--ink-muted)]">
            {board.project?.name || "Без проекта"}
          </p>
        </div>
        <Button size="sm" onClick={() => setTaskModalOpen(true)}>
          <Plus className="mr-2 h-4 w-4" />
          Добавить задачу
        </Button>
      </div>

      {/* Board */}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        <div className="flex flex-1 gap-2.5 overflow-x-auto px-3 py-3 pb-5 sm:gap-3 sm:px-4 sm:pb-6">
          <SortableContext
            items={board.columns.map((col) => col.id)}
            strategy={horizontalListSortingStrategy}
          >
            {board.columns.map((column) => (
              <KanbanColumn
                key={column.id}
                column={column}
                tasks={column.tasks}
              />
            ))}
          </SortableContext>
        </div>

        <DragOverlay>
          {activeTask ? (
            <KanbanTaskCard task={activeTask} isDragging />
          ) : null}
        </DragOverlay>
      </DndContext>

      <TaskFormModal
        open={taskModalOpen}
        onOpenChange={setTaskModalOpen}
        projectId={board.projectId}
      />
    </div>
  );
}
