import { describe, expect, it } from 'vitest';
import { detectStoryTrophies, type TrophyDef } from './story-detector';

let id = 0;
const t = (name: string, detail: string, type: TrophyDef['type'] = 'bronze', groupId = 'default'): TrophyDef => ({
  trophyId: ++id,
  name,
  detail,
  type,
  groupId,
});

describe('detectStoryTrophies', () => {
  it('marca todos os finais alternativos (Elden Ring)', () => {
    const list = [
      t('Elden Ring', 'Obtained all trophies', 'platinum'),
      t('Elden Lord', 'Achieved the "Elden Lord" ending', 'gold'),
      t('Age of the Stars', 'Achieved the "Age of the Stars" ending', 'gold'),
      t('Shardbearer Godrick', 'Defeated Shardbearer Godrick'),
    ];
    const r = detectStoryTrophies(list);
    expect(r.rule).toBe('completion');
    expect(r.trophyIds).toEqual([list[1]!.trophyId, list[2]!.trophyId]);
  });

  it('ignora missões finais de personagem (GTA VI) e aceita a missão final da história', () => {
    const list = [
      t('Road to Rehabilitation', 'Complete the final mission for Andy.'),
      t('You Gotta Know When to Get Off', 'Complete the final mission.', 'gold'),
    ];
    expect(detectStoryTrophies(list).trophyIds).toEqual([list[1]!.trophyId]);
  });

  it('usa variantes de dificuldade quando é o que existe (Kingdom Hearts)', () => {
    const list = [
      t('Final Mix Master', 'Clear game on Final Mix or a higher difficulty level.', 'gold'),
      t('Undefeated', 'Clear the game without using a continue.', 'gold'),
    ];
    const r = detectStoryTrophies(list);
    expect(r.rule).toBe('completion');
    expect(r.trophyIds).toContain(list[0]!.trophyId);
    expect(r.trophyIds).not.toContain(list[1]!.trophyId);
  });

  it('prefere o troféu sem restrição quando há os dois (CoD)', () => {
    const list = [
      t('Master', 'Complete the campaign on Hardened or Veteran difficulty.', 'gold'),
      t('To the End', 'Complete the campaign.', 'silver'),
    ];
    expect(detectStoryTrophies(list).trophyIds).toEqual([list[1]!.trophyId]);
  });

  it('cai para variantes quando não existe a versão simples', () => {
    const list = [t('Combat Hardened', 'Complete the Campaign on Veteran or Realism difficulty.', 'gold')];
    const r = detectStoryTrophies(list);
    expect(r.rule).toBe('variant');
    expect(r.trophyIds).toEqual([list[0]!.trophyId]);
  });

  it('não confunde palavras parecidas', () => {
    const list = [
      t('Mend It Like...', 'Repair 3 items with one Magical Mending'),
      t('Dropping Fools', 'Reach a 10 complete game win streak in Ranked 1v1 matches'),
      t('Cold Potato', 'Complete the Gameshow without the bomb exploding'),
      t('Vending Spree', 'Destroy 80% of the Altered Vending Machine instances'),
      t('Detective Story', "Complete the Squats' detective board."),
    ];
    expect(detectStoryTrophies(list)).toEqual({ trophyIds: [], rule: 'none' });
  });

  it('usa o último capítulo quando não há troféu de final explícito', () => {
    const list = [1, 2, 3, 16].map((n) => t(`Chapter ${n}`, `Complete Chapter ${n}.`));
    const r = detectStoryTrophies(list);
    expect(r.rule).toBe('chapter');
    expect(r.trophyIds).toEqual([list[3]!.trophyId]);
  });

  it('reconhece troféus chamados "The End"', () => {
    const list = [t('The End', 'Thank you for playing!', 'gold')];
    expect(detectStoryTrophies(list).rule).toBe('name');
  });

  it('ignora finais de DLC quando o jogo base tem o seu', () => {
    const list = [t('Base', 'Complete the story', 'gold'), t('DLC', 'Complete the story of the expansion', 'gold', '001')];
    expect(detectStoryTrophies(list).trophyIds).toEqual([list[0]!.trophyId]);
  });

  it('respeita correções curadas', () => {
    const list = [t('A', 'Complete the story')];
    expect(detectStoryTrophies(list, [999])).toEqual({ trophyIds: [999], rule: 'override' });
    expect(detectStoryTrophies(list, [])).toEqual({ trophyIds: [], rule: 'none' });
  });
});
