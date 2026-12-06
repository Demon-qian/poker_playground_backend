import type { MigrationInterface, QueryRunner } from 'typeorm';
import {
  Table,
  TableColumn,
  TableForeignKey,
  TableIndex,
  TableUnique,
  TableCheck,
} from 'typeorm';

/**
 * 基线迁移：创建 player / game_record / blackjack_round / running_fast_round / player_game_stats。
 * 设计依据 docs/database.md（2026-11-18 定稿）：
 * - 全部整型主键/外键 INT UNSIGNED，两侧类型一致
 * - 时间列 datetime(3)，UTC
 * - 明细表以 game_record_id 作主键（1:1），外键 ON DELETE CASCADE
 * - game_record.session_id 唯一索引作结算幂等键
 * - player_game_stats 复合主键 + CHECK 约束
 */
export class Baseline1760000000000 implements MigrationInterface {
  name = 'Baseline1760000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.createTable(
      new Table({
        name: 'player',
        columns: [
          new TableColumn({
            name: 'id',
            type: 'int',
            unsigned: true,
            isPrimary: true,
            isGenerated: true,
            generationStrategy: 'increment',
          }),
          new TableColumn({
            name: 'username',
            type: 'varchar',
            length: '50',
            isUnique: true,
          }),
          new TableColumn({
            name: 'password_hash',
            type: 'varchar',
            length: '255',
          }),
          new TableColumn({ name: 'nickname', type: 'varchar', length: '50' }),
          new TableColumn({
            name: 'created_at',
            type: 'datetime',
            precision: 3,
            default: 'CURRENT_TIMESTAMP(3)',
          }),
          new TableColumn({
            name: 'updated_at',
            type: 'datetime',
            precision: 3,
            default: 'CURRENT_TIMESTAMP(3)',
            onUpdate: 'CURRENT_TIMESTAMP(3)',
          }),
        ],
      }),
      true,
    );

    await queryRunner.createTable(
      new Table({
        name: 'game_record',
        columns: [
          new TableColumn({
            name: 'id',
            type: 'int',
            unsigned: true,
            isPrimary: true,
            isGenerated: true,
            generationStrategy: 'increment',
          }),
          new TableColumn({
            name: 'session_id',
            type: 'varchar',
            length: '36',
          }),
          new TableColumn({ name: 'game_type', type: 'varchar', length: '20' }),
          new TableColumn({ name: 'player_id', type: 'int', unsigned: true }),
          new TableColumn({ name: 'result', type: 'varchar', length: '20' }),
          new TableColumn({
            name: 'started_at',
            type: 'datetime',
            precision: 3,
          }),
          new TableColumn({ name: 'ended_at', type: 'datetime', precision: 3 }),
          new TableColumn({
            name: 'created_at',
            type: 'datetime',
            precision: 3,
            default: 'CURRENT_TIMESTAMP(3)',
          }),
        ],
        uniques: [
          new TableUnique({
            name: 'uk_record_session',
            columnNames: ['session_id'],
          }),
        ],
        indices: [
          new TableIndex({
            name: 'idx_record_player_type_time',
            columnNames: ['player_id', 'game_type', 'created_at'],
          }),
          new TableIndex({
            name: 'idx_record_player_time',
            columnNames: ['player_id', 'created_at'],
          }),
        ],
        foreignKeys: [
          new TableForeignKey({
            name: 'fk_record_player',
            columnNames: ['player_id'],
            referencedTableName: 'player',
            referencedColumnNames: ['id'],
            onDelete: 'RESTRICT',
          }),
        ],
      }),
      true,
    );

    await queryRunner.createTable(
      new Table({
        name: 'blackjack_round',
        columns: [
          new TableColumn({
            name: 'game_record_id',
            type: 'int',
            unsigned: true,
            isPrimary: true,
          }),
          new TableColumn({ name: 'player_final_hand', type: 'json' }),
          new TableColumn({ name: 'dealer_final_hand', type: 'json' }),
          new TableColumn({ name: 'player_final_score', type: 'smallint' }),
          new TableColumn({ name: 'dealer_final_score', type: 'smallint' }),
        ],
        foreignKeys: [
          new TableForeignKey({
            name: 'fk_blackjack_round_record',
            columnNames: ['game_record_id'],
            referencedTableName: 'game_record',
            referencedColumnNames: ['id'],
            onDelete: 'CASCADE',
          }),
        ],
      }),
      true,
    );

    await queryRunner.createTable(
      new Table({
        name: 'running_fast_round',
        columns: [
          new TableColumn({
            name: 'game_record_id',
            type: 'int',
            unsigned: true,
            isPrimary: true,
          }),
          new TableColumn({ name: 'final_hand', type: 'json' }),
          new TableColumn({ name: 'opponents', type: 'json' }),
        ],
        foreignKeys: [
          new TableForeignKey({
            name: 'fk_running_fast_round_record',
            columnNames: ['game_record_id'],
            referencedTableName: 'game_record',
            referencedColumnNames: ['id'],
            onDelete: 'CASCADE',
          }),
        ],
      }),
      true,
    );

    await queryRunner.createTable(
      new Table({
        name: 'player_game_stats',
        columns: [
          new TableColumn({
            name: 'player_id',
            type: 'int',
            unsigned: true,
            isPrimary: true,
          }),
          new TableColumn({
            name: 'game_type',
            type: 'varchar',
            length: '20',
            isPrimary: true,
          }),
          new TableColumn({
            name: 'total_games',
            type: 'int',
            unsigned: true,
            default: 0,
          }),
          new TableColumn({
            name: 'win_count',
            type: 'int',
            unsigned: true,
            default: 0,
          }),
          new TableColumn({
            name: 'lose_count',
            type: 'int',
            unsigned: true,
            default: 0,
          }),
          new TableColumn({
            name: 'draw_count',
            type: 'int',
            unsigned: true,
            default: 0,
          }),
          new TableColumn({
            name: 'updated_at',
            type: 'datetime',
            precision: 3,
            default: 'CURRENT_TIMESTAMP(3)',
            onUpdate: 'CURRENT_TIMESTAMP(3)',
          }),
        ],
        checks: [
          new TableCheck({
            name: 'chk_stats_counts_non_negative',
            expression:
              'total_games >= 0 AND win_count >= 0 AND lose_count >= 0 AND draw_count >= 0',
          }),
          new TableCheck({
            name: 'chk_stats_sum_equals_total',
            expression: 'win_count + lose_count + draw_count = total_games',
          }),
        ],
        foreignKeys: [
          new TableForeignKey({
            name: 'fk_stats_player',
            columnNames: ['player_id'],
            referencedTableName: 'player',
            referencedColumnNames: ['id'],
            onDelete: 'RESTRICT',
          }),
        ],
      }),
      true,
    );

    // 注：TypeORM 的 MySQL driver 不会为 createTable 生成 CHECK 约束，这里显式补齐
    await queryRunner.query(
      `ALTER TABLE player_game_stats
         ADD CONSTRAINT chk_stats_counts_non_negative
         CHECK (total_games >= 0 AND win_count >= 0 AND lose_count >= 0 AND draw_count >= 0)`,
    );
    await queryRunner.query(
      `ALTER TABLE player_game_stats
         ADD CONSTRAINT chk_stats_sum_equals_total
         CHECK (win_count + lose_count + draw_count = total_games)`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable('player_game_stats', true, true, true);
    await queryRunner.dropTable('blackjack_round', true, true, true);
    await queryRunner.dropTable('running_fast_round', true, true, true);
    await queryRunner.dropTable('game_record', true, true, true);
    await queryRunner.dropTable('player', true, true, true);
  }
}
