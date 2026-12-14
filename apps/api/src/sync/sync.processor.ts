import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { SyncRunner } from './sync.runner';

export const SYNC_QUEUE = 'sync';
export interface SyncJob {
  userId: string;
}

/** Worker do BullMQ (modo com Redis): roda a sincronização inteira, sem prazo. */
@Processor(SYNC_QUEUE, { concurrency: 1 })
export class SyncProcessor extends WorkerHost {
  constructor(private readonly runner: SyncRunner) {
    super();
  }

  async process(job: Job<SyncJob>): Promise<void> {
    await this.runner.run(job.data.userId);
  }
}
