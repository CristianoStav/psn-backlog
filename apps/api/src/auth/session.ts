import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { User } from '../db/schema';

export const SESSION_COOKIE = 'bk_session';

export interface SessionPayload {
  sub: string;
  mode: 'linked' | 'public';
}

/** Usuário da sessão, preenchido pelo SessionGuard. */
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): User => {
  return ctx.switchToHttp().getRequest().user as User;
});
