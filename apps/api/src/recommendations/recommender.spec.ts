import { describe, expect, it } from 'vitest';
import { recommend, seriesKey, type RecInput } from './recommender';

const now = new Date('2026-12-11T00:00:00Z');
let n = 0;
function game(p: Partial<RecInput> & Pick<RecInput, 'name' | 'status'>): RecInput {
  return {
    titleId: `t${++n}`,
    platform: 'PS5',
    imageUrl: null,
    genres: [],
    earned: 0,
    defined: 40,
    progress: 0,
    platinum: false,
    owned: true,
    plusClaim: false,
    playHours: null,
    lastPlayedAt: null,
    timeToBeatHours: null,
    storyTrophy: null,
    storyTrophyDetail: null,
    manual: false,
    franchise: null,
    ...p,
  };
}

describe('recommend', () => {
  const finished = [
    game({ name: 'Elden Ring', status: 'ZERADO', genres: ['RPG', 'Adventure'] }),
    game({ name: 'Dark Souls III', status: 'ZERADO', genres: ['RPG', 'Adventure'] }),
    game({ name: 'Bloodborne', status: 'ZERADO', genres: ['RPG', 'Adventure'] }),
    game({ name: 'A Plague Tale: Innocence', status: 'ZERADO', genres: ['Adventure'], franchise: 'A Plague Tale' }),
  ];

  it('prioriza jogos pela metade do gênero que a pessoa zera e explica o porquê', () => {
    const { finish } = recommend(
      [
        ...finished,
        game({ name: 'Wuchang', status: 'PELA_METADE', genres: ['RPG', 'Adventure'], earned: 6, progress: 15, lastPlayedAt: '2026-11-01T00:00:00Z', storyTrophy: "Dream's Sweet Deceit" }),
        game({ name: 'FIFA 22', status: 'PELA_METADE', genres: ['Sport'], earned: 4, progress: 10 }),
      ],
      { now },
    );
    expect(finish[0]!.name).toBe('Wuchang');
    expect(finish[0]!.reasons[0]).toBe(`Falta o troféu "Dream's Sweet Deceit"`);
    expect(finish[0]!.reasons.some((r) => r.includes('zerou 4 jogos de Adventure'))).toBe(true);
  });

  it('recomenda continuações de séries zeradas entre os nunca jogados', () => {
    const { start } = recommend(
      [
        ...finished,
        game({ name: 'A Plague Tale: Requiem', status: 'NUNCA_JOGADO', genres: ['Adventure'], franchise: 'A Plague Tale', plusClaim: true }),
        game({ name: 'NBA 2K25', status: 'NUNCA_JOGADO', genres: ['Sport'], plusClaim: true }),
      ],
      { now },
    );
    expect(start[0]!.name).toBe('A Plague Tale: Requiem');
    expect(start[0]!.reasons[0]).toContain('A Plague Tale: Innocence');
  });

  it('só sugere para começar o que a pessoa tem na biblioteca', () => {
    const { start } = recommend([game({ name: 'Emprestado', status: 'NUNCA_JOGADO', owned: false })], { now });
    expect(start).toHaveLength(0);
  });

  it('agrupa séries pelo nome quando não há franquia', () => {
    expect(seriesKey({ name: 'Kingdom Hearts III', franchise: null })).toBe(seriesKey({ name: 'Kingdom Hearts II', franchise: null }));
  });
});
