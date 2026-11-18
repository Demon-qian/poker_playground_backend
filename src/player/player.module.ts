import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PlayerEntity } from './player.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([PlayerEntity])],
})
export class PlayerModule {}
