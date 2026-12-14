import { Injectable, Logger, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { eq } from 'drizzle-orm';
import {
  exchangeAccessCodeForAuthTokens,
  exchangeNpssoForAccessCode,
  exchangeRefreshTokenForAuthTokens,
  getProfileFromAccountId,
  getProfileFromUserName,
  getPurchasedGames,
  getTitleTrophies,
  getUserPlayedGames,
  getUserTitles,
  getUserTrophiesEarnedForTitle,
  makeUniversalSearch,
  type AuthTokensResponse,
  type AuthorizationPayload,
} from 'psn-api';
import { CryptoService } from '../common/crypto.service';
import type { Env } from '../config/env';
import { InjectDb, type Database } from '../db/db.module';
import { psnCredentials, type User } from '../db/schema';
import { RateLimiter } from './rate-limiter';

export interface PsnIdentity {
  accountId: string;
  onlineId: string;
  avatarUrl: string | null;
}

type ServiceName = 'trophy' | 'trophy2';

const EN = { 'Accept-Language': 'en-US' };
/** Renova o access token um pouco antes de expirar. */
const SKEW_MS = 2 * 60_000;

@Injectable()
export class PsnService {
  private readonly log = new Logger(PsnService.name);
  private readonly limiter: RateLimiter;
  private serviceAuth: { tokens: AuthTokensResponse; accessExp: number; refreshExp: number } | null = null;

  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly crypto: CryptoService,
    @InjectDb() private readonly db: Database,
  ) {
    this.limiter = new RateLimiter(config.get('PSN_MIN_INTERVAL_MS', { infer: true }));
  }

  private call<T>(fn: () => Promise<T>): Promise<T> {
    return this.limiter.schedule(fn);
  }

  // ---------------------------------------------------------------- autenticação

  /** Troca o NPSSO por tokens. O NPSSO não é guardado em lugar nenhum. */
  async exchangeNpsso(npsso: string): Promise<AuthTokensResponse> {
    try {
      const code = await this.call(() => exchangeNpssoForAccessCode(npsso));
      return await this.call(() => exchangeAccessCodeForAuthTokens(code));
    } catch (err) {
      this.log.warn(`Falha ao trocar NPSSO: ${(err as Error).message}`);
      throw new UnauthorizedException('NPSSO inválido ou expirado. Gere um novo e tente de novo.');
    }
  }

  async saveCredentials(userId: string, tokens: AuthTokensResponse) {
    const now = Date.now();
    const row = {
      userId,
      accessTokenEnc: this.crypto.encrypt(tokens.accessToken),
      accessExpiresAt: new Date(now + tokens.expiresIn * 1000),
      refreshTokenEnc: this.crypto.encrypt(tokens.refreshToken),
      refreshExpiresAt: new Date(now + tokens.refreshTokenExpiresIn * 1000),
      updatedAt: new Date(),
    };
    await this.db
      .insert(psnCredentials)
      .values(row)
      .onConflictDoUpdate({ target: psnCredentials.userId, set: row });
  }

  /** Token válido para consultar dados do usuário: o dele (linked) ou o da conta de serviço (public). */
  async authFor(user: Pick<User, 'id' | 'mode'>): Promise<AuthorizationPayload> {
    if (user.mode === 'public') return this.serviceAuthorization();

    const cred = await this.db.query.psnCredentials.findFirst({ where: eq(psnCredentials.userId, user.id) });
    if (!cred) throw new UnauthorizedException('Conta não vinculada. Vincule de novo com um NPSSO.');

    if (cred.accessExpiresAt.getTime() - SKEW_MS > Date.now()) {
      return { accessToken: this.crypto.decrypt(cred.accessTokenEnc) };
    }
    if (cred.refreshExpiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException('O vínculo com a PSN expirou. Gere um novo NPSSO para vincular de novo.');
    }
    const tokens = await this.call(() => exchangeRefreshTokenForAuthTokens(this.crypto.decrypt(cred.refreshTokenEnc)));
    await this.saveCredentials(user.id, tokens);
    return { accessToken: tokens.accessToken };
  }

  private async serviceAuthorization(): Promise<AuthorizationPayload> {
    const npsso = this.config.get('PSN_SERVICE_NPSSO', { infer: true });
    if (!npsso) {
      throw new ServiceUnavailableException(
        'O modo "só PSN ID" está desligado: configure PSN_SERVICE_NPSSO no servidor.',
      );
    }
    const now = Date.now();
    if (this.serviceAuth && this.serviceAuth.accessExp - SKEW_MS > now) {
      return { accessToken: this.serviceAuth.tokens.accessToken };
    }
    let tokens: AuthTokensResponse;
    if (this.serviceAuth && this.serviceAuth.refreshExp > now) {
      tokens = await this.call(() => exchangeRefreshTokenForAuthTokens(this.serviceAuth!.tokens.refreshToken));
    } else {
      tokens = await this.exchangeNpsso(npsso);
    }
    this.serviceAuth = {
      tokens,
      accessExp: now + tokens.expiresIn * 1000,
      refreshExp: now + tokens.refreshTokenExpiresIn * 1000,
    };
    return { accessToken: tokens.accessToken };
  }

  // ---------------------------------------------------------------- identidade

  /** Descobre a identidade de quem acabou de vincular a conta. */
  async identityFromTokens(tokens: AuthTokensResponse): Promise<PsnIdentity> {
    const auth = { accessToken: tokens.accessToken };
    // O perfil legado aceita "me" e já devolve accountId, onlineId e avatar.
    // (O endpoint novo, getProfileFromAccountId, não aceita "me": responde "Bad Request (path: accountId)".)
    try {
      const { profile } = await this.call(() => getProfileFromUserName(auth, 'me'));
      if (profile?.accountId) {
        return {
          accountId: profile.accountId,
          onlineId: profile.onlineId,
          avatarUrl: pickAvatar(profile.avatarUrls?.map((a) => ({ size: a.size, url: a.avatarUrl }))),
        };
      }
    } catch (err) {
      this.log.warn(`Perfil legado indisponível: ${(err as Error).message}`);
    }
    // Plano B: o accountId no id_token.
    const accountId = accountIdFromIdToken(tokens.idToken);
    if (!accountId) throw new UnauthorizedException('Não foi possível identificar a conta PSN.');
    const profile = await this.call(() => getProfileFromAccountId(auth, accountId));
    return { accountId, onlineId: profile.onlineId, avatarUrl: pickAvatar(profile.avatars) };
  }

  /** Procura uma conta pelo PSN ID usando a conta de serviço. */
  async findByOnlineId(onlineId: string): Promise<PsnIdentity | null> {
    const auth = await this.serviceAuthorization();
    const res = await this.call(() => makeUniversalSearch(auth, onlineId, 'SocialAllAccounts'));
    const hit = res.domainResponses[0]?.results.find(
      (r) => r.socialMetadata.onlineId.toLowerCase() === onlineId.toLowerCase(),
    );
    if (!hit) return null;
    return {
      accountId: hit.socialMetadata.accountId,
      onlineId: hit.socialMetadata.onlineId,
      avatarUrl: hit.socialMetadata.avatarUrl || null,
    };
  }

  // ---------------------------------------------------------------- dados

  async allTrophyTitles(auth: AuthorizationPayload, accountId: string) {
    const out = [];
    let offset = 0;
    for (;;) {
      const page = await this.call(() => getUserTitles(auth, accountId, { limit: 800, offset }));
      out.push(...page.trophyTitles);
      if (page.nextOffset === undefined || page.nextOffset <= offset) break;
      offset = page.nextOffset;
    }
    return out;
  }

  async allPlayedGames(auth: AuthorizationPayload, accountId: string) {
    const out = [];
    let offset = 0;
    for (;;) {
      const page = await this.call(() =>
        getUserPlayedGames(auth, accountId, { limit: 200, offset, categories: 'ps4_game,ps5_native_game' }),
      );
      out.push(...page.titles);
      if (!page.nextOffset || page.nextOffset <= offset) break;
      offset = page.nextOffset;
    }
    return out;
  }

  /** Só funciona com o token do próprio usuário. */
  async allPurchasedGames(auth: AuthorizationPayload) {
    const out = [];
    const size = 100;
    for (let start = 0; ; start += size) {
      const page = await this.call(() =>
        getPurchasedGames(auth, { isActive: true, platform: ['ps4', 'ps5'], size, start, sortBy: 'ACTIVE_DATE', sortDirection: 'desc' }),
      );
      const games = page.data.purchasedTitlesRetrieve.games;
      out.push(...games);
      if (games.length < size) break;
    }
    return out;
  }

  async titleTrophies(auth: AuthorizationPayload, npCommunicationId: string, npServiceName: ServiceName) {
    const res = await this.call(() =>
      getTitleTrophies(auth, npCommunicationId, 'all', { npServiceName, headerOverrides: EN }),
    );
    return res.trophies;
  }

  async earnedTrophies(auth: AuthorizationPayload, accountId: string, npCommunicationId: string, npServiceName: ServiceName) {
    const res = await this.call(() =>
      getUserTrophiesEarnedForTitle(auth, accountId, npCommunicationId, 'all', { npServiceName }),
    );
    return res.trophies;
  }
}

/** O id_token é um JWT cujo `sub` é o accountId numérico da PSN. */
export function accountIdFromIdToken(idToken: string | undefined): string | null {
  if (!idToken) return null;
  try {
    const payload = JSON.parse(Buffer.from(idToken.split('.')[1] ?? '', 'base64url').toString('utf8'));
    const sub = payload.sub ?? payload.account_id ?? payload.accountId;
    return typeof sub === 'string' && /^\d+$/.test(sub) ? sub : null;
  } catch {
    return null;
  }
}

function pickAvatar(avatars: Array<{ size: string; url: string }> | undefined): string | null {
  if (!avatars?.length) return null;
  const order = ['xl', 'l', 'm', 's'];
  return [...avatars].sort((a, b) => order.indexOf(a.size) - order.indexOf(b.size))[0]?.url ?? null;
}
