import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { AuthUser } from '../auth/current-user.decorator.js';
import { BlackjackService } from './blackjack.service.js';
import type { BlackjackStateView } from './blackjack.service.js';
import type { BlackjackActionInput } from './dto/blackjack.dto.js';

/**
 * 接口层：只做路由、鉴权与参数透传，不含任何游戏逻辑。
 * 契约见 docs/api.md。
 */
@UseGuards(JwtAuthGuard)
@Controller('blackjack')
export class BlackjackController {
  constructor(private readonly blackjackService: BlackjackService) {}

  /** 开局 */
  @Post('sessions')
  start(@CurrentUser() user: AuthUser): Promise<BlackjackStateView> {
    return this.blackjackService.startGame(user.id);
  }

  /** 提交操作（hit / stand） */
  @Post('sessions/:sessionId/actions')
  act(
    @CurrentUser() user: AuthUser,
    @Param('sessionId') sessionId: string,
    @Body() body: BlackjackActionInput,
  ): Promise<BlackjackStateView> {
    return this.blackjackService.act(user.id, sessionId, body.action);
  }
}
