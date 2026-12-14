import { describe, expect, it } from 'vitest';
import { computeStatus, type StatusInput } from './status';

const base: StatusInput = {
  override: null,
  hasTrophyList: true,
  earned: 5,
  platinum: false,
  storyEarned: false,
  hasStoryTrophy: true,
  playMinutes: 300,
  genres: ['Adventure'],
};

describe('computeStatus', () => {
  it('platina ou troféu de final = zerado', () => {
    expect(computeStatus({ ...base, platinum: true })).toBe('ZERADO');
    expect(computeStatus({ ...base, storyEarned: true })).toBe('ZERADO');
  });
  it('tem troféu de final pendente = pela metade', () => {
    expect(computeStatus(base)).toBe('PELA_METADE');
  });
  it('sem troféus e quase sem tempo = nunca jogado', () => {
    expect(computeStatus({ ...base, earned: 0, playMinutes: 10 })).toBe('NUNCA_JOGADO');
    expect(computeStatus({ ...base, earned: 0, playMinutes: null })).toBe('NUNCA_JOGADO');
  });
  it('esporte e corrida não têm final', () => {
    expect(computeStatus({ ...base, hasStoryTrophy: false, genres: ['Sport'] })).toBe('SEM_FINAL');
    expect(computeStatus({ ...base, hasStoryTrophy: false, genres: ['Racing', 'Sport'] })).toBe('SEM_FINAL');
  });
  it('jogado sem lista de troféus conhecida fica pela metade', () => {
    expect(computeStatus({ ...base, hasTrophyList: false, hasStoryTrophy: false, earned: 0, playMinutes: 120 })).toBe('PELA_METADE');
  });
  it('correção manual vence', () => {
    expect(computeStatus({ ...base, override: 'ZERADO' })).toBe('ZERADO');
  });
});
