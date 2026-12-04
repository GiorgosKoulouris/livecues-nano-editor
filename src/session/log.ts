/**
 * The TX/RX log: the latest packets and editor events, kept in memory. Its export,
 * one JSON object per line, can be read back and replayed.
 */
import { toHex } from './hex.ts';

export type LogEntry =
  /** `t` is in milliseconds since 1970. `type` is `part` for all but a message's last packet. */
  | { t: number; dir: 'tx' | 'rx'; type: string; hex: string }
  | { t: number; dir: 'event'; name: string; data?: unknown };

export const LOG_CAPACITY = 5000;

export class FrameLog {
  private ring: LogEntry[] = [];
  /** Where the oldest entry sits once the ring is full. */
  private oldest = 0;
  private readonly capacity: number;

  constructor(capacity = LOG_CAPACITY) {
    this.capacity = capacity;
  }

  frame(dir: 'tx' | 'rx', packet: Uint8Array, type: string): void {
    this.add({ t: Date.now(), dir, type, hex: toHex(packet) });
  }

  event(name: string, data?: unknown): void {
    this.add({ t: Date.now(), dir: 'event', name, data });
  }

  /** Oldest first. */
  entries(): LogEntry[] {
    return [...this.ring.slice(this.oldest), ...this.ring.slice(0, this.oldest)];
  }

  export(): string {
    return this.entries()
      .map((entry) => JSON.stringify(entry))
      .join('\n');
  }

  private add(entry: LogEntry): void {
    if (this.ring.length < this.capacity) this.ring.push(entry);
    else {
      this.ring[this.oldest] = entry;
      this.oldest = (this.oldest + 1) % this.capacity;
    }
  }
}

/** Reads an exported log. Throws on a line that is no JSON. */
export function parseLog(text: string): LogEntry[] {
  return text
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line) as LogEntry);
}
