// Synthetic test fixtures for demo/testing.
import type { VideoFactEvent, PlanTask, EstimateMap } from './types.js';

export const shiftEvents: VideoFactEvent[] = [
  {
    event_id: 'ev-001',
    shift_date: '2026-07-09',
    start: '2026-07-09T08:00:00+05:00',
    end: '2026-07-09T11:12:00+05:00',
    machine_type: 'автогрейдер',
    activity: 'планировка_грунта',
    duration_h: 3.2,
    confidence: 0.82,
    clip_id: 'clip-grad-01',
    station: 'ПК 12+00 – ПК 15+00',
    task_id: 't-earthworks',
    camera: 'cam-N1'
  },
  {
    event_id: 'ev-002',
    shift_date: '2026-07-09',
    start: '2026-07-09T11:30:00+05:00',
    end: '2026-07-09T13:36:00+05:00',
    machine_type: 'каток',
    activity: 'уплотнение_грунта',
    duration_h: 2.1,
    confidence: 0.78,
    clip_id: 'clip-roll-01',
    station: 'ПК 12+00 – ПК 15+00',
    task_id: 't-earthworks',
    camera: 'cam-N1'
  },
  {
    event_id: 'ev-003',
    shift_date: '2026-07-09',
    start: '2026-07-09T09:10:00+05:00',
    end: '2026-07-09T09:34:00+05:00',
    machine_type: 'самосвал',
    activity: 'разгрузка_материала',
    duration_h: 0.4,
    confidence: 0.70,
    clip_id: 'clip-dump-01',
    station: 'ПК 13+50',
    task_id: 't-base',
    camera: 'cam-S2'
  },
  {
    event_id: 'ev-004',
    shift_date: '2026-07-09',
    start: '2026-07-09T10:20:00+05:00',
    end: '2026-07-09T10:44:00+05:00',
    machine_type: 'самосвал',
    activity: 'разгрузка_материала',
    duration_h: 0.4,
    confidence: 0.66,
    clip_id: 'clip-dump-02',
    station: 'ПК 14+00',
    task_id: 't-base',
    camera: 'cam-S2'
  },
  {
    event_id: 'ev-005',
    shift_date: '2026-07-09',
    start: '2026-07-09T14:00:00+05:00',
    end: '2026-07-09T15:00:00+05:00',
    machine_type: 'асфальтоукладчик',
    activity: 'укладка_асфальта',
    duration_h: 1.0,
    confidence: 0.74,
    clip_id: 'clip-pave-01',
    station: 'ПК 14+00 – ПК 15+00',
    task_id: 't-paving',
    camera: 'cam-N1'
  }
];

export const planTasks: PlanTask[] = [
  {
    id: 't-earthworks',
    projectId: 'p-road-1',
    title: 'Земляное полотно на участке ПК12–ПК15',
    status: 'in-progress',
    priority: 'high',
    estimatedHours: 120,
    actualHours: 64
  },
  {
    id: 't-base',
    projectId: 'p-road-1',
    title: 'Устройство основания из щебня',
    status: 'in-progress',
    priority: 'high',
    estimatedHours: 60,
    actualHours: 12
  },
  {
    id: 't-paving',
    projectId: 'p-road-1',
    title: 'Устройство а/б покрытия',
    status: 'todo',
    priority: 'medium',
    estimatedHours: 80,
    actualHours: 0
  }
];

export const sampleEstimates: EstimateMap = {
  'E-PV-03': { volume: 24.0, basis: 'тоннаж по накладным (предварительно)' }
};
