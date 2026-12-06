import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';

const envPath = fileURLToPath(new URL('../../.env', import.meta.url));

/**
 * 极简 .env 加载（不覆盖已存在的环境变量），供 data-source 与测试辅助共用。
 * 基于 dotenv（@nestjs/config 的同源传递依赖，已提升为显式依赖）：
 * 支持 export KEY= 前缀、行内注释与引号值；.env 缺失时静默跳过。
 * 路径可注入：默认仓库根 .env，测试传临时文件验证加载行为（环境无关）。
 */
export function loadEnvFile(filePath: string = envPath): void {
  config({ path: filePath, override: false });
}
