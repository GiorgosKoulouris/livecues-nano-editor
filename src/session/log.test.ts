// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { fromHex, toHex } from './hex.ts';
import { FrameLog, parseLog } from './log.ts';

describe('FrameLog', () => {
  it('keeps only the latest entries, oldest first', () => {
    const log = new FrameLog(3);
    for (let i = 0; i < 5; i++) log.event(`e${i}`);
    expect(log.entries().map((e) => (e.dir === 'event' ? e.name : ''))).toEqual(['e2', 'e3', 'e4']);
  });

  it('exports JSON lines with raw hex that read back', () => {
    const log = new FrameLog();
    log.frame('tx', fromHex('06 C0 08 03 5B 00 00 00'), 'KeepAliveRequest');
    log.event('action', { type: 'bypassCapture' });
    expect(parseLog(`${log.export()}\n`)).toEqual(log.entries());
    expect(log.export()).toContain('"hex":"06 C0 08 03 5B 00 00 00"');
    expect(toHex(fromHex('0a ff'))).toBe('0A FF');
  });
});
