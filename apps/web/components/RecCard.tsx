import type { Recommendation } from '@psn-backlog/shared';
import { GameCover } from './GameCover';
import styles from './cards.module.css';

export function RecCard({ rec, rank, kind }: { rec: Recommendation; rank: number; kind: 'finish' | 'start' }) {
  const origin = rec.owned ? (rec.plusClaim ? 'PS Plus' : 'Permanente') : 'Fora da biblioteca';
  return (
    <article className={`glass ${styles.card}`}>
      <div className={styles.top}>
        <GameCover name={rec.name} src={rec.imageUrl} size={64} />
        <div>
          <div className={styles.rank}>#{rank}</div>
          <h3 className={styles.name}>{rec.name}</h3>
        </div>
      </div>
      <div className="meta">
        {rec.genres.slice(0, 2).map((g) => (
          <span key={g}>{g}</span>
        ))}
        {rec.platform && <span>{rec.platform}</span>}
        <span>{origin}</span>
        {rec.playHours ? <span>{rec.playHours} h jogadas</span> : null}
      </div>
      {kind === 'finish' && rec.defined > 0 && (
        <div>
          <div className={styles.prog}>
            <span>
              {rec.earned} de {rec.defined} troféus
            </span>
            <span>{rec.progress}%</span>
          </div>
          <div className="bar">
            <i style={{ width: `${Math.max(3, rec.progress)}%` }} />
          </div>
        </div>
      )}
      <ul className={styles.reasons}>
        {rec.reasons.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      {kind === 'finish' && rec.storyTrophyDetail && <p className={styles.need}>{rec.storyTrophyDetail}</p>}
    </article>
  );
}
