import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  E2E_DB_NAME,
  dropTestDatabase,
  prepareTestDatabase,
  queryTestDb,
  truncateTables,
} from './helpers/e2e-db.js';
import { RANK_VALUES } from '../src/running-fast/rules/types.js';
import { isRank } from '../src/common/cards/types.js';

// 必须在导入 AppModule 之前覆盖目标库：dotenv/@nestjs/config 不覆盖已有 process.env
process.env.DB_DATABASE = E2E_DB_NAME;

const { AppModule } = await import('../src/app.module.js');

interface AuthResult {
  access_token: string;
  player: { id: number; username: string; nickname: string };
}

let app: INestApplication;
let userSeq = 0;

beforeAll(async () => {
  await prepareTestDatabase();
  const moduleFixture = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  app = moduleFixture.createNestApplication();
  // 与 main.ts 保持一致（supertest 不经过 listen，前缀需手动设置）
  app.setGlobalPrefix('api');
  await app.init();
});

afterEach(async () => {
  await truncateTables();
});

afterAll(async () => {
  await app.close();
  await dropTestDatabase();
});

async function registerUser(username?: string): Promise<AuthResult> {
  userSeq += 1;
  const name = username ?? `e2e_user_${Date.now()}_${userSeq}`;
  const res = await request(app.getHttpServer())
    .post('/api/auth/register')
    .send({
      username: name,
      password: 'password123',
      nickname: `玩家${userSeq}`,
    });
  expect(res.status).toBe(201);
  return res.body as AuthResult;
}

