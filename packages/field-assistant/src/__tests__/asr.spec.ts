import { describe, it, expect } from 'vitest';

import { isAsrAvailable, resolveWhisperBin, resolveWhisperModel } from '../asr.js';
import { runPipeline } from '../pipeline.js';

describe('ASR integration', () => {
  const available = isAsrAvailable();

  it.skipIf(!available)('transcribes bundled jfk sample via whisper-cli', async () => {
    const sample = '/opt/homebrew/share/whisper-cpp/jfk.wav';
    const result = await runPipeline({
      audioPath: sample,
      options: { sourceRef: sample },
    });

    expect(result.asrUsed).toBe(true);
    expect(result.transcript.toLowerCase()).toContain('country');
    expect(result.report.source).toBe('field-voice');
    expect(result.evidence.sourceType).toBe('field_voice');
  }, 30_000);

  it('reports ASR availability', () => {
    const bin = resolveWhisperBin();
    const model = resolveWhisperModel();
    expect(isAsrAvailable()).toBe(Boolean(bin && model));
  });
});

describe('text path (no ASR)', () => {
  it('runs full pipeline from --text input', async () => {
    const result = await runPipeline({
      text: 'на пикете 12 плюс 00 закончили планировку, грейдер один',
      fallbackDate: '2026-07-12',
    });

    expect(result.asrUsed).toBe(false);
    expect(result.report.station).toBe('ПК 12+00');
    expect(result.report.workType.activity).toBe('планировка_грунта');
    expect(result.evidence.metadata?.humanGate).toBe(true);
    expect(result.inboxMarkdown).toContain('field-voice');
  });
});
