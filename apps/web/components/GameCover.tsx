'use client';

import { useState } from 'react';

const PAL = ['#8b5cf6', '#22d3ee', '#f472b6', '#34d399', '#60a5fa', '#f59e0b', '#e879f9', '#2dd4bf', '#fb7185', '#a3e635'];

function hash(s: string) {
  let h = 2166136261;
  for (const ch of s) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Gradiente estável por nome, usado quando não há imagem ou ela falha. */
export function artFor(name: string) {
  const h = hash(name);
  const i = h % PAL.length;
  let j = (h >>> 5) % PAL.length;
  if (j === i) j = (i + 3) % PAL.length;
  return { background: `linear-gradient(${h % 360}deg, ${PAL[i]}, ${PAL[j]})`, glow: PAL[i]! };
}

export function monogram(name: string) {
  const words = name
    .replace(/[^\p{L}\p{N} ]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w && !/^(the|of|a|o|de|do|da|and|e)$/i.test(w));
  return ((words[0]?.[0] ?? '?') + (words[1]?.[0] ?? '')).toUpperCase();
}

export function GameCover({ name, src, size = 52 }: { name: string; src: string | null; size?: number }) {
  const [failed, setFailed] = useState(false);
  const art = artFor(name);
  return (
    <div
      className="cover"
      style={{ width: size, height: size, background: art.background, ['--c1' as string]: art.glow, fontSize: size * 0.34 }}
      aria-hidden
    >
      {src && !failed ? (
        // Imagens vêm da CDN da Sony ou do IGDB.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      ) : (
        monogram(name)
      )}
    </div>
  );
}