describe('全链路 e2e（独立测试库 poker_playground_test）', () => {
  describe('health 与认证', () => {
    it('GET /api/health 返回 ok', async () => {
      const res = await request(app.getHttpServer()).get('/api/health');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ status: 'ok' });
    });

    it('注册成功返回 token 与玩家信息；重复注册 409；非法参数 400', async () => {
      const auth = await registerUser();
      expect(auth.access_token).toBeTruthy();
      expect(auth.player.username).toMatch(/^e2e_user_/);
      // 返回键集合白名单断言（杜绝 password_hash 等敏感字段泄漏）
      expect(Object.keys(auth.player).sort()).toEqual([
        'id',
        'nickname',
        'username',
      ]);

      // 重复注册（用户名唯一）
      const dup = await request(app.getHttpServer())
        .post('/api/auth/register')
        .send({
          username: auth.player.username,
          password: 'password123',
          nickname: 'x',
        });
      expect(dup.status).toBe(409);

      // 短密码
      const bad = await request(app.getHttpServer())
        .post('/api/auth/register')
        .send({ username: 'e2e_bad_pwd', password: '123', nickname: 'x' });
      expect(bad.status).toBe(400);

      // 用户名大小写不敏感（ci 排序规则）：换大小写注册同一名字仍 409
      const ci = await request(app.getHttpServer())
        .post('/api/auth/register')
        .send({
          username: auth.player.username.toUpperCase(),
          password: 'password123',
          nickname: 'x',
        });
      expect(ci.status).toBe(409);
    });

    it('登录成功；密码错误 401', async () => {
      const auth = await registerUser();
      const ok = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ username: auth.player.username, password: 'password123' });
      expect(ok.status).toBe(201);
      expect(ok.body.access_token).toBeTruthy();

      const wrong = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ username: auth.player.username, password: 'wrong-password' });
      expect(wrong.status).toBe(401);
    });

    it('受保护接口：无 token 401，伪造 token 401', async () => {
      const none = await request(app.getHttpServer()).get('/api/stats');
      expect(none.status).toBe(401);

      const forged = await request(app.getHttpServer())
        .get('/api/stats')
        .set('Authorization', 'Bearer not-a-real-token');
      expect(forged.status).toBe(401);
    });
  });

  describe('21 点全链路', () => {
    /** 开一个需要真人操作的 21 点会话；天牌开局即终局也会结算落库，返回尝试局数供落库断言 */
    async function startPlayableBlackjack(
      token: string,
    ): Promise<{ sessionId: string; attempts: number }> {
      for (let i = 1; i <= 20; i++) {
        const res = await request(app.getHttpServer())
          .post('/api/blackjack/sessions')
          .set('Authorization', `Bearer ${token}`);
        expect(res.status).toBe(201);
        if (res.body.status === 'player_turn') {
          return { sessionId: res.body.sessionId as string, attempts: i };
        }
      }
      throw new Error('连续 20 局天牌，概率异常');
    }

    it('开局 → 非法操作 400 → stand 终局 → 落库与统计一致', async () => {
      const auth = await registerUser();
      const { sessionId, attempts } = await startPlayableBlackjack(
        auth.access_token,
      );

      // 非法动作类型 400，会话不受影响
      const bogus = await request(app.getHttpServer())
        .post(`/api/blackjack/sessions/${sessionId}/actions`)
        .set('Authorization', `Bearer ${auth.access_token}`)
        .send({ action: 'bogus_action' });
      expect(bogus.status).toBe(400);

      // stand 结算
      const final = await request(app.getHttpServer())
        .post(`/api/blackjack/sessions/${sessionId}/actions`)
        .set('Authorization', `Bearer ${auth.access_token}`)
        .send({ action: 'stand' });
      expect(final.status).toBe(201);
      expect(final.body.status).toBe('finished');
      expect(['win', 'lose', 'draw']).toContain(final.body.result);
      expect(final.body.dealerHand.length).toBeGreaterThanOrEqual(2);
      expect(final.body.dealerScore).not.toBeNull();

      // 终局后同名玩家重放 act → 200 幂等返回同一终局视图（P1-4：不再 404/400）
      const again = await request(app.getHttpServer())
        .post(`/api/blackjack/sessions/${sessionId}/actions`)
        .set('Authorization', `Bearer ${auth.access_token}`)
        .send({ action: 'hit' });
      expect(again.status).toBe(201);
      expect(again.body).toEqual(final.body);

      // 落库与统计（此前天牌重开的终局局也各落一条；重放不重复落库）
      const records = await request(app.getHttpServer())
        .get('/api/game-records?game_type=blackjack')
        .set('Authorization', `Bearer ${auth.access_token}`);
      expect(records.status).toBe(200);
      expect(records.body.items).toHaveLength(attempts);
      expect(records.body.items[0].result).toBe(final.body.result);
      expect(records.body.next_cursor).toBeNull();

      const stats = await request(app.getHttpServer())
        .get('/api/stats')
        .set('Authorization', `Bearer ${auth.access_token}`);
      expect(stats.status).toBe(200);
      expect(stats.body).toHaveLength(1);
      expect(stats.body[0]).toMatchObject({
        game_type: 'blackjack',
        total_games: attempts,
        [`${final.body.result}_count`]: 1,
      });
    });

    it('不能操作他人的对局（403）', async () => {
      const owner = await registerUser();
      const stranger = await registerUser();
      const { sessionId } = await startPlayableBlackjack(owner.access_token);

      const res = await request(app.getHttpServer())
        .post(`/api/blackjack/sessions/${sessionId}/actions`)
        .set('Authorization', `Bearer ${stranger.access_token}`)
        .send({ action: 'stand' });
      expect(res.status).toBe(403);
    });

    it('并发重复操作同一会话：恰好一次结算，game_record 只落一条（P1-2 / 幂等）', async () => {
      const auth = await registerUser();
      const { sessionId } = await startPlayableBlackjack(auth.access_token);

      // supertest 对 4xx 响应也会 resolve。并发窗口下第二个请求或命中终局幂等重放（201），
      // 或落在「已置终态但落库未完成」的瞬态窗口（400 对局已结束）；不变量是恰好一次结算
      const statuses = await Promise.all([
        request(app.getHttpServer())
          .post(`/api/blackjack/sessions/${sessionId}/actions`)
          .set('Authorization', `Bearer ${auth.access_token}`)
          .send({ action: 'stand' })
          .then((res) => res.status),
        request(app.getHttpServer())
          .post(`/api/blackjack/sessions/${sessionId}/actions`)
          .set('Authorization', `Bearer ${auth.access_token}`)
          .send({ action: 'stand' })
          .then((res) => res.status),
      ]);
      statuses.sort((a, b) => a - b);
      expect(statuses[0]).toBe(201);
      expect([201, 400]).toContain(statuses[1]);

      // 按 sessionId 过滤（开局的天牌重开也会落库，全表计数会误伤）
      const rows = await queryTestDb<{ session_id: string; result: string }>(
        'SELECT session_id, result FROM game_record WHERE session_id = ?',
        [sessionId],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].session_id).toBe(sessionId);
    });

    it('session_id 唯一索引兜底：DB 级重复插入被拒绝', async () => {
      const auth = await registerUser();
      const { sessionId } = await startPlayableBlackjack(auth.access_token);
      await request(app.getHttpServer())
        .post(`/api/blackjack/sessions/${sessionId}/actions`)
        .set('Authorization', `Bearer ${auth.access_token}`)
        .send({ action: 'stand' });

      const rows = await queryTestDb<{ id: number; session_id: string }>(
        'SELECT id, session_id FROM game_record LIMIT 1',
      );
      await expect(
        queryTestDb(
          `INSERT INTO game_record (session_id, game_type, player_id, result, started_at, ended_at)
           VALUES (?, 'blackjack', 999999, 'win', NOW(3), NOW(3))`,
          [rows[0].session_id],
        ),
      ).rejects.toMatchObject({ code: 'ER_DUP_ENTRY' });
    });
  });

  describe('历史记录游标分页', () => {
    it('limit 分页 → before_id 翻页 → 翻到底 next_cursor 为空，越界游标返回空页', async () => {
      const auth = await registerUser();
      // 完成 5 局 21 点（天牌开局即终局也会结算落库，每次循环恰好落 1 条）
      for (let i = 0; i < 5; i++) {
        const res = await request(app.getHttpServer())
          .post('/api/blackjack/sessions')
          .set('Authorization', `Bearer ${auth.access_token}`);
        expect(res.status).toBe(201);
        if (res.body.status === 'player_turn') {
          const stand = await request(app.getHttpServer())
            .post(`/api/blackjack/sessions/${res.body.sessionId}/actions`)
            .set('Authorization', `Bearer ${auth.access_token}`)
            .send({ action: 'stand' });
          expect(stand.status).toBe(201);
          expect(stand.body.status).toBe('finished');
        }
      }

      // 第一页：limit=2，按 id 降序，有下一页游标
      const page1 = await request(app.getHttpServer())
        .get('/api/game-records?limit=2')
        .set('Authorization', `Bearer ${auth.access_token}`);
      expect(page1.status).toBe(200);
      expect(page1.body.items).toHaveLength(2);
      const page1Ids = page1.body.items.map((item: { id: number }) => item.id);
      expect(page1Ids[0]).toBeGreaterThan(page1Ids[1]);
      expect(page1.body.next_cursor).not.toBeNull();
      expect(page1.body.next_cursor).toBe(page1Ids[1]);

      // 第二页：游标语义为"取 id < next_cursor 的记录"
      const cursor1 = page1.body.next_cursor as number;
      const page2 = await request(app.getHttpServer())
        .get(`/api/game-records?limit=2&before_id=${cursor1}`)
        .set('Authorization', `Bearer ${auth.access_token}`);
      expect(page2.status).toBe(200);
      expect(page2.body.items).toHaveLength(2);
      expect(page2.body.items[0].id).toBeLessThan(cursor1);
      expect(page2.body.next_cursor).not.toBeNull();

      // 第三页（最后一页）：剩 1 条，翻到底游标为空
      const cursor2 = page2.body.next_cursor as number;
      const page3 = await request(app.getHttpServer())
        .get(`/api/game-records?limit=2&before_id=${cursor2}`)
        .set('Authorization', `Bearer ${auth.access_token}`);
      expect(page3.status).toBe(200);
      expect(page3.body.items).toHaveLength(1);
      expect(page3.body.next_cursor).toBeNull();

      // 三页拼接 = 5 条且无重复、降序完整
      const allIds = [
        ...page1.body.items,
        ...page2.body.items,
        ...page3.body.items,
      ].map((item: { id: number }) => item.id);
      expect(new Set(allIds).size).toBe(5);
      expect([...allIds].sort((a, b) => b - a)).toEqual(allIds);

      // 越界游标（最后一页末条 id）返回空页
      const empty = await request(app.getHttpServer())
        .get(`/api/game-records?limit=2&before_id=${allIds[allIds.length - 1]}`)
        .set('Authorization', `Bearer ${auth.access_token}`);
      expect(empty.status).toBe(200);
      expect(empty.body.items).toHaveLength(0);
      expect(empty.body.next_cursor).toBeNull();
    });
  });

  describe('跑得快全链路', () => {
    interface RfView {
      sessionId: string;
      status: 'player_turn' | 'finished';
      playerHand: Array<{ rank: string; suit: string }>;
      table: {
        seat: string;
        cards: Array<{ rank: string; suit: string }>;
        kind: string;
      } | null;
      freeTurn: boolean;
      result: string | null;
      revealedHands: Record<
        string,
        Array<{ rank: string; suit: string }>
      > | null;
    }

    async function rfAct(token: string, sessionId: string, body: object) {
      return request(app.getHttpServer())
        .post(`/api/running-fast/sessions/${sessionId}/actions`)
        .set('Authorization', `Bearer ${token}`)
        .send(body);
    }

    it('自由出牌权时过牌 400；非法牌 400；对局可打到终局且落库统计一致', async () => {
      const auth = await registerUser();

      const started = await request(app.getHttpServer())
        .post('/api/running-fast/sessions')
        .set('Authorization', `Bearer ${auth.access_token}`);
      expect(started.status).toBe(201);
      let view = started.body as RfView;
      expect(view.playerHand).toHaveLength(16);
      expect(view.freeTurn).toBe(true);
      expect(view.table).toBeNull();

      // 自由出牌权时过牌 400
      const illegalPass = await rfAct(auth.access_token, view.sessionId, {
        type: 'pass',
      });
      expect(illegalPass.status).toBe(400);

      // 出手里没有的牌 400
      const ghost = await rfAct(auth.access_token, view.sessionId, {
        type: 'play',
        cards: [{ rank: '2', suit: 'X' }],
      });
      expect(ghost.status).toBe(400);

      // 打到终局：自由权出最小单张；被压时先试压单张，压不起则过
      for (let i = 0; i < 60 && view.status !== 'finished'; i++) {
        let res;
        if (view.freeTurn) {
          res = await rfAct(auth.access_token, view.sessionId, {
            type: 'play',
            cards: [view.playerHand[0]],
          });
        } else {
          const tableCards = view.table?.cards ?? [];
          // 未知点数直接失败，不静默降级为 0（防止规则漂移被掩盖）
          for (const tableCard of tableCards) {
            expect(isRank(tableCard.rank)).toBe(true);
          }
          const tableMax = Math.max(
            ...tableCards.map((c) =>
              isRank(c.rank) ? RANK_VALUES[c.rank] : Number.NaN,
            ),
          );
          const card = view.playerHand.find(
            (c) => isRank(c.rank) && RANK_VALUES[c.rank] > tableMax,
          );
          res = card
            ? await rfAct(auth.access_token, view.sessionId, {
                type: 'play',
                cards: [card],
              })
            : await rfAct(auth.access_token, view.sessionId, { type: 'pass' });
          if (res.status === 400) {
            res = await rfAct(auth.access_token, view.sessionId, {
              type: 'pass',
            });
          }
        }
        expect(res.status).toBe(201);
        view = res.body as RfView;
      }
      expect(view.status).toBe('finished');
      expect(['win', 'lose']).toContain(view.result);
      expect(view.revealedHands).not.toBeNull();

      // 落库：1 条记录 + 明细 + 统计一致
      const detailRows = await queryTestDb<{
        game_record_id: number;
        final_hand: string;
      }>('SELECT game_record_id, final_hand FROM running_fast_round');
      expect(detailRows).toHaveLength(1);
      const records = await request(app.getHttpServer())
        .get('/api/game-records?game_type=running-fast')
        .set('Authorization', `Bearer ${auth.access_token}`);
      expect(records.body.items).toHaveLength(1);
      expect(records.body.items[0].result).toBe(view.result);

      const stats = await request(app.getHttpServer())
        .get('/api/stats')
        .set('Authorization', `Bearer ${auth.access_token}`);
      expect(stats.body).toHaveLength(1);
      expect(stats.body[0]).toMatchObject({
        game_type: 'running-fast',
        total_games: 1,
        [`${view.result}_count`]: 1,
      });
    });
  });

  describe('账号注销全链路（二期 P1，D1 决策：注销后对局打完并正常结算）', () => {
    it('注销匿名化 → 旧 token 可打完进行中对局并正常落库 → 原用户名重新注册后历史不串台', async () => {
      // 1. 注册专用账号并开局
      const auth = await registerUser(`doomed_${Date.now()}_${userSeq}`);
      const started = await request(app.getHttpServer())
        .post('/api/blackjack/sessions')
        .set('Authorization', `Bearer ${auth.access_token}`);
      expect(started.status).toBe(201);

      // 2. 注销（匿名化）
      const del = await request(app.getHttpServer())
        .delete('/api/auth/account')
        .set('Authorization', `Bearer ${auth.access_token}`);
      expect(del.status).toBe(200);
      expect(del.body).toEqual({ deleted: true });

      // 3. D1：旧 token 有效期内继续 act——直接 stand（确定性终局，无 hit 爆牌抖动），正常落库
      const final = await request(app.getHttpServer())
        .post(`/api/blackjack/sessions/${started.body.sessionId}/actions`)
        .set('Authorization', `Bearer ${auth.access_token}`)
        .send({ action: 'stand' });
      expect(final.status).toBe(201);
      expect(final.body.status).toBe('finished');
      // DB 实查：该对局已落库且挂在原 player_id 下
      const db = await queryTestDb(
        `SELECT player_id, result FROM game_record WHERE session_id = '${started.body.sessionId}'`,
      );
      expect(db[0].player_id).toBe(auth.player.id);

      // 4. 原用户名重新注册成功（唯一约束已释放），且拿到不同的 player_id
      const reReg = await request(app.getHttpServer())
        .post('/api/auth/register')
        .send({
          username: auth.player.username,
          password: 'password123',
          nickname: '新住户',
        });
      expect(reReg.status).toBe(201);
      expect(reReg.body.player.id).not.toBe(auth.player.id);

      // 5. 历史/统计互不串台：原 player 的记录保留，新账号统计为空
      const dbRows = await queryTestDb(
        `SELECT player_id FROM game_record WHERE player_id = ${auth.player.id}`,
      );
      expect(dbRows.length).toBeGreaterThan(0);
      const newStats = await request(app.getHttpServer())
        .get('/api/stats')
        .set('Authorization', `Bearer ${reReg.body.access_token}`);
      expect(newStats.status).toBe(200);
      expect(newStats.body).toEqual([]);

      // 6. 重复注销幂等：再次注销直接成功
      const again = await request(app.getHttpServer())
        .delete('/api/auth/account')
        .set('Authorization', `Bearer ${auth.access_token}`);
      expect(again.status).toBe(200);
      expect(again.body).toEqual({ deleted: true });
    });

    it('注册拒绝 deleted_ 保留前缀（大小写不敏感）', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/auth/register')
        .send({
          username: 'DELETED_999',
          password: 'password123',
          nickname: 'x',
        });
      expect(res.status).toBe(409);
    });
  });
});
