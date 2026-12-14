import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { TokenCipher } from './crypto.service';
import { isNotAGame, isoDurationToMinutes, normalizeName } from './text';
import { RateLimiter } from '../psn/rate-limiter';
import { accountIdFromIdToken } from '../psn/psn.service';

describe('TokenCipher', () => {
  it('criptografa e descriptografa, com IV diferente a cada vez', () => {
    const c = new TokenCipher(randomBytes(32));
    const a = c.encrypt('refresh-token');
    expect(a).not.toBe(c.encrypt('refresh-token'));
    expect(c.decrypt(a)).toBe('refresh-token');
  });
  it('rejeita dados adulterados', () => {
    const c = new TokenCipher(randomBytes(32));
    const parts = c.encrypt('x').split('.');
    parts[3] = Buffer.from('y').toString('base64url');
    expect(() => c.decrypt(parts.join('.'))).toThrow();
  });
});

describe('texto', () => {
  it('normaliza nomes de jogos', () => {
    expect(normalizeName('Marvel’s Spider-Man® 2')).toBe(normalizeName("Marvel's Spider-Man 2"));
    expect(normalizeName('Tomb Raider I-III Remastered')).toBe('tomb raider i iii');
  });
  it('filtra apps e demos', () => {
    expect(isNotAGame('Netflix')).toBe(true);
    expect(isNotAGame('Lies of P Demo')).toBe(true);
    expect(isNotAGame('Max Payne')).toBe(false);
    expect(isNotAGame('Trials Rising')).toBe(false);
  });
  it('converte duração ISO 8601', () => {
    expect(isoDurationToMinutes('PT228H56M33S')).toBe(228 * 60 + 57);
    expect(isoDurationToMinutes('PT45M')).toBe(45);
    expect(isoDurationToMinutes(null)).toBeNull();
  });
});

describe('RateLimiter', () => {
  it('espaça chamadas e tenta de novo em 429', async () => {
    let clock = 0;
    const waits: number[] = [];
    const limiter = new RateLimiter(1000, 2, async (ms) => { waits.push(ms); clock += ms; }, () => clock);
    let calls = 0;
    const flaky = async () => { calls++; if (calls === 1) throw new Error('Request failed: 429'); return 'ok'; };
    await expect(limiter.schedule(flaky)).resolves.toBe('ok');
    await limiter.schedule(async () => 'b');
    expect(calls).toBe(2);
    expect(waits.some((w) => w >= 2000)).toBe(true);
  });
});

describe('accountIdFromIdToken', () => {
  it('lê o sub numérico do id_token', () => {
    const payload = Buffer.from(JSON.stringify({ sub: '1234567890123456789' })).toString('base64url');
    expect(accountIdFromIdToken(`x.${payload}.y`)).toBe('1234567890123456789');
    expect(accountIdFromIdToken('lixo')).toBeNull();
  });
});
