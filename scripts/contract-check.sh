#!/usr/bin/env bash
# 契约联动检查：backend 契约（api.md / kind 等）改动后，一键跑 frontend 的 lint + test + build
# 验证对侧兼容（含类型层面——build 才会暴露类型不兼容）。
# 用法：bash scripts/contract-check.sh [目标目录]，默认取同级 frontend 目录。
# 前提：对侧已 npm install，且已拉取最新 main（脚本会打印对侧 HEAD 供核对）。
# CI 侧跨仓库自动触发的 PAT 预埋见 .github/workflows/ci.yml 注释块。
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
TARGET="${1:-$ROOT/frontend}"
cd "$TARGET"
echo "契约检查目标：$TARGET（HEAD: $(git rev-parse --short HEAD)）"
npm run lint
npm test
npm run build
echo "frontend 契约检查通过"
