'use client';

import type { GameCard, GameStatus } from '@psn-backlog/shared';
import { useMemo, useState } from 'react';
import { STATUS } from '@/lib/api';
import { GameCover } from './GameCover';
import { StatusPill } from './StatusPill';
import styles from './library.module.css';

const RANK: Record<GameStatus, number> = { PELA_METADE: 0, NUNCA_JOGADO: 1, SEM_FINAL: 2, ZERADO: 3 };

export function Library({ games, onOverride }: { games: GameCard[]; onOverride: (titleId: string, status: GameStatus | null) => Promise<void> }) {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<GameStatus | ''>('');
  const [genre, setGenre] = useState('');
  const [order, setOrder] = useState<'status' | 'progress' | 'az' | 'hours'>('status');
  const [editing, setEditing] = useState<string | null>(null);

  const genres = useMemo(() => [...new Set(games.flatMap((g) => g.genres))].sort(), [games]);
  const counts = useMemo(() => {
    const c: Record<GameStatus, number> = { ZERADO: 0, PELA_METADE: 0, NUNCA_JOGADO: 0, SEM_FINAL: 0 };
    for (const g of games) c[g.status]++;
    return c;
  }, [games]);

  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    const l = games.filter((g) => (!status || g.status === status) && (!genre || g.genres.includes(genre)) && (!term || g.name.toLowerCase().includes(term)));
    const sorters = {
      status: (a: GameCard, b: GameCard) => RANK[a.status] - RANK[b.status] || b.progress - a.progress || a.name.localeCompare(b.name),
      progress: (a: GameCard, b: GameCard) => b.progress - a.progress || a.name.localeCompare(b.name),
      az: (a: GameCard, b: GameCard) => a.name.localeCompare(b.name),
      hours: (a: GameCard, b: GameCard) => (b.playHours ?? 0) - (a.playHours ?? 0) || a.name.localeCompare(b.name),
    };
    return [...l].sort(sorters[order]);
  }, [games, q, status, genre, order]);

  return (
    <div className={`glass ${styles.panel}`}>
      <div className={styles.ctrl}>
        <input className="input" type="search" placeholder="Buscar jogo" aria-label="Buscar jogo" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input" aria-label="Gênero" value={genre} onChange={(e) => setGenre(e.target.value)}>
          <option value="">Todos os gêneros</option>
          {genres.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>
        <select className="input" aria-label="Ordem" value={order} onChange={(e) => setOrder(e.target.value as typeof order)}>
          <option value="status">Pendentes primeiro</option>
          <option value="progress">Mais avançados</option>
          <option value="hours">Mais horas</option>
          <option value="az">A a Z</option>
        </select>
      </div>
      <div className={styles.chips}>
        <button className={styles.chip} aria-pressed={status === ''} onClick={() => setStatus('')}>
          Todos <small>{games.length}</small>
        </button>
        {(Object.keys(STATUS) as GameStatus[]).map((k) => (
          <button key={k} className={styles.chip} aria-pressed={status === k} onClick={() => setStatus(k)} style={{ ['--c' as string]: STATUS[k].color }}>
            <i />
            {STATUS[k].label} <small>{counts[k]}</small>
          </button>
        ))}
      </div>
      <p className={styles.count}>
        {list.length} de {games.length} jogos
      </p>
      <ul className={styles.list}>
        {list.map((g) => (
          <li key={g.titleId}>
            <GameCover name={g.name} src={g.imageUrl} size={44} />
            <div className={styles.body}>
              <span className={styles.nm}>{g.name}</span>
              <div className="meta">
                {g.genres[0] && <span>{g.genres[0]}</span>}
                {g.platform && <span>{g.platform}</span>}
                {g.owned && <span>{g.plusClaim ? 'PS Plus' : 'Permanente'}</span>}
                {g.defined > 0 && (
                  <span>
                    {g.earned}/{g.defined} troféus
                  </span>
                )}
                {g.playHours ? <span>{g.playHours} h</span> : null}
              </div>
              {g.status === 'ZERADO' && g.storyTrophy && <div className={styles.why}>Final: {g.storyTrophy}</div>}
              {g.status === 'PELA_METADE' && g.storyTrophy && <div className={styles.why}>Falta: {g.storyTrophy}</div>}
            </div>
            <div className={styles.side}>
              <button className={styles.pillBtn} onClick={() => setEditing(editing === g.titleId ? null : g.titleId)} aria-expanded={editing === g.titleId} aria-label={`Mudar status de ${g.name}`}>
                <StatusPill status={g.status} manual={g.manual} />
              </button>
              {editing === g.titleId && (
                <div className={styles.menu} role="menu">
                  {(Object.keys(STATUS) as GameStatus[]).map((k) => (
                    <button
                      key={k}
                      role="menuitem"
                      onClick={async () => {
                        setEditing(null);
                        await onOverride(g.titleId, k);
                      }}
                    >
                      {STATUS[k].label}
                    </button>
                  ))}
                  {g.manual && (
                    <button
                      role="menuitem"
                      onClick={async () => {
                        setEditing(null);
                        await onOverride(g.titleId, null);
                      }}
                    >
                      Voltar ao automático
                    </button>
                  )}
                </div>
              )}
            </div>
          </li>
        ))}
        {!list.length && <li className={styles.empty}>Nenhum jogo com esses filtros.</li>}
      </ul>
    </div>
  );
}
