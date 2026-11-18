import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller.js';
import { AuthModule } from './auth/auth.module.js';
import { BlackjackModule } from './blackjack/blackjack.module.js';
import { GameRecordModule } from './game-record/game-record.module.js';
import { PlayerModule } from './player/player.module.js';
import { RunningFastModule } from './running-fast/running-fast.module.js';
import { StatsModule } from './stats/stats.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        if (config.get<string>('DB_SYNCHRONIZE') === 'true') {
          throw new Error(
            'DB_SYNCHRONIZE 已废弃：建表一律走 TypeORM migration，禁止自动同步修改数据库结构',
          );
        }
        return {
          type: 'mysql' as const,
          host: config.get<string>('DB_HOST', 'localhost'),
          port: config.get<number>('DB_PORT', 3306),
          username: config.get<string>('DB_USERNAME'),
          password: config.get<string>('DB_PASSWORD'),
          database: config.get<string>('DB_DATABASE'),
          autoLoadEntities: true,
          // 已决策：固定 false，结构变更一律走迁移
          synchronize: false,
          // 列名 snake_case 由各实体 @Column({ name }) 显式声明（typeorm 1.x 已移除 SnakeNamingStrategy）
          timezone: 'Z',
        };
      },
    }),
    PlayerModule,
    AuthModule,
    GameRecordModule,
    StatsModule,
    BlackjackModule,
    RunningFastModule,
  ],
  controllers: [AppController],
  providers: [],
})
export class AppModule {}
