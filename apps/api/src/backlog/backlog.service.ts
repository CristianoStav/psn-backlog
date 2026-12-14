import { Injectable, NotFoundException } from '@nestjs/common';
import type { Dashboard, GameCard, GameStatus } from '@psn-backlog/shared';
import { and, eq } from 'drizzle-orm';
import { InjectDb, type Database } from '../db/db.module';
import { titleTrophies, userTitles, type Title, type User, type UserTitle } from '../db/schema';
import { recommend, type RecInput } from '../recommendations/recommender';
import { SyncService } from '../sync/sync.service';
import { computeStatus } from './status';

type Row = UserTitle & { title: Title };

@Injectable()
export class BacklogService {
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly sync: SyncService,
  ) {}

  async dashboard(user: User): Promise<Dashboard> {
    const rows = (await this.db.query.userTitles.findMany({
      where: eq(userTitles.userId, user.id),
      with: { title: true },
    })) as Row[];
    const story = await this.storyNames(user.id);
    const cards = rows.map((r) => toCard(r, story.get(r.titleId)));
    const byId = new Map(rows.map((r) => [r.titleId, r]));

    // Biblioteca = o que a pessoa tem (comprado/resgatado) ou já jogou.
    const library = cards.filter((c) => c.owned || c.earned > 0 || (c.playHours ?? 0) > 0);
    const count: Record<GameStatus, number> = { ZERADO: 0, PELA_METADE: 0, NUNCA_JOGADO: 0, SEM_FINAL: 0 };
    for (const c of library) count[c.status]++;
    const never = library.filter((c) => c.status === 'NUNCA_JOGADO');

    const recInput: RecInput[] = library.map((c) => ({ ...c, franchise: byId.get(c.titleId)?.title.franchise ?? null }));
    const { finish, start } = recommend(recInput);

    const hall = cards
      .filter((c) => c.status === 'ZERADO')
      .sort((a, b) => (b.lastPlayedAt ?? '').localeCompare(a.lastPlayedAt ?? ''));

    return {
      user: { id: user.id, onlineId: user.onlineId, avatarUrl: user.avatarUrl, mode: user.mode },
      sync: this.sync.toStatus(user),
      stats: {
        finishedTotal: cards.filter((c) => c.status === 'ZERADO').length,
        platinums: cards.filter((c) => c.platinum).length,
        library: count,
        libraryTotal: library.length,
        plusShareOfNeverPlayed: never.length ? Math.round((never.filter((c) => c.plusClaim).length / never.length) * 100) : 0,
      },
      finish,
      start,
      hall,
      library: library.sort((a, b) => a.name.localeCompare(b.name)),
    };
  }

  /** Correção manual de status. null volta para o status automático. */
  async setOverride(user: User, titleId: string, status: GameStatus | null) {
    const row = (await this.db.query.userTitles.findFirst({
      where: and(eq(userTitles.userId, user.id), eq(userTitles.titleId, titleId)),
      with: { title: true },
    })) as Row | undefined;
    if (!row) throw new NotFoundException('Jogo não encontrado na sua biblioteca.');
    const auto = computeStatus({
      override: status,
      hasTrophyList: row.hasTrophyList,
      earned: row.earnedCount,
      platinum: row.platinumEarned,
      storyEarned: row.storyEarned,
      hasStoryTrophy: !!row.title.storyRule && row.title.storyRule !== 'none',
      playMinutes: row.playMinutes,
      genres: row.title.genres,
    });
    await this.db
      .update(userTitles)
      .set({ statusOverride: status, status: auto, updatedAt: new Date() })
      .where(and(eq(userTitles.userId, user.id), eq(userTitles.titleId, titleId)));
    return { titleId, status: auto, manual: status !== null };
  }

  /**
   * Nome do troféu que importa para cada jogo: o de final conquistado (zerados)
   * ou o primeiro de final ainda pendente (pela metade).
   */
  private async storyNames(userId: string): Promise<Map<string, { name: string; detail: string }>> {
    const rows = await this.db
      .select({
        titleId: titleTrophies.titleId,
        trophyId: titleTrophies.trophyId,
        name: titleTrophies.name,
        detail: titleTrophies.detail,
        earnedId: userTitles.storyEarnedTrophyId,
      })
      .from(titleTrophies)
      .innerJoin(userTitles, and(eq(userTitles.titleId, titleTrophies.titleId), eq(userTitles.userId, userId)))
      .where(eq(titleTrophies.isStory, true));
    const map = new Map<string, { name: string; detail: string }>();
    for (const r of rows) {
      const current = map.get(r.titleId);
      if (r.earnedId === r.trophyId || !current) map.set(r.titleId, { name: r.name, detail: r.detail });
    }
    return map;
  }
}

export function toCard(r: Row, story?: { name: string; detail: string }): GameCard {
  const t = r.title;
  return {
    titleId: r.titleId,
    name: t.name,
    platform: t.platform,
    imageUrl: t.coverUrl ?? r.playImageUrl ?? r.ownedImageUrl ?? t.iconUrl,
    genres: t.genres.map(genrePt),
    status: r.status,
    earned: r.earnedCount,
    defined: r.definedCount,
    progress: r.progress,
    platinum: r.platinumEarned,
    owned: r.owned,
    plusClaim: r.plusClaim,
    playHours: r.playMinutes !== null ? Math.round((r.playMinutes / 60) * 10) / 10 : null,
    lastPlayedAt: (r.lastPlayedAt ?? r.lastTrophyAt)?.toISOString() ?? null,
    timeToBeatHours: t.timeToBeatHours,
    storyTrophy: story?.name ?? null,
    storyTrophyDetail: story?.detail ?? null,
    manual: r.statusOverride !== null,
  };
}

const GENRE_PT: Record<string, string> = {
  Adventure: 'Aventura',
  Shooter: 'Tiro',
  Platform: 'Plataforma',
  Racing: 'Corrida',
  Sport: 'Esporte',
  Fighting: 'Luta',
  Strategy: 'Estratégia',
  Simulator: 'Simulação',
  Music: 'Música',
  Tactical: 'Tático',
  Puzzle: 'Quebra-cabeça',
  'Hack and slash': 'Hack and slash',
  Indie: 'Indie',
  Arcade: 'Arcade',
  RPG: 'RPG',
};

export function genrePt(genre: string): string {
  return GENRE_PT[genre] ?? genre;
}
