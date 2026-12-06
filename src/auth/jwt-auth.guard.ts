import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { AuthenticatedRequest } from './current-user.decorator.js';

/** 自研 JWT 守卫（不引入 passport）：校验 Bearer token 并挂载 req.user */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly jwtService: JwtService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authorization: string = request.headers['authorization'] ?? '';
    const [scheme, token] = authorization.split(' ');
    if (scheme !== 'Bearer' || !token) {
      throw new UnauthorizedException('缺少访问令牌');
    }
    try {
      const payload = this.jwtService.verify<{ sub: number; username: string }>(
        token,
      );
      request.user = { id: payload.sub, username: payload.username };
    } catch {
      throw new UnauthorizedException('访问令牌无效或已过期');
    }
    return true;
  }
}
