import { execFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

export interface AsrOptions {
  whisperBin?: string;
  modelPath?: string;
  language?: string;
}

export interface AsrResult {
  text: string;
  engine: string;
  modelPath: string;
}

const DEFAULT_WHISPER_BINS = ['whisper-cli', '/opt/homebrew/bin/whisper-cli'];
const DEFAULT_MODEL_PATHS = [
  process.env.WHISPER_MODEL,
  `${process.env.HOME}/CODEBASE/Проекты VScode/telegram_claude_bot/whisper.cpp/models/ggml-base.bin`,
  '/opt/homebrew/share/whisper-cpp/for-tests-ggml-tiny.bin',
].filter((p): p is string => Boolean(p));

export function resolveWhisperBin(explicit?: string): string | null {
  if (explicit && commandExists(explicit)) return explicit;
  for (const bin of DEFAULT_WHISPER_BINS) {
    if (commandExists(bin)) return bin;
  }
  return null;
}

export function resolveWhisperModel(explicit?: string): string | null {
  if (explicit && existsSync(explicit)) return explicit;
  for (const model of DEFAULT_MODEL_PATHS) {
    if (existsSync(model)) return model;
  }
  return null;
}

export function isAsrAvailable(options: AsrOptions = {}): boolean {
  return Boolean(resolveWhisperBin(options.whisperBin) && resolveWhisperModel(options.modelPath));
}

export function transcribeAudio(audioPath: string, options: AsrOptions = {}): AsrResult {
  const bin = resolveWhisperBin(options.whisperBin);
  const model = resolveWhisperModel(options.modelPath);
  if (!bin) {
    throw new Error('whisper-cli not found (install whisper.cpp or set WHISPER_BIN)');
  }
  if (!model) {
    throw new Error('whisper model not found (set WHISPER_MODEL or place ggml-*.bin)');
  }
  if (!existsSync(audioPath)) {
    throw new Error(`audio file not found: ${audioPath}`);
  }

  const tmpDir = mkdtempSync(join(tmpdir(), 'field-asr-'));
  const outBase = join(tmpDir, 'transcript');

  const args = [
    '-m', model,
    '-l', options.language ?? 'ru',
    '-otxt',
    '-of', outBase,
    audioPath,
  ];

  const result = spawnSync(bin, args, { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
  const txtPath = `${outBase}.txt`;
  let text = '';
  try {
    if (existsSync(txtPath)) {
      text = readFileSync(txtPath, 'utf8').trim();
    }
    if (!text) {
      text = result.stdout
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith('whisper_') && !line.startsWith('ggml_'))
        .join(' ')
        .trim();
    }
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }

  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`whisper-cli failed (${result.status}): ${result.stderr || result.stdout}`);
  }

  if (!text) {
    throw new Error('whisper-cli returned empty transcript');
  }

  return { text, engine: bin, modelPath: model };
}

function commandExists(cmd: string): boolean {
  if (cmd.includes('/')) return existsSync(cmd);
  try {
    execFileSync('which', [cmd], { encoding: 'utf8' });
    return true;
  } catch {
    return false;
  }
}
