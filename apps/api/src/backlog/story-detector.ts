/**
 * Detecta o(s) troféu(s) que provam que a história foi terminada.
 *
 * Os textos vêm da API em inglês (pedimos Accept-Language: en-US), então as regras são em inglês.
 * Se qualquer troféu marcado for conquistado, o jogo conta como zerado. Por isso finais
 * alternativos e "termine em qualquer dificuldade" entram todos na lista.
 */

export interface TrophyDef {
  trophyId: number;
  name: string;
  detail: string;
  type: 'bronze' | 'silver' | 'gold' | 'platinum';
  groupId?: string;
}

export type StoryRule = 'override' | 'name' | 'completion' | 'variant' | 'chapter' | 'none';

export interface StoryDetection {
  trophyIds: number[];
  rule: StoryRule;
}

/** Frases que descrevem terminar a história. Testadas na descrição do troféu. */
const COMPLETION = new RegExp(
  [
    String.raw`\bending\b`,
    String.raw`\bcredits\b`,
    String.raw`\bepilogue\b`,
    String.raw`\b(complete|finish|beat|clear)(e?[sd])? (the |all |your )?(main |entire |whole )?(game|story|storyline|story line|campaign|adventure|journey|main quest|main story|chapters|story missions|story mode)\b(?!\s+(win|streak))`,
    String.raw`\bgame clear\b`,
    String.raw`\bstory (mode )?complete`,
    String.raw`\bcampaign complete`,
    String.raw`\bjourney'?s end\b`,
    String.raw`\breach(ed)? the end\b(?! of)`,
    String.raw`\b(complete[sd]?|finish(ed)?) the final (mission|chapter|episode|act)\.?$`,
  ].join('|'),
  'i',
);

/** Variantes que exigem mais que terminar uma vez (dificuldade, NG+, restrições, 100%). */
const VARIANT =
  /\b(without|within|under \d|less than|hard(er)?|veteran|hardened|crushing|realistic|realism|grounded|nightmare|insane|legendary|master difficulty|survivor|madhouse|new game\s?\+|ng\+|second time|twice|all endings|every ending|true ending|100%|perfect|speed ?run|minikits?|free play|years old|permadeath|one life|no damage)\b/i;

/** Nomes de troféu que por si só indicam o fim. */
const ENDING_NAME = /^(the end\??|ending|credits|epilogue|fin|finale|the final chapter)\W*$/i;

const CHAPTER = /^complete (?:chapter|act|episode|part) (\d+)\.?$/i;

/** Descrições com "for <alguém>" falam de missões de personagem, não do fim da história. */
const SIDE_CONTENT = /\bfinal mission for\b|\bin (free play|multiplayer|online|co-?op|zombies|mob of the dead)\b/i;

export function detectStoryTrophies(trophies: TrophyDef[], overrideIds?: number[] | null): StoryDetection {
  if (overrideIds !== undefined && overrideIds !== null) {
    return { trophyIds: overrideIds, rule: overrideIds.length ? 'override' : 'none' };
  }
  // Troféus de DLC ficam de fora: o final que importa é o do jogo base.
  const base = trophies.filter((t) => t.type !== 'platinum' && (t.groupId ?? 'default') === 'default');
  const pool = base.length ? base : trophies.filter((t) => t.type !== 'platinum');

  const byName = pool.filter((t) => ENDING_NAME.test(t.name.trim()));
  const byDetail = pool.filter((t) => COMPLETION.test(t.detail) && !SIDE_CONTENT.test(t.detail));
  const plain = byDetail.filter((t) => !VARIANT.test(t.detail));
  const named = byName.filter((t) => !VARIANT.test(t.detail));

  if (plain.length || named.length) {
    return { trophyIds: unique([...plain, ...named]), rule: plain.length ? 'completion' : 'name' };
  }
  if (byDetail.length || byName.length) {
    // Só achamos variantes ("termine no difícil"): ainda assim provam que o jogo foi terminado.
    return { trophyIds: unique([...byDetail, ...byName]), rule: 'variant' };
  }

  const chapters = pool
    .map((t) => ({ t, n: Number(CHAPTER.exec(t.detail.trim())?.[1] ?? NaN) }))
    .filter((c) => Number.isFinite(c.n))
    .sort((a, b) => b.n - a.n);
  if (chapters.length >= 3) {
    // Precisa de uma sequência mínima para "último capítulo" fazer sentido.
    return { trophyIds: [chapters[0]!.t.trophyId], rule: 'chapter' };
  }
  return { trophyIds: [], rule: 'none' };
}

function unique(list: TrophyDef[]): number[] {
  return [...new Set(list.map((t) => t.trophyId))];
}
