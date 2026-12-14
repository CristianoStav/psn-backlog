import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, UseGuards } from '@nestjs/common';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { CurrentUser } from '../auth/session';
import { SessionGuard } from '../auth/session.guard';
import type { User } from '../db/schema';
import { BacklogService } from './backlog.service';

class StatusOverrideDto extends createZodDto(
  z.object({ status: z.enum(['ZERADO', 'PELA_METADE', 'NUNCA_JOGADO', 'SEM_FINAL']).nullable() }),
) {}

@Controller()
@UseGuards(SessionGuard)
export class BacklogController {
  constructor(private readonly backlog: BacklogService) {}

  @Get('dashboard')
  dashboard(@CurrentUser() user: User) {
    return this.backlog.dashboard(user);
  }

  /** Corrige o status de um jogo quando o detector erra. Envie null para voltar ao automático. */
  @Patch('titles/:titleId/status')
  setStatus(@CurrentUser() user: User, @Param('titleId', ParseUUIDPipe) titleId: string, @Body() dto: StatusOverrideDto) {
    return this.backlog.setOverride(user, titleId, dto.status);
  }
}
