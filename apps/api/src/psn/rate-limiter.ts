/**
 * Fila serial com intervalo mínimo entre chamadas e nova tentativa em 429/5xx.
 * A API da Sony limita requisições por token; uma fila por processo é suficiente para o worker.
 */
export class RateLimiter {
  private chain: Promise<unknown> = Promise.resolve();
  private last = 0;

  constructor(
    private readonly minIntervalMs: number,
    private readonly maxRetries = 4,
    private readonly sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
    private readonly now = () => Date.now(),
  ) {}

  schedule<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.chain.then(() => this.execute(fn));
    // A fila continua mesmo se uma chamada falhar.
    this.chain = run.catch(() => undefined);
    return run;
  }

  private async execute<T>(fn: () => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const wait = this.last + this.minIntervalMs - this.now();
      if (wait > 0) await this.sleep(wait);
      this.last = this.now();
      try {
        return await fn();
      } catch (err) {
        if (attempt >= this.maxRetries || !isRetryable(err)) throw err;
        await this.sleep(Math.min(60_000, 2_000 * 2 ** attempt));
      }
    }
  }
}

export function isRetryable(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /\b(429|500|502|503|504)\b|too many requests|rate limit|ECONNRESET|ETIMEDOUT|fetch failed/i.test(msg);
}
