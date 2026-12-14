import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { validateEnv } from './env';

const base = {
  DATABASE_URL: 'postgresql://x',
  JWT_SECRET: 'x'.repeat(40),
  ENCRYPTION_KEY: randomBytes(32).toString('base64'),
};

describe('validateEnv', () => {
  it('aceita opcionais vazios, como vêm do .env.example', () => {
    const env = validateEnv({ ...base, PSN_SERVICE_NPSSO: '', IGDB_CLIENT_ID: '', IGDB_CLIENT_SECRET: '', COOKIE_SECURE: '' });
    expect(env.PSN_SERVICE_NPSSO).toBeUndefined();
    expect(env.IGDB_CLIENT_ID).toBeUndefined();
    expect(env.COOKIE_SECURE).toBe(false);
  });
  it('valida o NPSSO quando preenchido', () => {
    expect(validateEnv({ ...base, PSN_SERVICE_NPSSO: 'a'.repeat(64) }).PSN_SERVICE_NPSSO).toBe('a'.repeat(64));
    expect(() => validateEnv({ ...base, PSN_SERVICE_NPSSO: 'curto' })).toThrow(/64 caracteres/);
  });
  it('lê COOKIE_SECURE=true', () => {
    expect(validateEnv({ ...base, COOKIE_SECURE: 'true' }).COOKIE_SECURE).toBe(true);
  });
});
