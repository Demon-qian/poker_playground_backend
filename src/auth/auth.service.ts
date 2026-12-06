import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Not } from 'typeorm';
import { randomBytes } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { Repository } from 'typeorm';
import { PlayerEntity } from '../player/player.entity.js';

export interface RegisterInput {
  username?: string;
  password?: string;
  nickname?: string;
}

export interface LoginInput {
  username?: string;
  password?: string;
}

export interface AuthResult {
  access_token: string;
  player: { id: number; username: string; nickname: string };
}

const BCRYPT_ROUNDS = 10;

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(PlayerEntity)
    private readonly playersRepository: Repository<PlayerEntity>,
    private readonly jwtService: JwtService,
  ) {}

  async register(input: RegisterInput): Promise<AuthResult> {
    // 用户名 trim 归一化；大小写不敏感由 utf8mb4_unicode_ci 排序规则保证
    const username = (input.username ?? '').trim();
    const nickname = (input.nickname ?? '').trim();
    const password = input.password ?? '';

    if (username.length < 2 || username.length > 50) {
      throw new BadRequestException('用户名长度需在 2-50 个字符之间');
    }
    // 注销保留前缀（2026-11-30 二期 P1）：注销账号占用 deleted_<id> 用户名，
    // 注册侧拒绝该前缀（大小写不敏感）保证注销改名永不冲突
    if (/^deleted_/i.test(username)) {
      throw new ConflictException('该用户名为保留前缀，不可注册');
    }
    if (password.length < 6 || password.length > 72) {
      throw new BadRequestException('密码长度需在 6-72 个字符之间');
    }
    if (nickname.length < 1 || nickname.length > 50) {
      throw new BadRequestException('昵称长度需在 1-50 个字符之间');
    }

    const existing = await this.playersRepository.findOne({
      where: { username },
    });
    if (existing) {
      throw new ConflictException('用户名已被占用');
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const player = await this.playersRepository.save(
      this.playersRepository.create({ username, nickname, passwordHash }),
    );
    return this.buildAuthResult(player);
  }

  async login(input: LoginInput): Promise<AuthResult> {
    const username = (input.username ?? '').trim();
    const password = input.password ?? '';
    // password_hash 列 select: false，登录时 addSelect 显式取
    const player = await this.playersRepository
      .createQueryBuilder('player')
      .addSelect('player.passwordHash')
      .where('player.username = :username', { username })
      .getOne();

    if (!player || !(await bcrypt.compare(password, player.passwordHash))) {
      throw new UnauthorizedException('用户名或密码错误');
    }
    return this.buildAuthResult(player);
  }

  private buildAuthResult(player: PlayerEntity): AuthResult {
    const access_token = this.jwtService.sign({
      sub: player.id,
      username: player.username,
    });
    return {
      access_token,
      player: {
        id: player.id,
        username: player.username,
        nickname: player.nickname,
      },
    };
  }

  /**
   * 注销账号（2026-11-30 二期 P1，方案见 docs/database.md「账号注销方案」）：
   * 匿名化 UPDATE，无 DDL——username → deleted_<playerId>、nickname → 已注销用户、
   * password_hash → 随机强密码重 bcrypt（原密码永久失效）；game_record / 明细 / 统计
   * 全部保留（记录不可变）。已签发 JWT 有效期内仍可用（无状态限制）：
   * 注销后进行中对局允许打完并正常结算（2026-11-30 D1 决策）。
   *
   * 幂等语义（2026-11-30 收尾整改）：**原子条件 UPDATE**——
   * WHERE id = ? AND username <> deleted_<id>，并发注销只有一个请求真正改写；
   * affected = 0 时再查一次区分「已注销（幂等成功，不重写哈希）」与「不存在（404）」。
   */
  async deleteAccount(playerId: number): Promise<{ deleted: true }> {
    const deletedUsername = `deleted_${playerId}`;
    const result = await this.playersRepository.update(
      { id: playerId, username: Not(deletedUsername) },
      {
        username: deletedUsername,
        nickname: '已注销用户',
        passwordHash: await bcrypt.hash(
          randomBytes(32).toString('hex'),
          BCRYPT_ROUNDS,
        ),
      },
    );
    if ((result.affected ?? 0) === 0) {
      const player = await this.playersRepository.findOne({
        where: { id: playerId },
      });
      if (!player) {
        throw new NotFoundException('账号不存在');
      }
      // 已注销（幂等成功，不重写哈希）
    }
    return { deleted: true };
  }
}
