/**
 * ProcessManager — background process management for Pyrfor runtime.
 *
 * Provides spawn/poll/kill/list/cleanup operations over child processes.
 * Children are detached from the daemon's process group so SIGINT to the
 * daemon doesn't auto-kill them; explicit cleanup() tears them all down on
 * shutdown.
 */

import { spawn as cpSpawn, type ChildProcess } from 'child_process';
import { EventEmitter } from 'events';
import { logger } from '../observability/logger';

// ============================================
// Types
// ============================================

export type ProcessStatus = 'running' | 'exited' | 'killed' | 'timeout';

export interface ManagedProcess {
  pid: number;
  command: string;
  args: string[];
  cwd: string;
  startedAt: Date;
  status: ProcessStatus;
  exitCode?: number;
  stdoutBuf: string[];
  stderrBuf: string[];
  stdoutRemainder: string;
  stderrRemainder: string;
  child: ChildProcess;
  timeoutHandle?: ReturnType<typeof setTimeout>;
  memoryLimitMB: number;
}

export interface SpawnOptions {
  command: string;
  args?: string[];
  cwd?: string;
  /** Timeout in seconds (default: 300). */
  timeoutSec?: number;
  memoryLimitMB?: number;
  env?: Record<string, string>;
}

export interface SpawnResult {
  pid: number;
}

export interface PollResult {
  pid: number;
  status: ProcessStatus;
  exitCode?: number;
  stdoutTail: string[];
  stderrTail: string[];
  runtimeMs: number;
  memoryMB?: number;
}

export interface KillResult {
  pid: number;
  signal: string;
  killed: boolean;
}

export interface ListEntry {
  pid: number;
  command: string;
  status: ProcessStatus;
  runtimeMs: number;
}

export interface ProcessManagerOptions {
  defaultTimeoutMs?: number;
  memoryLimitMB?: number;
  maxBufferLines?: number;
}

// ============================================
// ProcessManager
// ============================================

export class ProcessManager extends EventEmitter {
  private readonly processes = new Map<number, ManagedProcess>();
  private readonly defaultTimeoutMs: number;
  private readonly memoryLimitMB: number;
  private readonly maxBufferLines: number;

  constructor(opts: ProcessManagerOptions = {}) {
    super();
    this.defaultTimeoutMs = opts.defaultTimeoutMs ?? 300_000;
    this.memoryLimitMB = opts.memoryLimitMB ?? 512;
    this.maxBufferLines = opts.maxBufferLines ?? 1000;
  }

  private appendOutput(buffer: string[], chunk: Buffer, remainder: string): string {
    const parts = `${remainder}${chunk.toString()}`.split(/\r?\n/);
    const nextRemainder = parts.pop() ?? '';

    if (parts.length > 0) {
      buffer.push(...parts.filter((line) => line.length > 0));
      if (buffer.length > this.maxBufferLines) {
        buffer.splice(0, buffer.length - this.maxBufferLines);
      }
    }

    return nextRemainder;
  }

  private flushRemainder(buffer: string[], remainder: string): void {
    if (remainder.length === 0) return;
    buffer.push(remainder);
    if (buffer.length > this.maxBufferLines) {
      buffer.splice(0, buffer.length - this.maxBufferLines);
    }
  }

