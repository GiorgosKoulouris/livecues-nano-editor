/**
 * One GATT write in flight at a time. A keyed job replaces a waiting job with the
 * same key, so that only the latest value of each control is sent.
 *
 * The idea of the coalescing queue is DrD85/nano-cortex-editor's (MIT, Dominik
 * Schmidt).
 */
export type WriteJob = {
  /** Called when the job's turn comes; `null` drops it. */
  frame: () => Uint8Array | null;
  key?: string;
  /** A live edit of the Loaded Preset: of no use once the pedal changes the Preset. */
  edit?: boolean;
  /**
   * No later job may replace one from before this one, because the order matters. A
   * job without a key that does not say otherwise is a barrier.
   */
  barrier?: boolean;
};

export type WriteQueueOptions = {
  write: (frame: Uint8Array) => Promise<void>;
  onError: (error: unknown) => void;
  /** A write was never confirmed: the link is stuck. */
  onStuck: () => void;
  timeoutMs?: number;
};

export class WriteQueue {
  private jobs: WriteJob[] = [];
  private busy = false;
  private writingEdit = false;
  /** Bumped by `clear`, so that a write still in flight no longer counts. */
  private generation = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly options: WriteQueueOptions;

  constructor(options: WriteQueueOptions) {
    this.options = options;
  }

  push(job: WriteJob): void {
    const at = this.replaceable(job.key);
    if (at === -1) this.jobs.push(job);
    else this.jobs[at] = job;
    this.pump();
  }

  /** Ahead of everything waiting. */
  pushFront(job: WriteJob): void {
    this.jobs.unshift(job);
    this.pump();
  }

  /** Whether a live edit still waits or is being written. */
  get editing(): boolean {
    return (this.busy && this.writingEdit) || this.jobs.some((job) => job.edit);
  }

  dropEdits(): void {
    this.jobs = this.jobs.filter((job) => !job.edit);
  }

  clear(): void {
    this.generation++;
    clearTimeout(this.timer);
    this.jobs = [];
    this.busy = false;
  }

  private replaceable(key: string | undefined): number {
    if (key === undefined) return -1;
    for (let i = this.jobs.length - 1; i >= 0; i--) {
      const job = this.jobs[i]!;
      if (job.key === key) return i;
      if (job.barrier ?? job.key === undefined) break;
    }
    return -1;
  }

  private pump(): void {
    if (this.busy) return;
    const job = this.jobs.shift();
    if (!job) return;
    const frame = job.frame();
    if (!frame) {
      this.pump();
      return;
    }
    this.busy = true;
    this.writingEdit = !!job.edit;
    const generation = this.generation;
    const done = (error?: unknown) => {
      if (generation !== this.generation) return;
      clearTimeout(this.timer);
      this.busy = false;
      if (error !== undefined) this.options.onError(error);
      this.pump();
    };
    this.timer = setTimeout(() => {
      this.clear();
      this.options.onStuck();
    }, this.options.timeoutMs ?? 5000);
    this.options.write(frame).then(() => done(), done);
  }
}
