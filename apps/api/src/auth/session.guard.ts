import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { eq } from 'drizzle-orm';
import type { Request } from 'express';
import { InjectDb, type Database } from '../db/db.module';
import { users } from '../db/schema';
import { SESSION_COOKIE, type SessionPayload } from './session';

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    @InjectDb() private readonly db: Database,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<Request & { user?: unknown }>();
    const token = req.cookies?.[SESSION_COOKIE] as string | undefined;
    if (!token) throw new UnauthorizedException('Faça login.');
    let payload: SessionPayload;
    try {
      payload = await this.jwt.verifyAsync<SessionPayload>(token);
    } catch {
      throw new UnauthorizedException('Sessão expirada. Faça login de novo.');
    }
    const user = await this.db.query.users.findFirst({ where: eq(users.id, payload.sub) });
    if (!user || user.mode !== payload.mode) throw new UnauthorizedException('Sessão inválida.');
    req.user = user;
    return true;
  }
}
