import { Body, Controller, Delete, Get, HttpCode, Post, Res, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import type { Env } from '../config/env';
import type { User } from '../db/schema';
import { LinkAccountDto, PublicLoginDto } from './auth.dto';
import { AuthService } from './auth.service';
import { CurrentUser, SESSION_COOKIE } from './session';
import { SessionGuard } from './session.guard';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Post('psn/link')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async link(@Body() dto: LinkAccountDto, @Res({ passthrough: true }) res: Response) {
    const session = await this.auth.linkWithNpsso(dto.npsso);
    this.setCookie(res, session.token, session.maxAgeMs);
    return session.user;
  }

  @Post('psn/public')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async publicLogin(@Body() dto: PublicLoginDto, @Res({ passthrough: true }) res: Response) {
    const session = await this.auth.loginPublic(dto.onlineId);
    this.setCookie(res, session.token, session.maxAgeMs);
    return session.user;
  }

  @Get('me')
  @UseGuards(SessionGuard)
  me(@CurrentUser() user: User) {
    return this.auth.toSessionUser(user);
  }

  @Post('logout')
  @HttpCode(204)
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie(SESSION_COOKIE, { path: '/' });
  }

  /** Apaga o usuário e os tokens guardados. */
  @Delete('account')
  @HttpCode(204)
  @UseGuards(SessionGuard)
  async deleteAccount(@CurrentUser() user: User, @Res({ passthrough: true }) res: Response) {
    await this.auth.unlink(user);
    res.clearCookie(SESSION_COOKIE, { path: '/' });
  }

  private setCookie(res: Response, token: string, maxAge: number) {
    res.cookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.config.get('COOKIE_SECURE', { infer: true }),
      maxAge,
      path: '/',
    });
  }
}
