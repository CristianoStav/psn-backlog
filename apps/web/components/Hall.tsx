'use client';

import type { GameCard } from '@psn-backlog/shared';
import { useState } from 'react';
import { artFor, monogram } from './GameCover';
import styles from './cards.module.css';

function Tile({ g }: { g: GameCard }) {
  const [failed, setFailed] = useState(false);
  const art = artFor(g.name);
  const caption = g.platinum ? 'Platina' : g.storyTrophy ? `Troféu: ${g.storyTrophy}` : 'Zerado';
  return (
    <div className={styles.tile}>
      {g.imageUrl && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={g.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      ) : (
        <div className={styles.art} style={{ background: art.background, display: 'grid', placeItems: 'center', font: '800 40px Sora, sans-serif', color: 'rgba(255,255,255,.5)' }}>
          {monogram(g.name)}
        </div>
      )}
      {g.platinum && <span className={styles.plat}>Platina</span>}
      <b>{g.name}</b>
      <span>{caption}</span>
    </div>
  );
}

export function Hall({ games }: { games: GameCard[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? games : games.slice(0, 18);
  return (
    <>
      <div className={styles.hall}>
        {shown.map((g) => (
          <Tile key={g.titleId} g={g} />
        ))}
      </div>
      {games.length > 18 && (
        <button className="btn ghost" style={{ marginTop: 18 }} onClick={() => setAll(!all)} aria-expanded={all}>
          {all ? 'Mostrar menos' : `Ver todos os ${games.length}`}
        </button>
      )}
    </>
  );
}
