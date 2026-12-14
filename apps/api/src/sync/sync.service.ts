import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { SyncStatus } from '@psn-backlog/shared';
import type { Queue } from 'bullmq';
import { eq } from 'drizzle-orm';
import type { Env } from '../config/env';
import { InjectDb, type Database } from '../db/db.module';
import { users, type User } from '../db/schema';
import { SYNC_QUEUE, type SyncJob } from './sync.processor';
import { SyncRunner } from './sync.runner';

@Injectable()
export class SyncService {
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly config: ConfigService<Env, true>,
    private readonly runner: SyncRunner,
    /** Só existe no modo bullmq. */
    @Optional() @InjectQueue(SYNC_QUEUE) private readonly queue?: Queue<SyncJob>,
  ) {}

  get inline(): boolean {
    return this.config.get('QUEUE_DRIVER', { infer: true }) === 'inline' || !this.queue;
  }

  /** Coloca o usuário na fila. Ignora pedidos repetidos durante o cooldown ou com sync em andamento. */
  async request(user: User, force = false): Promise<{ queued: boolean; reason?: string }> {
    const leased = user.syncLeaseUntil && user.syncLeaseUntil > new Date();
    if ((user.syncState === 'queued' || user.syncState === 'running') && leased) return { queued: false, reason: 'already-running' };
    if (user.syncState === 'queued' || user.syncState === 'running') {
      // Sync parado no meio (modo inline): só continua de onde parou.
      return { queued: true, reason: 'resume' };
    }
    const cooldown = this.config.get('SYNC_COOLDOWN_MINUTES', { infer: true }) * 60_000;
    if (!force && user.lastSyncAt && Date.now() - user.lastSyncAt.getTime() < cooldown) {
      return { queued: false, reason: 'cooldown' };
    }
    await this.db
      .update(users)
      .set({ syncState: 'queued', syncStep: 'Na fila', syncError: null, syncStage: 0, syncLeaseUntil: null })
      .where(eq(users.id, user.id));
    if (!this.inline) {
      await this.queue!.add(
        'sync-user',
        { userId: user.id },
        { jobId: `sync-${user.id}-${Date.now()}`, removeOnComplete: 100, removeOnFail: 100, attempts: 2, backoff: { type: 'exponential', delay: 60_000 } },
      );
    }
    return { queued: true };
  }

  /**
   * Modo inline: avança a sincronização por alguns segundos e devolve o status.
   * Modo bullmq: só devolve o status (o worker faz o trabalho).
   */
  async step(user: User): Promise<SyncStatus> {
    if (this.inline && (user.syncState === 'queued' || user.syncState === 'running')) {
      const budget = this.config.get('SYNC_STEP_BUDGET_MS', { infer: true });
      try {
        await this.runner.run(user.id, Date.now() + budget);
      } catch {
        /* o erro já ficou salvo no usuário */
      }
    }
    const fresh = await this.db.query.users.findFirst({ where: eq(users.id, user.id) });
    return this.toStatus(fresh ?? user);
  }

  toStatus(user: User): SyncStatus {
    return {
      state: user.syncState,
      step: user.syncStep,
      progress: user.syncProgress,
      total: user.syncTotal,
      error: user.syncError,
      lastSyncAt: user.lastSyncAt?.toISOString() ?? null,
    };
  }
}
