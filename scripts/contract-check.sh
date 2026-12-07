#!/usr/bin/env bash
# 契约联动检查：backend 契约（api.md / kind 等）改动后，一键跑 frontend 的 lint + test
# 验证对侧兼容。前提：frontend 与 backend 同级目录（默认布局）且已 npm install。
# CI 侧跨仓库自动触发的 PAT 预埋见 .github/workflows/ci.yml 注释块。
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
echo "契约检查目标：$ROOT/frontend"
cd "$ROOT/frontend"
npm run lint
npm test
echo "frontend 契约检查通过"
