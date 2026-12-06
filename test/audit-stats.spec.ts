import { describe, expect, it } from 'vitest';
import { findMismatches, n } from '../src/database/audit-stats.js';
import type { MismatchRow } from '../src/database/audit-stats.js';

function row(
  partial: Partial<MismatchRow> & { player_id: number; game_type: string },
): MismatchRow {
  return {
    record_total: 1,
    record_win: 0,
    record_lose: 0,
    record_draw: 0,
    stats_total: 1,
    stats_win: 0,
    stats_lose: 0,
    stats_draw: 0,
    ...partial,
  };
}

describe('audit-stats 对账口径（纯函数）', () => {
  it('n() 将 NULL 与 DECIMAL 字符串统一转数值', () => {
    expect(n(null)).toBe(0);
    expect(n('12')).toBe(12);
    expect(n(5)).toBe(5);
  });

  it('一致行返回空数组', () => {
    const rows = [
      row({ player_id: 1, game_type: 'blackjack' }),
      row({
        player_id: 2,
        game_type: 'running-fast',
        record_total: '3',
        record_win: 2,
        record_lose: '1',
        stats_total: 3,
        stats_win: '2',
        stats_lose: 1,
      }),
    ];
    expect(findMismatches(rows)).toEqual([]);
  });

  it('记录侧有而统计侧缺（stats 列全 NULL）判为不一致', () => {
    const rows = [
      row({
        player_id: 1,
        game_type: 'blackjack',
        stats_total: null,
        stats_win: null,
        stats_lose: null,
        stats_draw: null,
      }),
    ];
    expect(findMismatches(rows)).toEqual(rows);
  });

  it('统计侧有而记录侧缺（record 列全 NULL）判为不一致', () => {
    const rows = [
      row({
        player_id: 2,
        game_type: 'running-fast',
        record_total: null,
        record_win: null,
        record_lose: null,
        record_draw: null,
      }),
    ];
    expect(findMismatches(rows)).toEqual(rows);
  });

  it('任一分项不一致即命中（win 多计场景）', () => {
    const rows = [
      row({
        player_id: 3,
        game_type: 'blackjack',
        record_win: 2,
        stats_win: 1,
      }),
    ];
    expect(findMismatches(rows)).toEqual(rows);
  });

  it('四项全对齐即使 DECIMAL 字符串与数字混排也一致', () => {
    const rows = [
      row({
        player_id: 4,
        game_type: 'blackjack',
        record_total: '7',
        record_win: '4',
        record_lose: '2',
        record_draw: '1',
        stats_total: 7,
        stats_win: 4,
        stats_lose: 2,
        stats_draw: 1,
      }),
    ];
    expect(findMismatches(rows)).toEqual([]);
  });
});
