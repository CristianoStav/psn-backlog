import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { SessionUser } from '@psn-backlog/shared';
import { eq } from 'drizzle-orm';
import type { Env } from '../config/env';
import { InjectDb, type Database } from '../db/db.module';
import { psnCredentials, users, type User } from '../db/schema';
import { PsnService, type PsnIdentity } from '../psn/psn.service';
import { SyncService } from '../sync/sync.service';
import type { SessionPayload } from './session';

@Injectable()
export class AuthService {
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly psn: PsnService,
    private readonly sync: SyncService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Vincula a conta com NPSSO: troca por tokens, salva criptografado, descarta o NPSSO. */
  async linkWithNpsso(npsso: string) {
    const tokens = await this.psn.exchangeNpsso(npsso);
    const identity = await this.psn.identityFromTokens(tokens);
    const user = await this.upsertUser(identity, 'linked');
    await this.psn.saveCredentials(user.id, tokens);
    await this.sync.request(user, true);
    return this.issue(user);
  }

  /** Entra só com o PSN ID: lê troféus públicos com a conta de serviço. */
  async loginPublic(onlineId: string) {
    const identity = await this.psn.findByOnlineId(onlineId);
    if (!identity) throw new NotFoundException(`Não achei o PSN ID "${onlineId}".`);
    const user = await this.upsertUser(identity, 'public');
    await this.sync.request(user);
    return this.issue(user);
  }

  async unlink(user: User) {
    await this.db.delete(psnCredentials).where(eq(psnCredentials.userId, user.id));
    await this.db.delete(users).where(eq(users.id, user.id));
  }

  toSessionUser(user: User): SessionUser {
    return { id: user.id, onlineId: user.onlineId, avatarUrl: user.avatarUrl, mode: user.mode };
  }

  private async upsertUser(identity: PsnIdentity, mode: 'linked' | 'public'): Promise<User> {
    const [user] = await this.db
      .insert(users)
      .values({ psnAccountId: identity.accountId, onlineId: identity.onlineId, avatarUrl: identity.avatarUrl, mode })
      .onConflictDoUpdate({
        target: [users.psnAccountId, users.mode],
        set: { onlineId: identity.onlineId, avatarUrl: identity.avatarUrl },
      })
      .returning();
    return user!;
  }

  private async issue(user: User) {
    const days = this.config.get('SESSION_DAYS', { infer: true });
    const payload: SessionPayload = { sub: user.id, mode: user.mode };
    const token = await this.jwt.signAsync(payload, { expiresIn: `${days}d` });
    return { token, maxAgeMs: days * 86_400_000, user: this.toSessionUser(user) };
  }
}
