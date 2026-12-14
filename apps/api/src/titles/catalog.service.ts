import { Injectable } from '@nestjs/common';
import { and, eq, inArray } from 'drizzle-orm';
import { normalizeName } from '../common/text';
import { InjectDb, type Database } from '../db/db.module';
import { titleProductIds, titles, titleTrophies, userTitles, type UserTitle } from '../db/schema';

export interface TitleUpsert {
  key: string;
  name: string;
  npCommunicationId?: string | null;
  npServiceName?: 'trophy' | 'trophy2' | null;
  trophySetVersion?: string | null;
  platform?: string | null;
  iconUrl?: string | null;
}

type UserTitlePatch = Partial<Omit<UserTitle, 'userId' | 'titleId'>>;

/** Acesso ao catálogo compartilhado e à relação usuário × jogo. */
@Injectable()
export class CatalogService {
  constructor(@InjectDb() private readonly db: Database) {}

  async upsertTitle(t: TitleUpsert): Promise<string> {
    const values = {
      key: t.key,
      name: t.name,
      normalizedName: normalizeName(t.name),
      npCommunicationId: t.npCommunicationId ?? null,
      npServiceName: t.npServiceName ?? null,
      trophySetVersion: t.trophySetVersion ?? null,
      platform: t.platform ?? null,
      iconUrl: t.iconUrl ?? null,
    };
    // Não sobrescreve campos que vieram de outra fonte com null.
    const set: Record<string, unknown> = { name: values.name, normalizedName: values.normalizedName };
    for (const k of ['npCommunicationId', 'npServiceName', 'platform', 'iconUrl'] as const) {
      if (values[k]) set[k] = values[k];
    }
    if (values.trophySetVersion) set.trophySetVersion = values.trophySetVersion;
    const [row] = await this.db
      .insert(titles)
      .values(values)
      .onConflictDoUpdate({ target: titles.key, set })
      .returning({ id: titles.id });
    return row!.id;
  }

  async linkProductId(npTitleId: string, titleId: string) {
    await this.db
      .insert(titleProductIds)
      .values({ npTitleId, titleId })
      .onConflictDoUpdate({ target: titleProductIds.npTitleId, set: { titleId } });
  }

  async titleIdByProduct(npTitleIds: string[]): Promise<string | null> {
    if (!npTitleIds.length) return null;
    const row = await this.db.query.titleProductIds.findFirst({ where: inArray(titleProductIds.npTitleId, npTitleIds) });
    return row?.titleId ?? null;
  }

  async upsertUserTitle(userId: string, titleId: string, patch: UserTitlePatch) {
    await this.db
      .insert(userTitles)
      .values({ userId, titleId, ...patch, updatedAt: new Date() })
      .onConflictDoUpdate({ target: [userTitles.userId, userTitles.titleId], set: { ...patch, updatedAt: new Date() } });
  }

  async userTitlesWithTitle(userId: string) {
    return this.db.query.userTitles.findMany({ where: eq(userTitles.userId, userId), with: { title: true } });
  }

  async saveTrophies(
    titleId: string,
    defs: Array<{ trophyId: number; groupId: string; name: string; detail: string; type: 'bronze' | 'silver' | 'gold' | 'platinum'; hidden: boolean; isStory: boolean }>,
    storyRule: string,
  ) {
    await this.db.transaction(async (tx) => {
      await tx.delete(titleTrophies).where(eq(titleTrophies.titleId, titleId));
      if (defs.length) await tx.insert(titleTrophies).values(defs.map((d) => ({ ...d, titleId })));
      await tx.update(titles).set({ trophiesFetchedAt: new Date(), storyRule }).where(eq(titles.id, titleId));
    });
  }

  async storyTrophies(titleId: string) {
    return this.db.query.titleTrophies.findMany({
      where: and(eq(titleTrophies.titleId, titleId), eq(titleTrophies.isStory, true)),
    });
  }
}
