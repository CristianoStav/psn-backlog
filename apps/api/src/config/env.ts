import { z } from 'zod';

/** Variável vazia no .env (`CHAVE=`) conta como não definida. */
const blankToUndefined = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);
const optional = <T extends z.ZodTypeAny>(schema: T) => z.preprocess(blankToUndefined, schema.optional());

const bool = optional(z.enum(['true', 'false', '1', '0'])).transform((v) => v === 'true' || v === '1');

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().default(3001),
  WEB_ORIGIN: z.string().url().default('http://localhost:3000'),

  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
  /**
   * bullmq: worker em segundo plano com Redis (Docker/VPS).
   * inline: sem Redis; a sincronização avança a cada chamada de POST /api/sync/step (Vercel, serverless).
   */
  QUEUE_DRIVER: z.enum(['bullmq', 'inline']).default('bullmq'),
  /** No modo inline, quanto tempo cada chamada de /sync/step trabalha (fica abaixo do limite de 30 s dos rewrites da Vercel). */
  SYNC_STEP_BUDGET_MS: z.coerce.number().int().min(3_000).max(250_000).default(20_000),

  /** Assina o cookie de sessão. Gere com: openssl rand -base64 48 */
  JWT_SECRET: z.string().min(32, 'JWT_SECRET precisa de pelo menos 32 caracteres'),
  /** Chave AES-256 em base64 (32 bytes). Gere com: openssl rand -base64 32 */
  ENCRYPTION_KEY: z
    .string()
    .refine((v) => Buffer.from(v, 'base64').length === 32, 'ENCRYPTION_KEY precisa ser 32 bytes em base64'),
  COOKIE_SECURE: bool,
  SESSION_DAYS: z.coerce.number().int().positive().default(30),

  /**
   * NPSSO de uma conta de serviço, usada no modo "só PSN ID" para ler perfis públicos.
   * Use uma conta secundária: o token equivale à senha dela.
   */
  PSN_SERVICE_NPSSO: optional(z.string().trim().length(64, 'PSN_SERVICE_NPSSO precisa ter 64 caracteres')),
  /** Intervalo mínimo entre chamadas à API da Sony, em ms. */
  PSN_MIN_INTERVAL_MS: z.coerce.number().int().min(200).default(1100),

  IGDB_CLIENT_ID: optional(z.string()),
  IGDB_CLIENT_SECRET: optional(z.string()),

  /** Revalida a sincronização de um usuário no máximo a cada N minutos. */
  SYNC_COOLDOWN_MINUTES: z.coerce.number().int().min(0).default(10),
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Variáveis de ambiente inválidas:\n${issues}`);
  }
  return parsed.data;
}
