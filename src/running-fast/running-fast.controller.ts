import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { AuthUser } from '../auth/current-user.decorator.js';
import { RunningFastService } from './running-fast.service.js';
import type { RunningFastStateView } from './running-fast.service.js';
import type { RunningFastActionInput } from './dto/running-fast.dto.js';

/**
 * 接口层：只做路由、鉴权与参数透传，不含任何游戏逻辑。
 * 契约见 docs/api.md。
 */
@UseGuards(JwtAuthGuard)
@Controller('running-fast')
export class RunningFastController {
  constructor(private readonly runningFastService: RunningFastService) {}

  /** 开局 */
  @Post('sessions')
  start(@CurrentUser() user: AuthUser): Promise<RunningFastStateView> {
    return this.runningFastService.startGame(user.id);
  }

  /** 提交动作（出牌 / 过牌），响应已推进 bot 行动到真人回合或终局 */
  @Post('sessions/:sessionId/actions')
  act(
    @CurrentUser() user: AuthUser,
    @Param('sessionId') sessionId: string,
    @Body() body: RunningFastActionInput,
  ): Promise<RunningFastStateView> {
    return this.runningFastService.act(user.id, sessionId, body);
  }
}
