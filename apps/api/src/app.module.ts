import { BullModule } from '@nestjs/bullmq';
import { config as loadDotenv } from 'dotenv';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD, APP_PIPE } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import IORedis from 'ioredis';
import { ZodValidationPipe } from 'nestjs-zod';
import { AuthController } from './auth/auth.controller';
import { AuthService } from './auth/auth.service';
import { SessionGuard } from './auth/session.guard';
import { BacklogController } from './backlog/backlog.controller';
import { BacklogService } from './backlog/backlog.service';
import { CryptoService } from './common/crypto.service';
import { validateEnv, type Env } from './config/env';
import { DbModule } from './db/db.module';
import { HealthController } from './health.controller';
import { PsnService } from './psn/psn.service';
import { SyncController } from './sync/sync.controller';
import { SYNC_QUEUE, SyncProcessor } from './sync/sync.processor';
import { SyncRunner } from './sync/sync.runner';
import { SyncService } from './sync/sync.service';
import { CatalogService } from './titles/catalog.service';
import { IgdbService } from './titles/igdb.service';

// O driver da fila decide quais módulos sobem, então precisa ser lido antes dos decorators.
loadDotenv({ path: ['.env', '../../.env'], quiet: true });
const INLINE = process.env.QUEUE_DRIVER === 'inline';

const queueModules = INLINE
  ? []
  : [
      BullModule.forRootAsync({
        inject: [ConfigService],
        useFactory: (config: ConfigService<Env, true>) => ({
          connection: new IORedis(config.get('REDIS_URL', { infer: true }), { maxRetriesPerRequest: null }),
        }),
      }),
      BullModule.registerQueue({ name: SYNC_QUEUE }),
    ];

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv, envFilePath: ['.env', '../../.env'] }),
    DbModule,
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({ secret: config.get('JWT_SECRET', { infer: true }) }),
    }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    ...queueModules,
  ],
  controllers: [AuthController, SyncController, BacklogController, HealthController],
  providers: [
    { provide: APP_PIPE, useClass: ZodValidationPipe },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    CryptoService,
    PsnService,
    CatalogService,
    IgdbService,
    SyncService,
    SyncRunner,
    ...(INLINE ? [] : [SyncProcessor]),
    AuthService,
    BacklogService,
    SessionGuard,
  ],
})
export class AppModule {}
