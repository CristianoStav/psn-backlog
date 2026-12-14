import { Injectable, Logger } from '@nestjs/common';
import { and, eq, isNull, lt, or } from 'drizzle-orm';
import type { AuthorizationPayload } from 'psn-api';
import { computeStatus } from '../backlog/status';
import { detectStoryTrophies } from '../backlog/story-detector';
import { isNotAGame, isoDurationToMinutes, normalizeName } from '../common/text';
import { InjectDb, type Database } from '../db/db.module';
import { storyOverrides, titles, userTitles, users, type User } from '../db/schema';
import { PsnService } from '../psn/psn.service';
import { CatalogService } from '../titles/catalog.service';
import { IgdbService } from '../titles/igdb.service';

export const SYNC_STEPS = ['Troféus', 'Tempo de jogo', 'Biblioteca', 'Listas de troféus', 'Troféus de final', 'Capas e gêneros', 'Status'] as const;

/** Margem para terminar a chamada em andamento depois do prazo. */
const LEASE_SLACK_MS = 60_000;

/**
 * Sincroniza um usuário em etapas que podem ser retomadas.
 * - Com worker (BullMQ): roda tudo de uma vez, sem prazo.
 * - Sem worker (Vercel, modo inline): cada requisição avança até o prazo e salva onde parou.
 * Listas de troféus ficam em cache no catálogo e são reaproveitadas por todos os usuários.
 */
@Injectable()
export class SyncRunner {
  private readonly log = new Logger(SyncRunner.name);

  constructor(
    @InjectDb() private readonly db: Database,
    private readonly psn: PsnService,
    private readonly catalog: CatalogService,
    private readonly igdb: IgdbService,
  ) {}

