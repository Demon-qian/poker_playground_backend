import { BadRequestException, ConflictException, UnauthorizedException } from '@nestjs/common';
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
  };
  let jwtService: { sign: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    playersRepository = {
      findOne: vi.fn(),
      save: vi.fn(async (player: Partial<PlayerEntity>) => ({ ...player, id: 1 })),
      create: vi.fn((data: Partial<PlayerEntity>) => data),
      createQueryBuilder: vi.fn(),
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
});
