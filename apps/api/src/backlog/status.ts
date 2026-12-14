import type { GameStatus } from '@psn-backlog/shared';

/** Gêneros do IGDB em que "zerar" não se aplica. */
const STORYLESS_GENRES = new Set(['Sport', 'Racing', 'Fighting', 'MOBA', 'Card & Board Game', 'Pinball', 'Quiz/Trivia', 'Simulator']);

export interface StatusInput {
  override: GameStatus | null;
  hasTrophyList: boolean;
  earned: number;
  platinum: boolean;
  /** null = ainda não verificado. */
  storyEarned: boolean | null;
  /** O jogo tem troféu de final identificado. */
  hasStoryTrophy: boolean;
  playMinutes: number | null;
  genres: string[];
}

/** Abaixo disso de tempo de jogo, sem troféus, conta como nunca jogado (abriu e fechou). */
const MIN_PLAY_MINUTES = 30;

export function computeStatus(i: StatusInput): GameStatus {
  if (i.override) return i.override;

  const played = i.earned > 0 || (i.playMinutes ?? 0) >= MIN_PLAY_MINUTES;
  if (!played) return 'NUNCA_JOGADO';

  if (i.platinum || i.storyEarned === true) return 'ZERADO';
  if (i.hasStoryTrophy) return 'PELA_METADE';

  const storyless = i.genres.length > 0 && i.genres.every((g) => STORYLESS_GENRES.has(g));
  if (storyless) return 'SEM_FINAL';

  // Jogou mas sem lista de troféus conhecida, ou a lista não tem troféu de final.
  return i.hasTrophyList ? 'SEM_FINAL' : 'PELA_METADE';
}
