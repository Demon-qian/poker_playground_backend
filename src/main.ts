import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // JWT_SECRET 缺失时 fail-fast（.env.example 不提供示例默认值）
  const config = app.get(ConfigService);
  if (!config.get<string>('JWT_SECRET')) {
    console.error('启动失败：缺少必需环境变量 JWT_SECRET');
    process.exit(1);
  }

  app.setGlobalPrefix('api');
  app.enableCors();
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
