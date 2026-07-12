// Build a shift draft from video-fact events and plan tasks.
import type { VideoFactEvent, PlanTask, ShiftDraft, EquipmentBlock, ActivityBlock } from './types.js';
import { lookupCandidates } from './mapping.js';

interface TaskCount {
  taskId: string;
  count: number;
}

/**
 * Build a shift draft from video-fact events and plan tasks.
 */
export function buildShiftDraft(
  events: VideoFactEvent[],
  tasks: PlanTask[],
  opts?: { shiftId?: string }
): ShiftDraft {
  // Handle empty events
  if (events.length === 0) {
    return {
      shift_id: opts?.shiftId || 'shift-1970-01-01',
      period: { date: '1970-01-01', start: '1970-01-01T00:00:00Z', end: '1970-01-01T00:00:00Z' },
      plan_task: undefined,
      equipment: [],
      activities: [],
      events_count: 0,
      source: 'video-fact',
      disclaimer: 'Объёмы не выводятся из видео: камера=свидетельство и предзаполнение, не замер. Любая строка требует заполнения/подтверждения человеком (ПТО/геодезия).'
    };
  }

  // Build task lookup
  const taskMap = new Map<string, PlanTask>();
  for (const task of tasks) {
    taskMap.set(task.id, task);
  }

  // Calculate period
  const dates = events.map(e => e.shift_date);
  const date = dates[0];
  const starts = events.map(e => e.start);
  const ends = events.map(e => e.end);
  const start = starts.reduce((min, cur) => (cur < min ? cur : min));
  const end = ends.reduce((max, cur) => (cur > max ? cur : max));

  // Group events by machine_type
  const eventsByMachine = new Map<string, VideoFactEvent[]>();
  for (const ev of events) {
    if (!eventsByMachine.has(ev.machine_type)) {
      eventsByMachine.set(ev.machine_type, []);
    }
    eventsByMachine.get(ev.machine_type)!.push(ev);
  }

  // Build equipment blocks
  const equipment: EquipmentBlock[] = [];
  for (const [machineType, evs] of eventsByMachine.entries()) {
    const totalDuration = evs.reduce((sum, e) => sum + e.duration_h, 0);
    const activities = Array.from(new Set(evs.map(e => e.activity)));
    const clipIds = Array.from(new Set(evs.map(e => e.clip_id)));
    const confidenceAvg = evs.reduce((sum, e) => sum + e.confidence, 0) / evs.length;

    equipment.push({
      machine_type: machineType,
      total_duration_h: Math.round(totalDuration * 100) / 100,
      activities,
      clip_ids: clipIds,
      confidence_avg: Math.round(confidenceAvg * 100) / 100
    });
  }

  // Group events by (activity, machine_type)
  const eventsByActivity = new Map<string, VideoFactEvent[]>();
  for (const ev of events) {
    const key = `${ev.activity}|${ev.machine_type}`;
    if (!eventsByActivity.has(key)) {
      eventsByActivity.set(key, []);
    }
    eventsByActivity.get(key)!.push(ev);
  }

  // Build activity blocks
  const activities: ActivityBlock[] = [];
  for (const [key, evs] of eventsByActivity.entries()) {
    const [activity, machineType] = key.split('|');
    const duration = evs.reduce((sum, e) => sum + e.duration_h, 0);
    const confidence = evs.reduce((sum, e) => sum + e.confidence, 0) / evs.length;
    const clipIds = Array.from(new Set(evs.map(e => e.clip_id)));
    const station = evs.find(e => e.station)?.station;

    // Resolve task (first event with a task_id)
    const taskId = evs.find(e => e.task_id)?.task_id;
    const task = taskId ? taskMap.get(taskId) : undefined;

    activities.push({
      activity,
      machine_type: machineType,
      duration_h: Math.round(duration * 100) / 100,
      confidence: Math.round(confidence * 100) / 100,
      clip_ids: clipIds,
      station,
      task,
      candidates: lookupCandidates(activity, machineType)
    });
  }

  // Determine primary plan_task (majority of events, tie-break by first appearance)
  const taskCounts = new Map<string, number>();
  for (const ev of events) {
    if (ev.task_id) {
      taskCounts.set(ev.task_id, (taskCounts.get(ev.task_id) || 0) + 1);
    }
  }

  let planTask: PlanTask | undefined = undefined;
  if (taskCounts.size > 0) {
    const maxCount = Math.max(...taskCounts.values());
    const tiedTasks = Array.from(taskCounts.entries())
      .filter(([_, count]) => count === maxCount)
      .map(([taskId, _]) => taskId);

    // Tie-break: first task_id in event order
    let firstTaskId: string | undefined;
    for (const ev of events) {
      if (ev.task_id && tiedTasks.includes(ev.task_id)) {
        firstTaskId = ev.task_id;
        break;
      }
    }

    if (firstTaskId) {
      planTask = taskMap.get(firstTaskId);
    }
  }

  return {
    shift_id: opts?.shiftId || `shift-${date}`,
    period: { date, start, end },
    plan_task: planTask,
    equipment,
    activities,
    events_count: events.length,
    source: 'video-fact',
    disclaimer: 'Объёмы не выводятся из видео: камера=свидетельство и предзаполнение, не замер. Любая строка требует заполнения/подтверждения человеком (ПТО/геодезия).'
  };
}
