'use client';

import type { GameStatus } from '@psn-backlog/shared';
import { useEffect, useState } from 'react';
import { STATUS } from '@/lib/api';

const ORDER: GameStatus[] = ['ZERADO', 'PELA_METADE', 'SEM_FINAL', 'NUNCA_JOGADO'];

/** Anel com a biblioteca dividida por status. Os segmentos crescem na primeira renderização. */
export function Ring({ counts, total, center, label }: { counts: Record<GameStatus, number>; total: number; center: number; label: string }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const R = 80;
  const C = 2 * Math.PI * R;
  const gap = total > 0 ? 2.2 : 0;
  let offset = 0;
  const segments = ORDER.map((k) => {
    const len = total ? (counts[k] / total) * C : 0;
    const seg = { k, len: Math.max(0, len - gap), offset };
    offset += len;
    return seg;
  }).filter((s) => s.len > 0);

  return (
    <div>
      <div style={{ position: 'relative', aspectRatio: '1', maxWidth: 420, width: '100%', margin: '0 auto' }}>
        <svg viewBox="0 0 200 200" role="img" aria-label="Biblioteca por status" style={{ width: '100%', height: '100%', overflow: 'visible', filter: 'drop-shadow(0 0 18px rgba(139,92,246,.35))' }}>
          <circle cx="100" cy="100" r={R} fill="none" stroke="rgba(255,255,255,.06)" strokeWidth="16" />
          {segments.map((s) => (
            <circle
              key={s.k}
              cx="100"
              cy="100"
              r={R}
              fill="none"
              stroke={STATUS[s.k].color}
              strokeWidth="16"
              strokeLinecap="round"
              strokeDasharray={`${ready ? s.len : 0} ${C}`}
              strokeDashoffset={-s.offset}
              transform="rotate(-90 100 100)"
              style={{ transition: 'stroke-dasharray 1.2s cubic-bezier(.2,.8,.2,1)' }}
            />
          ))}
        </svg>
        <div style={{ position: 'absolute', inset: 0, display: 'grid', placeContent: 'center', textAlign: 'center' }}>
          <b style={{ font: '800 clamp(48px,7vw,84px)/1 Sora, sans-serif' }}>{center}</b>
          <span style={{ color: 'var(--mute)', fontSize: 15 }}>{label}</span>
        </div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 16 }}>
        {ORDER.map((k) => (
          <span key={k} className="pill" style={{ ['--c' as string]: STATUS[k].color, fontSize: 13, padding: '7px 11px' }}>
            <i />
            {STATUS[k].label} · {counts[k]}
          </span>
        ))}
      </div>
    </div>
  );
}
