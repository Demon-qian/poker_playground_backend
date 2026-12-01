/**
 * 终局视图重放缓存（二期 P2）：统一容量常量与 LRU 实现。
 *
 * 契约（docs/api.md）：缓存满后淘汰**最久未使用**的终局视图，
 * 被淘汰会话的重放返回 404（与服务重启失效同口径）；未淘汰会话重放仍返回终局视图。
 * 黑名单（blackjack）与跑得快两个 service 共用本实现，容量常量收敛一处。
 */

/** 终局视图重放缓存上限（每个游戏 service 各一份缓存） */
export const FINISHED_VIEW_CACHE_LIMIT = 500;

/** 轻量 LRU：利用 Map 的插入序实现淘汰（get 命中刷新为最新） */
export class LruCache<K, V> {
  private readonly map = new Map<K, V>();

  constructor(private readonly limit: number) {}

  /** 读取并刷新访问顺序（命中 = 最近使用） */
  get(key: K): V | undefined {
    if (!this.map.has(key)) {
      return undefined;
    }
    const value = this.map.get(key)!;
    this.map.delete(key);
    this.map.set(key, value);
    return value;
  }

  has(key: K): boolean {
    return this.map.has(key);
  }

  /** 写入（已存在则刷新顺序）；超上限时淘汰最久未使用的条目 */
  set(key: K, value: V): void {
    if (this.map.has(key)) {
      this.map.delete(key);
    } else if (this.map.size >= this.limit) {
      const oldest = this.map.keys().next().value;
      if (oldest !== undefined) {
        this.map.delete(oldest);
      }
    }
    this.map.set(key, value);
  }

  delete(key: K): void {
    this.map.delete(key);
  }

  get size(): number {
    return this.map.size;
  }
}
