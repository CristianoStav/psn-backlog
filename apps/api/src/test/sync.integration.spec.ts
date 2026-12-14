/**
 * Integração com Postgres de verdade (PGlite, em memória): migrações + sync completo com a API da
 * Sony simulada + dashboard. Usa dados no formato que a psn-api devolve.
 */
import { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { BacklogService } from '../backlog/backlog.service';
import type { Database } from '../db/db.module';
import * as schema from '../db/schema';
import { SyncRunner } from '../sync/sync.runner';
import { CatalogService } from '../titles/catalog.service';

const counts = (b: number, s = 0, g = 0, p: 0 | 1 = 0) => ({ bronze: b, silver: s, gold: g, platinum: p });

const fakePsn = {
  authFor: async () => ({ accessToken: 'x' }),
  allTrophyTitles: async () => [
    { npServiceName: 'trophy2', npCommunicationId: 'NPWR_ER', trophySetVersion: '01.00', trophyTitleName: 'ELDEN RING', trophyTitleIconUrl: 'https://img/er.png', trophyTitlePlatform: 'PS5', hasTrophyGroups: false, definedTrophies: counts(30, 8, 3, 1), progress: 93, earnedTrophies: counts(28, 8, 3, 0), hiddenFlag: false, lastUpdatedDateTime: '2026-02-01T00:00:00Z' },
    { npServiceName: 'trophy2', npCommunicationId: 'NPWR_WU', trophySetVersion: '01.00', trophyTitleName: 'Wuchang: Fallen Feathers', trophyTitleIconUrl: 'https://img/wu.png', trophyTitlePlatform: 'PS5', hasTrophyGroups: false, definedTrophies: counts(30, 6, 3, 1), progress: 15, earnedTrophies: counts(6), hiddenFlag: false, lastUpdatedDateTime: '2026-05-22T00:00:00Z' },
    { npServiceName: 'trophy2', npCommunicationId: 'NPWR_SM2', trophySetVersion: '01.00', trophyTitleName: "Marvel's Spider-Man 2", trophyTitleIconUrl: 'https://img/sm2.png', trophyTitlePlatform: 'PS5', hasTrophyGroups: false, definedTrophies: counts(30, 10, 2, 1), progress: 97, earnedTrophies: counts(22, 17, 2, 1), hiddenFlag: false, lastUpdatedDateTime: '2026-04-11T00:00:00Z' },
  ],
  allPlayedGames: async () => [
    { titleId: 'PPSA_WU', name: 'WUCHANG: Fallen Feathers', localizedName: '', imageUrl: 'https://img/wu-cover.png', localizedImageUrl: '', category: 'ps5_native_game', service: '', playCount: 3, concept: { id: 1, titleIds: ['PPSA_WU'], name: 'Wuchang', media: { audios: [], videos: [], images: [{ url: 'https://img/wu-master.png', format: '', type: 'MASTER' }] } }, media: {}, firstPlayedDateTime: '2026-05-01T00:00:00Z', lastPlayedDateTime: '2026-05-22T00:00:00Z', playDuration: 'PT9H30M' },
  ],
  allPurchasedGames: async () => [
    { __typename: 'GameLibraryTitle', conceptId: '77', entitlementId: 'e1', image: { __typename: 'Media', url: 'https://img/liesofp.png' }, isActive: true, isDownloadable: true, isPreOrder: false, membership: 'PS_PLUS', name: 'Lies of P', platform: 'PS5', productId: 'p1', titleId: 'PPSA_LOP' },
    { __typename: 'GameLibraryTitle', conceptId: '78', entitlementId: 'e2', image: { __typename: 'Media', url: 'https://img/netflix.png' }, isActive: true, isDownloadable: true, isPreOrder: false, membership: 'NONE', name: 'Netflix', platform: 'PS4', productId: 'p2', titleId: 'CUSA_NF' },
    { __typename: 'GameLibraryTitle', conceptId: '1', entitlementId: 'e3', image: { __typename: 'Media', url: 'https://img/wu-store.png' }, isActive: true, isDownloadable: true, isPreOrder: false, membership: 'PS_PLUS', name: 'WUCHANG: Fallen Feathers', platform: 'PS5', productId: 'p3', titleId: 'PPSA_WU' },
  ],
  titleTrophies: async (_a: unknown, np: string) => {
    if (np === 'NPWR_ER') return [
      { trophyId: 0, trophyHidden: false, trophyType: 'platinum', trophyName: 'Elden Ring', trophyDetail: 'Obtained all trophies', trophyGroupId: 'default' },
      { trophyId: 1, trophyHidden: false, trophyType: 'gold', trophyName: 'Age of the Stars', trophyDetail: 'Achieved the "Age of the Stars" ending', trophyGroupId: 'default' },
      { trophyId: 2, trophyHidden: false, trophyType: 'bronze', trophyName: 'Shardbearer Godrick', trophyDetail: 'Defeated Shardbearer Godrick', trophyGroupId: 'default' },
    ];
    return [
      { trophyId: 0, trophyHidden: false, trophyType: 'platinum', trophyName: 'Wuchang', trophyDetail: 'All trophies', trophyGroupId: 'default' },
      { trophyId: 5, trophyHidden: false, trophyType: 'gold', trophyName: "Dream's Sweet Deceit", trophyDetail: 'Achieve the "Dream\'s Sweet Deceit" ending', trophyGroupId: 'default' },
    ];
  },
  earnedTrophies: async (_a: unknown, _acc: string, np: string) =>
    np === 'NPWR_ER'
      ? [{ trophyId: 1, earned: true, trophyHidden: false, trophyType: 'gold' }, { trophyId: 2, earned: true, trophyHidden: false, trophyType: 'bronze' }]
      : [{ trophyId: 5, earned: false, trophyHidden: false, trophyType: 'gold' }],
};

const noIgdb = { enabled: false, lookup: async () => null };
const fakeSync = { toStatus: () => ({ state: 'done', step: null, progress: 0, total: 0, error: null, lastSyncAt: null }) };

describe('sync + dashboard (PGlite)', () => {
  let db: Database;
  let userId: string;

  beforeAll(async () => {
    const client = new PGlite();
    const pdb = drizzle(client, { schema });
    await migrate(pdb, { migrationsFolder: path.resolve(__dirname, '../../drizzle') });
    db = pdb as unknown as Database;
    const [u] = await db.insert(schema.users).values({ psnAccountId: '123', onlineId: 'crisgamer1', mode: 'linked' }).returning();
    userId = u!.id;
  });

  it('sincroniza e monta o dashboard', async () => {
    const catalog = new CatalogService(db);
    await db.update(schema.users).set({ syncState: 'queued' }).where(eq(schema.users.id, userId));
    expect(await new SyncRunner(db, fakePsn as never, catalog, noIgdb as never).run(userId)).toEqual({ done: true });

    const user = await db.query.users.findFirst({ where: eq(schema.users.id, userId) });
    expect(user!.syncState).toBe('done');

    const dash = await new BacklogService(db, fakeSync as never).dashboard(user!);
    const byName = Object.fromEntries(dash.library.map((c) => [c.name, c]));

    expect(byName['ELDEN RING']!.status).toBe('ZERADO');
    expect(byName['ELDEN RING']!.storyTrophy).toBe('Age of the Stars');
    expect(byName["Marvel's Spider-Man 2"]!.status).toBe('ZERADO'); // platina
    expect(byName['Wuchang: Fallen Feathers']!.status).toBe('PELA_METADE');
    expect(byName['Wuchang: Fallen Feathers']!.playHours).toBe(9.5);
    expect(byName['Wuchang: Fallen Feathers']!.owned).toBe(true); // casou compra e troféus pelo nome
    expect(byName['Lies of P']!.status).toBe('NUNCA_JOGADO');
    expect(byName['Lies of P']!.plusClaim).toBe(true);
    expect(byName['Netflix']).toBeUndefined();

    expect(dash.stats.finishedTotal).toBe(2);
    expect(dash.stats.platinums).toBe(1);
    expect(dash.finish.map((f) => f.name)).toEqual(['Wuchang: Fallen Feathers']);
    expect(dash.finish[0]!.reasons[0]).toContain("Dream's Sweet Deceit");
    expect(dash.start.map((f) => f.name)).toEqual(['Lies of P']);
    expect(dash.hall.map((h) => h.name)).toContain('ELDEN RING');
  });

  it('correção manual muda o status e pode ser desfeita', async () => {
    const service = new BacklogService(db, fakeSync as never);
    const user = (await db.query.users.findFirst({ where: eq(schema.users.id, userId) }))!;
    const lies = (await service.dashboard(user)).library.find((c) => c.name === 'Lies of P')!;
    expect((await service.setOverride(user, lies.titleId, 'ZERADO')).status).toBe('ZERADO');
    expect((await service.setOverride(user, lies.titleId, null)).status).toBe('NUNCA_JOGADO');
  });

  it('a segunda sincronização não baixa de novo listas de troféus já em cache', async () => {
    let calls = 0;
    const psn = { ...fakePsn, titleTrophies: async (...a: Parameters<typeof fakePsn.titleTrophies>) => { calls++; return fakePsn.titleTrophies(...a); } };
    await db.update(schema.users).set({ syncState: 'queued' }).where(eq(schema.users.id, userId));
    await new SyncRunner(db, psn as never, new CatalogService(db), noIgdb as never).run(userId);
    expect(calls).toBe(0);
  });

  it('modo inline: para no prazo, respeita a trava e retoma de onde parou', async () => {
    const [u] = await db.insert(schema.users).values({ psnAccountId: '456', onlineId: 'outro', mode: 'linked', syncState: 'queued' }).returning();
    const runner = new SyncRunner(db, fakePsn as never, new CatalogService(db), noIgdb as never);

    expect(await runner.run(u!.id, Date.now() - 1)).toEqual({ done: false });
    let row = await db.query.users.findFirst({ where: eq(schema.users.id, u!.id) });
    expect(row!.syncState).toBe('running');
    expect(row!.syncLeaseUntil).toBeNull();

    // Outra requisição segurando a trava: esta não faz nada.
    await db.update(schema.users).set({ syncLeaseUntil: new Date(Date.now() + 60_000) }).where(eq(schema.users.id, u!.id));
    expect(await runner.run(u!.id)).toEqual({ done: false });

    // Trava vencida: retoma e termina.
    await db.update(schema.users).set({ syncLeaseUntil: new Date(Date.now() - 1) }).where(eq(schema.users.id, u!.id));
    expect(await runner.run(u!.id)).toEqual({ done: true });
    row = await db.query.users.findFirst({ where: eq(schema.users.id, u!.id) });
    expect(row!.syncState).toBe('done');
    expect(row!.syncStage).toBe(0);
  });
});
