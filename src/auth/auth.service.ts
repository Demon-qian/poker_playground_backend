import { BadRequestException, ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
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
    if (password.length < 6 || password.length > 72) {
      throw new BadRequestException('密码长度需在 6-72 个字符之间');
    }
    if (nickname.length < 1 || nickname.length > 50) {
      throw new BadRequestException('昵称长度需在 1-50 个字符之间');
    }

    const existing = await this.playersRepository.findOne({ where: { username } });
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
    const access_token = this.jwtService.sign({ sub: player.id, username: player.username });
    return {
      access_token,
      player: { id: player.id, username: player.username, nickname: player.nickname },
    };
  }
}
