import { Controller, Get, HttpCode, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/session';
import { SessionGuard } from '../auth/session.guard';
import type { User } from '../db/schema';
import { SyncService } from './sync.service';

@Controller('sync')
@UseGuards(SessionGuard)
export class SyncController {
  constructor(private readonly sync: SyncService) {}

  @Get('status')
  status(@CurrentUser() user: User) {
    return this.sync.toStatus(user);
  }

  /** Avança a sincronização (modo inline) e devolve o progresso. O front chama em loop. */
  @Post('step')
  @HttpCode(200)
  step(@CurrentUser() user: User) {
    return this.sync.step(user);
  }

  @Post()
  @HttpCode(202)
  request(@CurrentUser() user: User, @Query('force') force?: string) {
    return this.sync.request(user, force === 'true');
  }
}
