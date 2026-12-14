import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';
import { normalizeName } from '../common/text';

export interface IgdbInfo {
  igdbId: number;
  coverUrl: string | null;
  genres: string[];
  franchise: string | null;
  timeToBeatHours: number | null;
}

interface IgdbGame {
  id: number;
  name: string;
  cover?: { image_id: string };
  genres?: { name: string }[];
  themes?: { name: string }[];
  franchises?: { name: string }[];
  collections?: { name: string }[];
  platforms?: number[];
  total_rating_count?: number;
}

/** IDs de plataforma do IGDB. */
const PS_PLATFORMS = [9, 48, 167]; // PS3, PS4, PS5

/**
 * Capas, gêneros, franquia e tempo para zerar. Opcional: sem credenciais da Twitch,
 * o app usa só as imagens da Sony e recomenda sem gêneros.
 */
@Injectable()
export class IgdbService {
  private readonly log = new Logger(IgdbService.name);
  private token: { value: string; exp: number } | null = null;
  private last = 0;

  constructor(private readonly config: ConfigService<Env, true>) {}

  get enabled(): boolean {
    return !!(this.config.get('IGDB_CLIENT_ID', { infer: true }) && this.config.get('IGDB_CLIENT_SECRET', { infer: true }));
  }

  async lookup(name: string): Promise<IgdbInfo | null> {
    if (!this.enabled) return null;
    const clean = name.replace(/[™®©]/g, '').replace(/"/g, '').trim();
    const games = await this.query<IgdbGame[]>(
      'games',
      `search "${clean}"; fields name,cover.image_id,genres.name,themes.name,franchises.name,collections.name,platforms,total_rating_count; where platforms = (${PS_PLATFORMS.join(',')}); limit 8;`,
    );
    const game = pickBest(clean, games);
    if (!game) return null;

    let timeToBeatHours: number | null = null;
    try {
      const ttb = await this.query<Array<{ normally?: number; hastily?: number }>>(
        'game_time_to_beats',
        `fields normally,hastily; where game_id = ${game.id};`,
      );
      const seconds = ttb[0]?.normally ?? ttb[0]?.hastily;
      timeToBeatHours = seconds ? Math.max(1, Math.round(seconds / 3600)) : null;
    } catch (err) {
      this.log.debug(`Sem tempo para zerar de ${name}: ${(err as Error).message}`);
    }

    return {
      igdbId: game.id,
      coverUrl: game.cover ? `https://images.igdb.com/igdb/image/upload/t_cover_big/${game.cover.image_id}.jpg` : null,
      genres: [...new Set((game.genres ?? []).map((g) => shortGenre(g.name)))],
      franchise: game.franchises?.[0]?.name ?? game.collections?.[0]?.name ?? null,
      timeToBeatHours,
    };
  }

  private async query<T>(endpoint: string, body: string): Promise<T> {
    // O IGDB aceita 4 req/s; ficamos em ~3.
    const wait = this.last + 350 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    this.last = Date.now();
    const res = await fetch(`https://api.igdb.com/v4/${endpoint}`, {
      method: 'POST',
      headers: {
        'Client-ID': this.config.get('IGDB_CLIENT_ID', { infer: true })!,
        Authorization: `Bearer ${await this.accessToken()}`,
        Accept: 'application/json',
      },
      body,
    });
    if (res.status === 401) this.token = null;
    if (!res.ok) throw new Error(`IGDB ${endpoint} respondeu ${res.status}`);
    return (await res.json()) as T;
  }

  private async accessToken(): Promise<string> {
    if (this.token && this.token.exp > Date.now() + 60_000) return this.token.value;
    const params = new URLSearchParams({
      client_id: this.config.get('IGDB_CLIENT_ID', { infer: true })!,
      client_secret: this.config.get('IGDB_CLIENT_SECRET', { infer: true })!,
      grant_type: 'client_credentials',
    });
    const res = await fetch(`https://id.twitch.tv/oauth2/token?${params}`, { method: 'POST' });
    if (!res.ok) throw new Error(`Twitch OAuth respondeu ${res.status}`);
    const json = (await res.json()) as { access_token: string; expires_in: number };
    this.token = { value: json.access_token, exp: Date.now() + json.expires_in * 1000 };
    return this.token.value;
  }
}

/** Prefere nome igual; senão, o mais popular entre os que contêm o nome buscado. */
export function pickBest(name: string, games: IgdbGame[]): IgdbGame | null {
  if (!games.length) return null;
  const target = normalizeName(name);
  const exact = games.find((g) => normalizeName(g.name) === target);
  if (exact) return exact;
  const close = games.filter((g) => {
    const n = normalizeName(g.name);
    return n.includes(target) || target.includes(n);
  });
  const pool = close.length ? close : games.slice(0, 1);
  return [...pool].sort((a, b) => (b.total_rating_count ?? 0) - (a.total_rating_count ?? 0))[0] ?? null;
}

function shortGenre(name: string): string {
  const map: Record<string, string> = {
    'Role-playing (RPG)': 'RPG',
    "Hack and slash/Beat 'em up": 'Hack and slash',
    'Turn-based strategy (TBS)': 'Strategy',
    'Real Time Strategy (RTS)': 'Strategy',
    'Point-and-click': 'Adventure',
  };
  return map[name] ?? name;
}
