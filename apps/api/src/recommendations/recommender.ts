import type { GameCard, Recommendation } from '@psn-backlog/shared';

export interface RecInput extends GameCard {
  franchise: string | null;
}

export interface RecOptions {
  now?: Date;
  limit?: number;
}

const DAY = 86_400_000;

/**
 * Recomendações explicáveis: cada ponto do score vira um motivo em português.
 * - finish: jogos pela metade que combinam com o que a pessoa costuma zerar.
 * - start: jogos da biblioteca nunca jogados, pelo mesmo critério.
 */
export function recommend(games: RecInput[], opts: RecOptions = {}): { finish: Recommendation[]; start: Recommendation[] } {
  const now = opts.now ?? new Date();
  const limit = opts.limit ?? 8;
  const finished = games.filter((g) => g.status === 'ZERADO');
  const affinity = genreAffinity(games);
  const franchises = franchiseIndex(finished);

  const finish = games
    .filter((g) => g.status === 'PELA_METADE' && (g.earned > 0 || (g.playHours ?? 0) >= 1))
    .map((g) => scoreFinish(g, affinity, franchises, finished.length, now))
    .sort(byScore)
    .slice(0, limit);

  const start = games
    .filter((g) => g.status === 'NUNCA_JOGADO' && g.owned)
    .map((g) => scoreStart(g, affinity, franchises, finished.length))
    .sort(byScore)
    .slice(0, limit);

  return { finish, start };
}

interface Affinity {
  weight: Map<string, number>;
  finishedCount: Map<string, number>;
}

/** Zerados pesam 1; jogos com muitas horas pesam um pouco, mesmo sem final. */
export function genreAffinity(games: RecInput[]): Affinity {
  const weight = new Map<string, number>();
  const finishedCount = new Map<string, number>();
  for (const g of games) {
    let w = 0;
    if (g.status === 'ZERADO') w = 1;
    else if ((g.playHours ?? 0) >= 20) w = 0.5;
    else if (g.progress >= 30) w = 0.3;
    if (!w) continue;
    for (const genre of g.genres) {
      weight.set(genre, (weight.get(genre) ?? 0) + w);
      if (g.status === 'ZERADO') finishedCount.set(genre, (finishedCount.get(genre) ?? 0) + 1);
    }
  }
  const max = Math.max(1, ...weight.values());
  for (const [k, v] of weight) weight.set(k, v / max);
  return { weight, finishedCount };
}

function franchiseIndex(finished: RecInput[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const g of finished) {
    const key = seriesKey(g);
    if (key && !map.has(key)) map.set(key, g.name);
  }
  return map;
}

/** Franquia do IGDB; sem ela, as duas primeiras palavras do nome ("a plague", "kingdom hearts"). */
export function seriesKey(g: Pick<RecInput, 'franchise' | 'name'>): string | null {
  if (g.franchise) return `f:${g.franchise.toLowerCase()}`;
  const words = g.name
    .toLowerCase()
    .replace(/[™®:.,!'’-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !['the', 'of', 'marvel', 'marvels', 'tom', 'clancys'].includes(w));
  return words.length >= 2 ? `n:${words[0]} ${words[1]}` : null;
}

function topGenre(g: RecInput, a: Affinity): { genre: string; score: number } | null {
  let best: { genre: string; score: number } | null = null;
  for (const genre of g.genres) {
    const s = a.weight.get(genre) ?? 0;
    if (!best || s > best.score) best = { genre, score: s };
  }
  return best;
}

function affinityScore(g: RecInput, a: Affinity, finishedTotal: number): number {
  if (!g.genres.length) return finishedTotal ? 0.25 : 0.5; // sem gênero: neutro
  const scores = g.genres.map((x) => a.weight.get(x) ?? 0).sort((x, y) => y - x);
  return 0.7 * (scores[0] ?? 0) + 0.3 * (scores[1] ?? 0);
}

function shortness(hours: number | null): number {
  if (!hours) return 0.5;
  if (hours <= 12) return 1;
  if (hours >= 60) return 0;
  return 1 - (hours - 12) / 48;
}

function scoreFinish(g: RecInput, a: Affinity, fr: Map<string, string>, finishedTotal: number, now: Date): Recommendation {
  const reasons: string[] = [];
  const aff = affinityScore(g, a, finishedTotal);
  const progress = Math.min(1, g.progress / 60);
  const daysSince = g.lastPlayedAt ? (now.getTime() - new Date(g.lastPlayedAt).getTime()) / DAY : null;
  const recency = daysSince === null ? 0.3 : daysSince <= 365 ? 1 - daysSince / 365 : 0;
  const series = seriesMatch(g, fr);
  const short = shortness(g.timeToBeatHours);

  const score = 0.35 * aff + 0.25 * progress + 0.2 * recency + 0.1 * short + 0.1 * (series ? 1 : 0);

  if (g.storyTrophy) reasons.push(`Falta o troféu "${g.storyTrophy}"`);
  const tg = topGenre(g, a);
  const count = tg ? a.finishedCount.get(tg.genre) ?? 0 : 0;
  if (tg && count >= 2) reasons.push(`Você já zerou ${count} jogos de ${tg.genre}`);
  if (series) reasons.push(`Mesma série de ${series}, que você zerou`);
  if (g.progress >= 15) reasons.push(`Você já tem ${g.progress}% dos troféus`);
  if (daysSince !== null && daysSince <= 120) reasons.push(`Jogado ${ago(daysSince)}`);
  if (g.timeToBeatHours) reasons.push(`Cerca de ${g.timeToBeatHours} h para zerar`);
  return { ...g, score: round(score), reasons: reasons.slice(0, 3) };
}

function scoreStart(g: RecInput, a: Affinity, fr: Map<string, string>, finishedTotal: number): Recommendation {
  const reasons: string[] = [];
  const aff = affinityScore(g, a, finishedTotal);
  const series = seriesMatch(g, fr);
  const short = shortness(g.timeToBeatHours);
  const permanent = g.plusClaim ? 0 : 1;

  const score = 0.5 * aff + 0.25 * (series ? 1 : 0) + 0.15 * short + 0.1 * permanent;

  if (series) reasons.push(`Continua ${series}, que você zerou`);
  const tg = topGenre(g, a);
  const count = tg ? a.finishedCount.get(tg.genre) ?? 0 : 0;
  if (tg && count >= 2) reasons.push(`Você já zerou ${count} jogos de ${tg.genre}`);
  if (!g.plusClaim) reasons.push('Comprado: não depende da PS Plus');
  if (g.timeToBeatHours) reasons.push(`Cerca de ${g.timeToBeatHours} h para zerar`);
  return { ...g, score: round(score), reasons: reasons.slice(0, 3) };
}

function seriesMatch(g: RecInput, fr: Map<string, string>): string | null {
  const key = seriesKey(g);
  if (!key) return null;
  const name = fr.get(key);
  return name && name !== g.name ? name : null;
}

function ago(days: number): string {
  if (days < 1) return 'hoje';
  if (days < 30) return `há ${Math.round(days)} dias`;
  const m = Math.round(days / 30);
  return m === 1 ? 'há 1 mês' : `há ${m} meses`;
}

const byScore = (a: Recommendation, b: Recommendation) => b.score - a.score || a.name.localeCompare(b.name);
const round = (n: number) => Math.round(n * 1000) / 1000;
