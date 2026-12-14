/**
 * Contrato entre a API e o front. Só tipos: nada aqui roda em tempo de execução.
 */

export type GameStatus = 'ZERADO' | 'PELA_METADE' | 'NUNCA_JOGADO' | 'SEM_FINAL';

export type AccountMode = 'linked' | 'public';

export type SyncState = 'idle' | 'queued' | 'running' | 'done' | 'error';

export interface SessionUser {
  id: string;
  onlineId: string;
  avatarUrl: string | null;
  mode: AccountMode;
}

export interface SyncStatus {
  state: SyncState;
  step: string | null;
  progress: number;
  total: number;
  error: string | null;
  lastSyncAt: string | null;
}

export interface GameCard {
  titleId: string;
  name: string;
  platform: string | null;
  imageUrl: string | null;
  genres: string[];
  status: GameStatus;
  earned: number;
  defined: number;
  progress: number;
  platinum: boolean;
  owned: boolean;
  plusClaim: boolean;
  playHours: number | null;
  lastPlayedAt: string | null;
  timeToBeatHours: number | null;
  /** Nome do troféu de final, quando foi identificado. */
  storyTrophy: string | null;
  storyTrophyDetail: string | null;
  manual: boolean;
}

export interface Recommendation extends GameCard {
  score: number;
  reasons: string[];
}

export interface DashboardStats {
  finishedTotal: number;
  platinums: number;
  library: Record<GameStatus, number>;
  libraryTotal: number;
  plusShareOfNeverPlayed: number;
}

export interface Dashboard {
  user: SessionUser;
  sync: SyncStatus;
  stats: DashboardStats;
  finish: Recommendation[];
  start: Recommendation[];
  hall: GameCard[];
  library: GameCard[];
}