  /**
   * Spawn a background process. Returns its PID immediately.
   */
  spawn(opts: SpawnOptions): SpawnResult {
    const {
      command,
      args = [],
      cwd = process.cwd(),
      timeoutSec,
      memoryLimitMB = this.memoryLimitMB,
      env,
    } = opts;

    const timeoutMs = timeoutSec != null ? timeoutSec * 1000 : this.defaultTimeoutMs;

    const child = cpSpawn(command, args, {
      cwd,
      env: env ? { ...process.env, ...env } : process.env,
      // Detach so SIGINT to the daemon doesn't propagate to children
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    if (child.pid == null) {
      throw new Error(`Failed to spawn process: ${command} ${args.join(' ')}`);
    }

    const pid = child.pid;
    const managed: ManagedProcess = {
      pid,
      command,
      args,
      cwd,
      startedAt: new Date(),
      status: 'running',
      stdoutBuf: [],
      stderrBuf: [],
      stdoutRemainder: '',
      stderrRemainder: '',
      child,
      memoryLimitMB,
    };

    this.processes.set(pid, managed);

    // Capture stdout line-by-line with rolling buffer
    child.stdout?.on('data', (chunk: Buffer) => {
      managed.stdoutRemainder = this.appendOutput(
        managed.stdoutBuf,
        chunk,
        managed.stdoutRemainder
      );
    });
    child.stdout?.on('close', () => {
      this.flushRemainder(managed.stdoutBuf, managed.stdoutRemainder);
      managed.stdoutRemainder = '';
    });

    // Capture stderr line-by-line with rolling buffer
    child.stderr?.on('data', (chunk: Buffer) => {
      managed.stderrRemainder = this.appendOutput(
        managed.stderrBuf,
        chunk,
        managed.stderrRemainder
      );
    });
    child.stderr?.on('close', () => {
      this.flushRemainder(managed.stderrBuf, managed.stderrRemainder);
      managed.stderrRemainder = '';
    });

    // Schedule timeout
    const timeoutHandle = setTimeout(() => {
      if (managed.status === 'running') {
        logger.warn('[process-manager] Process timed out, sending SIGTERM', { pid, command });
        managed.status = 'timeout';
        try {
          child.kill('SIGTERM');
        } catch {
          // ignore
        }
        // SIGKILL fallback after 5s
        setTimeout(() => {
          if (managed.status === 'timeout') {
            try {
              child.kill('SIGKILL');
            } catch {
              // ignore
            }
          }
        }, 5000);
      }
    }, timeoutMs);

    // Node.js: unref timeout so it doesn't keep the event loop alive
    timeoutHandle.unref?.();
    managed.timeoutHandle = timeoutHandle;

    child.on('exit', (code, signal) => {
      if (managed.timeoutHandle) {
        clearTimeout(managed.timeoutHandle);
        managed.timeoutHandle = undefined;
      }
      managed.exitCode = code ?? undefined;
      logger.debug('[process-manager] Process exit observed', { pid, code, signal, status: managed.status });
    });

    child.on('close', (code, signal) => {
      if (managed.status === 'running') {
        managed.status = signal ? 'killed' : 'exited';
      }
      managed.exitCode = code ?? undefined;
      logger.debug('[process-manager] Process closed', { pid, code, signal, status: managed.status });
    });

    child.on('error', (err) => {
      logger.error('[process-manager] Process error', { pid, error: err.message });
      if (managed.status === 'running') {
        managed.status = 'exited';
        managed.exitCode = -1;
      }
    });

    logger.info('[process-manager] Spawned process', { pid, command, args });
    return { pid };
  }

  /**
   * Poll a process for its current status and output tail.
   */
  poll(pid: number, tail = 50): PollResult {
    const managed = this.processes.get(pid);
    if (!managed) {
      throw new Error(`Unknown PID: ${pid}`);
    }

    const runtimeMs = Date.now() - managed.startedAt.getTime();
    const stdoutTail = managed.stdoutBuf.slice(-tail);
    const stderrTail = managed.stderrBuf.slice(-tail);

    return {
      pid,
      status: managed.status,
      exitCode: managed.exitCode,
      stdoutTail,
      stderrTail,
      runtimeMs,
    };
  }

  /**
   * Kill a process by PID. Schedules SIGKILL fallback after 5s for SIGTERM.
   */
  kill(pid: number, signal: string = 'SIGTERM'): KillResult {
    const managed = this.processes.get(pid);
    if (!managed) {
      return { pid, signal, killed: false };
    }

    if (managed.status !== 'running') {
      return { pid, signal, killed: false };
    }

    let killed = false;
    try {
      managed.child.kill(signal as NodeJS.Signals);
      managed.status = 'killed';
      killed = true;
    } catch (err) {
      logger.warn('[process-manager] Failed to kill process', {
        pid,
        signal,
        error: err instanceof Error ? err.message : String(err),
      });
    }

    // Schedule SIGKILL fallback for SIGTERM
    if (signal === 'SIGTERM' && killed) {
      const fallback = setTimeout(() => {
        if (managed.status === 'killed') {
          try {
            managed.child.kill('SIGKILL');
          } catch {
            // ignore
          }
        }
      }, 5000);
      fallback.unref?.();
    }

    return { pid, signal, killed };
  }

  /**
   * List all tracked processes.
   */
  list(): ListEntry[] {
    return Array.from(this.processes.values()).map((m) => ({
      pid: m.pid,
      command: m.command,
      status: m.status,
      runtimeMs: Date.now() - m.startedAt.getTime(),
    }));
  }

  /**
   * Kill all running children. Called on daemon shutdown.
   */
  cleanup(): void {
    logger.info('[process-manager] Cleanup: killing all running processes');
    for (const managed of this.processes.values()) {
      if (managed.status === 'running') {
        if (managed.timeoutHandle) {
          clearTimeout(managed.timeoutHandle);
          managed.timeoutHandle = undefined;
        }
        try {
          managed.child.kill('SIGTERM');
          managed.status = 'killed';
        } catch {
          // ignore
        }
      }
    }
    this.processes.clear();
  }
}

// Singleton
export const processManager = new ProcessManager();
