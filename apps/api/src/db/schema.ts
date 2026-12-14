import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

/**
 * Um usuário do app é uma conta PSN em um modo:
 * - linked: vinculou a conta com NPSSO (vê biblioteca comprada e tempo de jogo)
 * - public: entrou só com o PSN ID (vê troféus públicos)
 * A mesma conta PSN pode existir nos dois modos; uma sessão pública nunca enxerga dados do modo linked.
 */
export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    psnAccountId: text('psn_account_id').notNull(),
    onlineId: text('online_id').notNull(),
    avatarUrl: text('avatar_url'),
    mode: text('mode', { enum: ['linked', 'public'] }).notNull(),
    syncState: text('sync_state', { enum: ['idle', 'queued', 'running', 'done', 'error'] })
      .notNull()
      .default('idle'),
    syncStep: text('sync_step'),
    syncProgress: integer('sync_progress').notNull().default(0),
    syncTotal: integer('sync_total').notNull().default(0),
    syncError: text('sync_error'),
    /** Próxima etapa da sincronização; permite retomar em várias requisições (modo inline). */
    syncStage: integer('sync_stage').notNull().default(0),
    /** Trava para só uma requisição/worker sincronizar o usuário por vez. */
    syncLeaseUntil: timestamp('sync_lease_until', { withTimezone: true }),
    lastSyncAt: timestamp('last_sync_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('users_account_mode_uq').on(t.psnAccountId, t.mode)],
);

/** Tokens da Sony, sempre criptografados (AES-256-GCM). O NPSSO nunca é guardado. */
export const psnCredentials = pgTable('psn_credentials', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  accessTokenEnc: text('access_token_enc').notNull(),
  accessExpiresAt: timestamp('access_expires_at', { withTimezone: true }).notNull(),
  refreshTokenEnc: text('refresh_token_enc').notNull(),
  refreshExpiresAt: timestamp('refresh_expires_at', { withTimezone: true }).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Catálogo compartilhado entre usuários. `key` é o npCommunicationId quando o jogo tem lista de
 * troféus; para jogos da biblioteca sem lista conhecida usamos `concept:<id>` ou `title:<id>`.
 */
export const titles = pgTable(
  'titles',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    key: text('key').notNull(),
    npCommunicationId: text('np_communication_id'),
    npServiceName: text('np_service_name', { enum: ['trophy', 'trophy2'] }),
    trophySetVersion: text('trophy_set_version'),
    name: text('name').notNull(),
    normalizedName: text('normalized_name').notNull(),
    platform: text('platform'),
    iconUrl: text('icon_url'),
    coverUrl: text('cover_url'),
    genres: text('genres')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    franchise: text('franchise'),
    igdbId: integer('igdb_id'),
    timeToBeatHours: integer('time_to_beat_hours'),
    trophiesFetchedAt: timestamp('trophies_fetched_at', { withTimezone: true }),
    igdbFetchedAt: timestamp('igdb_fetched_at', { withTimezone: true }),
    /** Regra do detector que marcou o troféu de final (ou 'none'). */
    storyRule: text('story_rule'),
  },
  (t) => [uniqueIndex('titles_key_uq').on(t.key), index('titles_normalized_name_idx').on(t.normalizedName)],
);

/** Mapeia IDs de produto (CUSA…, PPSA…) para o catálogo. */
export const titleProductIds = pgTable('title_product_ids', {
  npTitleId: text('np_title_id').primaryKey(),
  titleId: uuid('title_id')
    .notNull()
    .references(() => titles.id, { onDelete: 'cascade' }),
});

export const titleTrophies = pgTable(
  'title_trophies',
  {
    titleId: uuid('title_id')
      .notNull()
      .references(() => titles.id, { onDelete: 'cascade' }),
    trophyId: integer('trophy_id').notNull(),
    groupId: text('group_id').notNull().default('default'),
    name: text('name').notNull(),
    detail: text('detail').notNull().default(''),
    type: text('type', { enum: ['bronze', 'silver', 'gold', 'platinum'] }).notNull(),
    hidden: boolean('hidden').notNull().default(false),
    isStory: boolean('is_story').notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.titleId, t.trophyId] })],
);

/** Correções curadas para jogos em que o detector erra. trophyId nulo = jogo sem troféu de final. */
export const storyOverrides = pgTable('story_overrides', {
  npCommunicationId: text('np_communication_id').primaryKey(),
  trophyIds: integer('trophy_ids').array(),
  note: text('note'),
});

export const userTitles = pgTable(
  'user_titles',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    titleId: uuid('title_id')
      .notNull()
      .references(() => titles.id, { onDelete: 'cascade' }),
    earnedCount: integer('earned_count').notNull().default(0),
    definedCount: integer('defined_count').notNull().default(0),
    progress: integer('progress').notNull().default(0),
    platinumEarned: boolean('platinum_earned').notNull().default(false),
    storyEarned: boolean('story_earned'),
    storyEarnedTrophyId: integer('story_earned_trophy_id'),
    lastTrophyAt: timestamp('last_trophy_at', { withTimezone: true }),
    trophiesCheckedAt: timestamp('trophies_checked_at', { withTimezone: true }),
    lastPlayedAt: timestamp('last_played_at', { withTimezone: true }),
    playMinutes: integer('play_minutes'),
    playImageUrl: text('play_image_url'),
    owned: boolean('owned').notNull().default(false),
    plusClaim: boolean('plus_claim').notNull().default(false),
    ownedImageUrl: text('owned_image_url'),
    hasTrophyList: boolean('has_trophy_list').notNull().default(false),
    status: text('status', { enum: ['ZERADO', 'PELA_METADE', 'NUNCA_JOGADO', 'SEM_FINAL'] })
      .notNull()
      .default('NUNCA_JOGADO'),
    statusOverride: text('status_override', { enum: ['ZERADO', 'PELA_METADE', 'NUNCA_JOGADO', 'SEM_FINAL'] }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.titleId] }), index('user_titles_status_idx').on(t.userId, t.status)],
);

export const usersRelations = relations(users, ({ one, many }) => ({
  credentials: one(psnCredentials, { fields: [users.id], references: [psnCredentials.userId] }),
  titles: many(userTitles),
}));

export const userTitlesRelations = relations(userTitles, ({ one }) => ({
  user: one(users, { fields: [userTitles.userId], references: [users.id] }),
  title: one(titles, { fields: [userTitles.titleId], references: [titles.id] }),
}));

export const titlesRelations = relations(titles, ({ many }) => ({
  trophies: many(titleTrophies),
  owners: many(userTitles),
}));

export const titleTrophiesRelations = relations(titleTrophies, ({ one }) => ({
  title: one(titles, { fields: [titleTrophies.titleId], references: [titles.id] }),
}));

export type User = typeof users.$inferSelect;
export type Title = typeof titles.$inferSelect;
export type UserTitle = typeof userTitles.$inferSelect;
export type TitleTrophy = typeof titleTrophies.$inferSelect;
