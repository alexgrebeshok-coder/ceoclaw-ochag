import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, it, expect, vi } from 'vitest';

import { runAdapter } from '../cli.js';
import { shiftEvents } from '../fixtures.js';
import { buildIdempotencyKey } from '../mapping.js';
import { assertSafePostTarget } from '../post.js';

describe('runAdapter', () => {
  it('dry-run does not call fetch/post', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vea-cli-'));
    const inputPath = join(dir, 'events.json');
    writeFileSync(inputPath, JSON.stringify(shiftEvents));

    const post = vi.fn();
    const report = await runAdapter({ inputPath, dryRun: true }, { post });

    expect(report.mode).toBe('dry-run');
    expect(report.toSubmit).toBe(3);
    expect(post).not.toHaveBeenCalled();
  });

  it('post mode calls API client and records state', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vea-cli-post-'));
    const inputPath = join(dir, 'events.json');
    const stateFile = join(dir, 'state.json');
    writeFileSync(inputPath, JSON.stringify(shiftEvents));

    const post = vi.fn().mockResolvedValue({ posted: 3, skipped: 0, errors: [] });
    await runAdapter(
      {
        inputPath,
        dryRun: false,
        postBaseUrl: 'http://localhost:3000',
        stateFile,
      },
      { post }
    );

    expect(post).toHaveBeenCalledOnce();
    expect(post.mock.calls[0]?.[0]).toBe('http://localhost:3000');
    expect(post.mock.calls[0]?.[1]).toHaveLength(3);

    const second = await runAdapter(
      {
        inputPath,
        dryRun: true,
        stateFile,
      },
      { post }
    );
    expect(second.skippedDuplicate).toBe(3);
    expect(second.toSubmit).toBe(0);
    expect(post).toHaveBeenCalledOnce();
  });

  it('blocks unsafe post targets', () => {
    expect(() => assertSafePostTarget('http://localhost:3000')).not.toThrow();
    expect(() => assertSafePostTarget('https://ceoclaw.vercel.app')).toThrow(/blocked/i);
  });
});
