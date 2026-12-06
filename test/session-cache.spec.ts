import { describe, expect, it } from 'vitest';
import {
  FINISHED_VIEW_CACHE_LIMIT,
  LruCache,
} from '../src/common/session-cache.js';

describe('LruCache（终局视图重放缓存，二期 P2）', () => {
  it('超上限时淘汰最久未使用的条目', () => {
    const cache = new LruCache<string, number>(2);
    cache.set('a', 1);
    cache.set('b', 2);
    cache.set('c', 3); // 淘汰 a（最旧）
    expect(cache.has('a')).toBe(false);
    expect(cache.get('b')).toBe(2);
    expect(cache.get('c')).toBe(3);
    expect(cache.size).toBe(2);
  });

  it('get 命中刷新访问顺序：被刷新的条目不会被优先淘汰', () => {
    const cache = new LruCache<string, number>(2);
    cache.set('a', 1);
    cache.set('b', 2);
    cache.get('a'); // a 刷新为最新，b 成为最旧
    cache.set('c', 3); // 淘汰 b
    expect(cache.has('b')).toBe(false);
    expect(cache.get('a')).toBe(1);
    expect(cache.get('c')).toBe(3);
  });

  it('覆盖已有 key 不增加容量', () => {
    const cache = new LruCache<string, number>(2);
    cache.set('a', 1);
    cache.set('b', 2);
    cache.set('a', 10); // 覆盖 a
    expect(cache.size).toBe(2);
    expect(cache.get('a')).toBe(10);
    expect(cache.has('b')).toBe(true);
  });

  it('delete 移除条目', () => {
    const cache = new LruCache<string, number>(2);
    cache.set('a', 1);
    cache.delete('a');
    expect(cache.has('a')).toBe(false);
    expect(cache.size).toBe(0);
  });

  it('生产容量常量为 500', () => {
    expect(FINISHED_VIEW_CACHE_LIMIT).toBe(500);
  });
});
