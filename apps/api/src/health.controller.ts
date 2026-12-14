import { Controller, Get } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { InjectDb, type Database } from './db/db.module';

@Controller('health')
export class HealthController {
  constructor(@InjectDb() private readonly db: Database) {}

  /** Para monitores de uptime: não toca no banco, então não acorda o Postgres serverless. */
  @Get('ping')
  ping() {
    return { ok: true };
  }

  @Get()
  async check() {
    await this.db.execute(sql`select 1`);
    return { ok: true };
  }
}
