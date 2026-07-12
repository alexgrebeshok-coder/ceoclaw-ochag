import { transcribeAudio } from './asr.js';
import { mapFieldReportToEvidence } from './evidence.js';
import { appendInboxFile, formatInboxBlock } from './inbox.js';
import { parseFieldReport } from './parse.js';
import type { PipelineOptions, PipelineResult } from './types.js';

export interface RunPipelineInput {
  text?: string;
  audioPath?: string;
  options?: PipelineOptions;
  fallbackDate?: string;
}

export async function runPipeline(input: RunPipelineInput): Promise<PipelineResult> {
  let transcript = input.text?.trim() ?? '';
  let asrUsed = false;
  let sourceRef = input.options?.sourceRef ?? null;

  if (!transcript && input.audioPath) {
    const asr = transcribeAudio(input.audioPath);
    transcript = asr.text;
    asrUsed = true;
    sourceRef = sourceRef ?? input.audioPath;
  }

  if (!transcript) {
    throw new Error('provide --text or --audio');
  }

  const report = parseFieldReport(transcript, {
    fallbackDate: input.fallbackDate,
    sourceRef,
  });

  const evidence = mapFieldReportToEvidence(report, {
    ...input.options,
    sourceRef,
  });

  const inboxMarkdown = formatInboxBlock(report);

  return { report, transcript, asrUsed, inboxMarkdown, evidence };
}

export function buildInboxAppend(existingContent: string | null, result: PipelineResult): string {
  return appendInboxFile(existingContent, result.inboxMarkdown);
}
