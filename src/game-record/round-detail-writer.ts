import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';

/** 各游戏对局明细快照的公共约定：首字段为表示法版本号 */
export interface RoundDetail {
  v: number;
}

/**
 * 游戏明细写入器接口：公共 game-record 模块只依赖此接口，
 * 各游戏模块实现并在模块初始化时注册，新增游戏不改公共代码。
 */
export interface RoundDetailWriter {
  readonly gameType: string;
  write(
    manager: EntityManager,
    gameRecordId: number,
    detail: RoundDetail,
  ): Promise<void>;
}

@Injectable()
export class RoundDetailWriterRegistry {
  private readonly writers = new Map<string, RoundDetailWriter>();

  register(writer: RoundDetailWriter): void {
    if (this.writers.has(writer.gameType)) {
      throw new Error(`游戏明细写入器重复注册：${writer.gameType}`);
    }
    this.writers.set(writer.gameType, writer);
  }

  get(gameType: string): RoundDetailWriter {
    const writer = this.writers.get(gameType);
    if (!writer) {
      throw new Error(`游戏明细写入器未注册：${gameType}`);
    }
    return writer;
  }
}
