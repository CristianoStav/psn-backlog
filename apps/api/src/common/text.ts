/** Normaliza nomes de jogos para casar títulos vindos de endpoints diferentes da Sony. */
export function normalizeName(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[™®©]/g, '')
    .replace(/\((ps4|ps5|ps3|ps vita)\)/g, '')
    .replace(/\b(remastered|remaster|definitive edition|complete edition|game of the year edition|goty|director's cut|deluxe edition|standard edition|ps4 & ps5|ps4 and ps5)\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Apps, demos e betas que aparecem na biblioteca comprada mas não são jogos para o backlog. */
const NOT_A_GAME =
  /\b(netflix|youtube|spotify|disney\+?|hbo max|hbo|crunchyroll|apple tv|amazon|prime video|twitch|plex|globoplay|deezer|demo|demonstra[cç][aã]o|beta|trial|test server|soundtrack|trilha sonora|art of|a arte de|playstation vr|media player|ea play hub)\b/i;

export function isNotAGame(name: string): boolean {
  return NOT_A_GAME.test(name);
}

/** "PT228H56M33S" → minutos. */
export function isoDurationToMinutes(duration: string | null | undefined): number | null {
  if (!duration) return null;
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/.exec(duration);
  if (!m) return null;
  const [, d, h, min, s] = m;
  return Number(d ?? 0) * 1440 + Number(h ?? 0) * 60 + Number(min ?? 0) + Math.round(Number(s ?? 0) / 60);
}
