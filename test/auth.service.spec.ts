import { BadRequestException, ConflictException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Repository } from 'typeorm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService, type LoginInput, type RegisterInput } from '../src/auth/auth.service.js';
import { PlayerEntity } from '../src/player/player.entity.js';

describe('AuthService', () => {
  let service: AuthService;
  let playersRepository: {
    findOne: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    createQueryBuilder: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
  };
  let jwtService: { sign: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    playersRepository = {
      findOne: vi.fn(),
      save: vi.fn(async (player: Partial<PlayerEntity>) => ({ ...player, id: 1 })),
      create: vi.fn((data: Partial<PlayerEntity>) => data),
      createQueryBuilder: vi.fn(),
      update: vi.fn(async () => ({})),
    };
    jwtService = { sign: vi.fn(() => 'signed-token') };
    service = new AuthService(
      playersRepository as unknown as Repository<PlayerEntity>,
      jwtService as unknown as JwtService,
    );
  });

  describe('register', () => {
    it('归一化用户名并返回 token', async () => {
      playersRepository.findOne.mockResolvedValue(null);
      const input: RegisterInput = { username: '  alice ', password: 'secret123', nickname: '爱丽丝' };

      const result = await service.register(input);

      expect(playersRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ username: 'alice', nickname: '爱丽丝' }),
      );
      expect(result.access_token).toBe('signed-token');
      expect(result.player).toEqual({ id: 1, username: 'alice', nickname: '爱丽丝' });
      // 密码已哈希，不回传明文
      expect((playersRepository.save.mock.calls[0] as unknown[])[0]).not.toHaveProperty('password');
    });

    it('用户名重复时抛 ConflictException', async () => {
      playersRepository.findOne.mockResolvedValue({ id: 9, username: 'alice' });
      await expect(
        service.register({ username: 'alice', password: 'secret123', nickname: 'x' }),
      ).rejects.toThrow(ConflictException);
    });

    it('参数不合法时抛 BadRequestException', async () => {
      await expect(
        service.register({ username: 'a', password: 'secret123', nickname: 'x' }),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.register({ username: 'alice', password: '12345', nickname: 'x' }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('login', () => {
    it('密码正确时返回 token', async () => {
      const hash = await import('bcryptjs').then((bcrypt) => bcrypt.hash('secret123', 10));
      const queryBuilder = {
        addSelect: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        getOne: vi.fn(async () => ({
          id: 1,
          username: 'alice',
          nickname: '爱丽丝',
          passwordHash: hash,
        })),
      };
      playersRepository.createQueryBuilder.mockReturnValue(queryBuilder);
      const input: LoginInput = { username: 'alice', password: 'secret123' };

      const result = await service.login(input);

      expect(result.access_token).toBe('signed-token');
      expect(result.player.username).toBe('alice');
    });

    it('用户不存在或密码错误时抛 UnauthorizedException', async () => {
      const queryBuilder = {
        addSelect: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        getOne: vi.fn(async () => null),
      };
      playersRepository.createQueryBuilder.mockReturnValue(queryBuilder);

      await expect(service.login({ username: 'ghost', password: 'whatever' })).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  describe('register（注销保留前缀，2026-11-30 二期 P1）', () => {
    it('拒绝 deleted_ 前缀（大小写不敏感）', async () => {
      playersRepository.findOne.mockResolvedValue(null);
      await expect(
        service.register({ username: 'deleted_5', password: 'secret123', nickname: 'x' }),
      ).rejects.toThrow(ConflictException);
      await expect(
        service.register({ username: 'DELETED_5', password: 'secret123', nickname: 'x' }),
      ).rejects.toThrow(ConflictException);
      await expect(
        service.register({ username: 'Deleted_abc', password: 'secret123', nickname: 'x' }),
      ).rejects.toThrow(ConflictException);
      expect(playersRepository.save).not.toHaveBeenCalled();
    });
  });

  describe('deleteAccount（二期 P1，方案见 docs/database.md）', () => {
    it('匿名化本人账号：username/nickname/password_hash 按方案 UPDATE', async () => {
      playersRepository.findOne.mockResolvedValue({
        id: 5,
        username: 'alice',
        nickname: '爱丽丝',
        passwordHash: 'old-hash',
      });
      const result = await service.deleteAccount(5);
      expect(result).toEqual({ deleted: true });
      expect(playersRepository.update).toHaveBeenCalledTimes(1);
      const payload = playersRepository.update.mock.calls[0][1] as Record<string, string>;
      expect(payload.username).toBe('deleted_5');
      expect(payload.nickname).toBe('已注销用户');
      // 新哈希与旧哈希不同（随机强密码重 bcrypt），且无法由原密码推出
      expect(payload.passwordHash).not.toBe('old-hash');
    });

    it('重复注销幂等：已为 deleted_<id> 时直接成功，不再重写哈希', async () => {
      playersRepository.findOne.mockResolvedValue({
        id: 5,
        username: 'deleted_5',
        nickname: '已注销用户',
        passwordHash: 'anon-hash',
      });
      const result = await service.deleteAccount(5);
      expect(result).toEqual({ deleted: true });
      expect(playersRepository.update).not.toHaveBeenCalled();
    });

    it('账号不存在时抛 NotFoundException', async () => {
      playersRepository.findOne.mockResolvedValue(null);
      await expect(service.deleteAccount(999)).rejects.toThrow(NotFoundException);
    });

    it('注销后原密码登录 401（密码哈希已被随机密码替换）', async () => {
      // 注销：真实 bcrypt 生成随机新哈希
      playersRepository.findOne.mockResolvedValueOnce({
        id: 5,
        username: 'alice',
        nickname: '爱丽丝',
        passwordHash: 'old-hash',
      });
      await service.deleteAccount(5);
      const newHash = (playersRepository.update.mock.calls[0][1] as Record<string, string>)
        .passwordHash;

      // 原密码登录：查询返回匿名化后的玩家，compare(原密码, 新哈希) 必为 false
      const queryBuilder = {
        addSelect: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        getOne: vi.fn(async () => ({
          id: 5,
          username: 'deleted_5',
          nickname: '已注销用户',
          passwordHash: newHash,
        })),
      };
      playersRepository.createQueryBuilder.mockReturnValue(queryBuilder);
      await expect(
        service.login({ username: 'alice', password: 'secret123' }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });
});
