// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { WriteQueue } from './writeQueue.ts';

const job = (n: number, key?: string, barrier?: boolean) => ({
  key,
  barrier,
  frame: () => Uint8Array.of(n),
});

async function written(jobs: ReturnType<typeof job>[]) {
  const sent: number[] = [];
  const write = (frame: Uint8Array) => Promise.resolve(void sent.push(frame[0]!));
  const queue = new WriteQueue({ write, onError: vi.fn(), onStuck: vi.fn() });
  jobs.forEach((j) => queue.push(j));
  await new Promise((resolve) => setTimeout(resolve));
  return sent;
}

describe('WriteQueue', () => {
  it('replaces a waiting job of the same key in place', async () => {
    expect(await written([job(0), job(1, 'a'), job(2, 'b'), job(3, 'a')])).toEqual([0, 3, 2]);
  });

  it('replaces nothing across a barrier', async () => {
    expect(await written([job(0), job(1, 'a'), job(2), job(3, 'a')])).toEqual([0, 1, 2, 3]);
    expect(await written([job(0), job(1, 'a'), job(2, 'b', true), job(3, 'a')])).toEqual([
      0, 1, 2, 3,
    ]);
    expect(await written([job(0), job(1, 'a'), job(2, undefined, false), job(3, 'a')])).toEqual([
      0, 3, 2,
    ]);
  });
});