  /** Avança a sincronização até terminar ou até o prazo. Retorna done=false se ainda falta. */
  async run(userId: string, deadline = Number.POSITIVE_INFINITY): Promise<{ done: boolean }> {
    const user = await this.claim(userId, deadline);
    if (!user) return { done: false };

    try {
      const auth = await this.psn.authFor(user);
      const accountId = user.mode === 'linked' ? 'me' : user.psnAccountId;

      for (let stage = user.syncStage; stage < SYNC_STEPS.length; stage++) {
        if (Date.now() > deadline) return await this.pause(user.id, stage);
        await this.db
          .update(users)
          .set({ syncStep: SYNC_STEPS[stage], syncProgress: stage, syncTotal: SYNC_STEPS.length, syncStage: stage })
          .where(eq(users.id, user.id));
        this.log.log(`${user.onlineId}: iniciando etapa "${SYNC_STEPS[stage]}" (${stage + 1}/${SYNC_STEPS.length})`);
        const finished = await this.runStage(stage, user, auth, accountId, deadline);
        this.log.log(`${user.onlineId}: etapa "${SYNC_STEPS[stage]}" ${finished ? 'concluída' : 'pausada (prazo do passo esgotado)'}`);
        if (!finished) return await this.pause(user.id, stage);
      }

      await this.db
        .update(users)
        .set({ syncState: 'done', syncStep: null, syncStage: 0, syncLeaseUntil: null, lastSyncAt: new Date(), syncProgress: 0, syncTotal: 0 })
        .where(eq(users.id, user.id));
      return { done: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.log.error(`Sync de ${user.onlineId} falhou: ${message}`);
      await this.db
        .update(users)
        .set({ syncState: 'error', syncError: message.slice(0, 500), syncStage: 0, syncLeaseUntil: null })
        .where(eq(users.id, user.id));
      throw err;
    }
  }

  /** Pega a trava do usuário. Só sincroniza quem está na fila ou rodando e sem trava ativa. */
  private async claim(userId: string, deadline: number): Promise<User | null> {
    const until = Number.isFinite(deadline) ? new Date(deadline + LEASE_SLACK_MS) : new Date(Date.now() + 6 * 3_600_000);
    const [user] = await this.db
      .update(users)
      .set({ syncState: 'running', syncLeaseUntil: until })
      .where(
        and(
          eq(users.id, userId),
          or(eq(users.syncState, 'queued'), eq(users.syncState, 'running')),
          or(isNull(users.syncLeaseUntil), lt(users.syncLeaseUntil, new Date())),
        ),
      )
      .returning();
    return user ?? null;
  }

  private async pause(userId: string, stage: number) {
    await this.db.update(users).set({ syncStage: stage, syncLeaseUntil: null }).where(eq(users.id, userId));
    return { done: false };
  }

  private async runStage(stage: number, user: User, auth: AuthorizationPayload, accountId: string, deadline: number): Promise<boolean> {
    switch (stage) {
      case 0:
        await this.syncTrophyTitles(user, auth, accountId);
        return true;
      case 1:
        await this.syncPlayedGames(user, auth, accountId);
        return true;
      case 2:
        if (user.mode === 'linked') await this.syncPurchases(user, auth);
        return true;
      case 3:
        return this.fetchTrophyLists(user, auth, deadline);
      case 4:
        return this.checkStoryEarned(user, auth, accountId, deadline);
      case 5:
        return this.enrich(user, deadline);
      default:
        await this.recomputeStatuses(user.id);
        return true;
    }
  }

  // ------------------------------------------------------------------ passos

  private async syncTrophyTitles(user: User, auth: AuthorizationPayload, accountId: string) {
    const list = await this.psn.allTrophyTitles(auth, accountId);
    for (const t of list) {
      const titleId = await this.catalog.upsertTitle({
        key: t.npCommunicationId,
        name: t.trophyTitleName,
        npCommunicationId: t.npCommunicationId,
        npServiceName: t.npServiceName,
        trophySetVersion: t.trophySetVersion,
        platform: t.trophyTitlePlatform,
        iconUrl: t.trophyTitleIconUrl,
      });
      const e = t.earnedTrophies;
      const d = t.definedTrophies;
      await this.catalog.upsertUserTitle(user.id, titleId, {
        hasTrophyList: true,
        earnedCount: e.bronze + e.silver + e.gold + e.platinum,
        definedCount: d.bronze + d.silver + d.gold + d.platinum,
        progress: t.progress,
        platinumEarned: e.platinum > 0,
        lastTrophyAt: t.lastUpdatedDateTime ? new Date(t.lastUpdatedDateTime) : null,
      });
    }
  }

  private async syncPlayedGames(user: User, auth: AuthorizationPayload, accountId: string) {
    let played;
    try {
      played = await this.psn.allPlayedGames(auth, accountId);
    } catch (err) {
      // Perfil com histórico privado: seguimos só com troféus.
      this.log.warn(`Sem histórico de jogo para ${user.onlineId}: ${(err as Error).message}`);
      return;
    }
    const byName = await this.nameIndex(user.id);
    for (const g of played) {
      const productIds = [g.titleId, ...(g.concept?.titleIds ?? [])];
      const titleId =
        (await this.catalog.titleIdByProduct(productIds)) ??
        byName.get(normalizeName(g.name)) ??
        (await this.catalog.upsertTitle({ key: `concept:${g.concept?.id ?? g.titleId}`, name: g.name, platform: platformOf(g.category) }));
      await this.catalog.linkProductId(g.titleId, titleId);
      const cover = g.concept?.media?.images?.find((i) => i.type === 'MASTER')?.url ?? g.imageUrl;
      await this.catalog.upsertUserTitle(user.id, titleId, {
        playMinutes: isoDurationToMinutes(g.playDuration),
        lastPlayedAt: g.lastPlayedDateTime ? new Date(g.lastPlayedDateTime) : null,
        playImageUrl: cover ?? null,
      });
    }
  }

  private async syncPurchases(user: User, auth: AuthorizationPayload) {
    const games = await this.psn.allPurchasedGames(auth);
    const byName = await this.nameIndex(user.id);
    for (const g of games) {
      if (isNotAGame(g.name)) continue;
      const titleId =
        (await this.catalog.titleIdByProduct([g.titleId])) ??
        byName.get(normalizeName(g.name)) ??
        (await this.catalog.upsertTitle({ key: g.conceptId ? `concept:${g.conceptId}` : `title:${g.titleId}`, name: g.name, platform: g.platform }));
      await this.catalog.linkProductId(g.titleId, titleId);
      byName.set(normalizeName(g.name), titleId);
      await this.catalog.upsertUserTitle(user.id, titleId, {
        owned: true,
        plusClaim: g.membership === 'PS_PLUS',
        ownedImageUrl: g.image?.url ?? null,
      });
    }
  }

  /** Baixa (uma vez por jogo, para todo mundo) a lista de troféus e marca o troféu de final. */
  private async fetchTrophyLists(user: User, auth: AuthorizationPayload, deadline: number): Promise<boolean> {
    const rows = await this.catalog.userTitlesWithTitle(user.id);
    const todo = rows.filter(
      (r) => r.hasTrophyList && r.earnedCount > 0 && !r.platinumEarned && r.title.npCommunicationId && !r.title.trophiesFetchedAt,
    );
    this.log.log(`${user.onlineId}: ${todo.length} jogo(s) sem lista de troféus baixada`);
    for (const [i, r] of todo.entries()) {
      if (Date.now() > deadline) return false;
      await this.db.update(users).set({ syncStep: `Listas de troféus (${i + 1}/${todo.length})` }).where(eq(users.id, user.id));
      if (i % 10 === 0) this.log.log(`${user.onlineId}: listas de troféus ${i + 1}/${todo.length}`);
      const t = r.title;
      const defs = await this.psn.titleTrophies(auth, t.npCommunicationId!, t.npServiceName ?? 'trophy');
      const override = await this.db.query.storyOverrides.findFirst({ where: eq(storyOverrides.npCommunicationId, t.npCommunicationId!) });
      const detection = detectStoryTrophies(
        defs.map((d) => ({ trophyId: d.trophyId, name: d.trophyName ?? '', detail: d.trophyDetail ?? '', type: d.trophyType, groupId: d.trophyGroupId })),
        override ? override.trophyIds : undefined,
      );
      const story = new Set(detection.trophyIds);
      await this.catalog.saveTrophies(
        t.id,
        defs.map((d) => ({
          trophyId: d.trophyId,
          groupId: d.trophyGroupId ?? 'default',
          name: d.trophyName ?? '',
          detail: d.trophyDetail ?? '',
          type: d.trophyType,
          hidden: !!d.trophyHidden,
          isStory: story.has(d.trophyId),
        })),
        detection.rule,
      );
    }
    return true;
  }

  /** Confere se o usuário tem algum troféu de final. Só refaz quando ganhou troféu novo no jogo. */
  private async checkStoryEarned(user: User, auth: AuthorizationPayload, accountId: string, deadline: number): Promise<boolean> {
    const rows = await this.catalog.userTitlesWithTitle(user.id);
    const todo = rows.filter(
      (r) =>
        r.hasTrophyList &&
        r.earnedCount > 0 &&
        !r.platinumEarned &&
        r.title.npCommunicationId &&
        r.title.storyRule &&
        r.title.storyRule !== 'none' &&
        (!r.trophiesCheckedAt || (r.lastTrophyAt && r.lastTrophyAt > r.trophiesCheckedAt)),
    );
    this.log.log(`${user.onlineId}: ${todo.length} jogo(s) para checar troféu de final`);
    for (const [i, r] of todo.entries()) {
      if (Date.now() > deadline) return false;
      await this.db.update(users).set({ syncStep: `Troféus de final (${i + 1}/${todo.length})` }).where(eq(users.id, user.id));
      if (i % 10 === 0) this.log.log(`${user.onlineId}: troféus de final ${i + 1}/${todo.length}`);
      const story = await this.catalog.storyTrophies(r.titleId);
      const ids = new Set(story.map((s) => s.trophyId));
      const earned = await this.psn.earnedTrophies(auth, accountId, r.title.npCommunicationId!, r.title.npServiceName ?? 'trophy');
      const hit = earned.find((e) => e.earned && ids.has(e.trophyId));
      await this.catalog.upsertUserTitle(user.id, r.titleId, {
        storyEarned: !!hit,
        storyEarnedTrophyId: hit?.trophyId ?? null,
        trophiesCheckedAt: new Date(),
      });
    }
    return true;
  }

  private async enrich(user: User, deadline: number): Promise<boolean> {
    if (!this.igdb.enabled) return true;
    const rows = await this.catalog.userTitlesWithTitle(user.id);
    const todo = rows.filter((r) => !r.title.igdbFetchedAt && (r.owned || r.earnedCount > 0 || (r.playMinutes ?? 0) > 0));
    for (const r of todo) {
      if (Date.now() > deadline) return false;
      try {
        const info = await this.igdb.lookup(r.title.name);
        await this.db
          .update(titles)
          .set({
            igdbFetchedAt: new Date(),
            ...(info && {
              igdbId: info.igdbId,
              coverUrl: info.coverUrl,
              genres: info.genres,
              franchise: info.franchise,
              timeToBeatHours: info.timeToBeatHours,
            }),
          })
          .where(eq(titles.id, r.titleId));
      } catch (err) {
        this.log.warn(`IGDB falhou para ${r.title.name}: ${(err as Error).message}`);
      }
    }
    return true;
  }

  async recomputeStatuses(userId: string) {
    const rows = await this.catalog.userTitlesWithTitle(userId);
    for (const r of rows) {
      const status = computeStatus({
        override: r.statusOverride,
        hasTrophyList: r.hasTrophyList,
        earned: r.earnedCount,
        platinum: r.platinumEarned,
        storyEarned: r.storyEarned,
        hasStoryTrophy: !!r.title.storyRule && r.title.storyRule !== 'none',
        playMinutes: r.playMinutes,
        genres: r.title.genres,
      });
      if (status !== r.status) {
        await this.db
          .update(userTitles)
          .set({ status })
          .where(and(eq(userTitles.userId, userId), eq(userTitles.titleId, r.titleId)));
      }
    }
  }

  private async nameIndex(userId: string): Promise<Map<string, string>> {
    const rows = await this.catalog.userTitlesWithTitle(userId);
    const map = new Map<string, string>();
    // Prioriza títulos com lista de troféus, que têm o id mais estável.
    for (const r of [...rows].sort((a, b) => Number(a.hasTrophyList) - Number(b.hasTrophyList))) {
      map.set(r.title.normalizedName, r.titleId);
    }
    return map;
  }

}

function platformOf(category: string | undefined): string | null {
  if (!category) return null;
  if (category.startsWith('ps5')) return 'PS5';
  if (category.startsWith('ps4')) return 'PS4';
  return null;
}
