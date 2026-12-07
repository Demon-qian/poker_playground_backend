#!/usr/bin/env bash
# API 级回归狗粮：注册 → 21点一局 → 跑得快一局 → 战绩/明细校验
#
# 用法（backend 目录下）：
#   bash scripts/dogfood.sh
#   BASE_URL=http://localhost:3000/api PREFIX=dogfood bash scripts/dogfood.sh
#   AUDIT=1 bash scripts/dogfood.sh   # 结束后追加 DB 级对账（npm run stats:audit）
#
# 已固化的契约要点（2026-12-07 首轮回归踩坑沉淀，详见 docs/api.md）：
#   1. 注册必填 nickname（1~50 字符）、username 2~50 字符
#   2. 21 点动作字段为 action（hit|stand）；跑得快为 type（play|pass）——不可混用
#   3. 跑得快非自由回合（freeTurn=false）不可任意出牌，脚本自动 pass
set -euo pipefail
API="${BASE_URL:-http://localhost:3000/api}"
PREFIX="${PREFIX:-dogfood}"
USER="${PREFIX}_$(date +%s)"

J() { node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{try{const o=JSON.parse(d);const v=eval('o'+process.argv[1]);console.log(v===undefined?'UND':typeof v==='object'?JSON.stringify(v):String(v))}catch(e){console.log('PARSE_ERR')}})" "$1"; }

echo "== 注册 =="
AUTH=$(curl -sf -X POST "$API/auth/register" -H 'Content-Type: application/json' \
  -d "{\"username\":\"$USER\",\"password\":\"dogfood1234\",\"nickname\":\"狗粮$USER\"}")
TOKEN=$(echo "$AUTH" | J ".access_token")
AH="Authorization: Bearer $TOKEN"
echo "user=$(echo "$AUTH" | J ".player.nickname") token=${TOKEN:0:16}..."

echo "== 21点 =="
BJ=$(curl -sf -X POST "$API/blackjack/sessions" -H "$AH")
BJID=$(echo "$BJ" | J ".sessionId")
echo "开局: score=$(echo "$BJ" | J ".playerScore") status=$(echo "$BJ" | J ".status")"
for _ in $(seq 1 10); do
  ST=$(echo "$BJ" | J ".status"); [ "$ST" = "finished" ] && break
  PS=$(echo "$BJ" | J ".playerScore")
  if [ "$PS" -ge 17 ] 2>/dev/null; then
    BJ=$(curl -sf -X POST "$API/blackjack/sessions/$BJID/actions" -H "$AH" -H 'Content-Type: application/json' -d '{"action":"stand"}')
  else
    BJ=$(curl -sf -X POST "$API/blackjack/sessions/$BJID/actions" -H "$AH" -H 'Content-Type: application/json' -d '{"action":"hit"}')
  fi
done
echo "终局: sessionId=$BJID status=$(echo "$BJ" | J ".status") result=$(echo "$BJ" | J ".result") player=$(echo "$BJ" | J ".playerScore") dealer=$(echo "$BJ" | J ".dealerScore")"

echo "== 跑得快 =="
RF=$(curl -sf -X POST "$API/running-fast/sessions" -H "$AH")
RFID=$(echo "$RF" | J ".sessionId")
echo "开局: hand=$(echo "$RF" | J ".playerHand.length") freeTurn=$(echo "$RF" | J ".freeTurn")"
for _ in $(seq 1 120); do
  ST=$(echo "$RF" | J ".status"); [ "$ST" = "finished" ] && break
  if [ "$(echo "$RF" | J ".freeTurn")" = "true" ]; then
    CARD=$(echo "$RF" | J ".playerHand[0].rank"); SUIT=$(echo "$RF" | J ".playerHand[0].suit")
    RF=$(curl -sf -X POST "$API/running-fast/sessions/$RFID/actions" -H "$AH" -H 'Content-Type: application/json' \
      -d "{\"type\":\"play\",\"cards\":[{\"rank\":\"$CARD\",\"suit\":\"$SUIT\"}]}")
    echo "  play $CARD"
  else
    RF=$(curl -sf -X POST "$API/running-fast/sessions/$RFID/actions" -H "$AH" -H 'Content-Type: application/json' -d '{"type":"pass"}')
    echo "  pass（跟随回合）"
  fi
done
echo "终局: sessionId=$RFID status=$(echo "$RF" | J ".status") result=$(echo "$RF" | J ".result")"

echo "== 落库校验 =="
echo "stats: $(curl -sf "$API/stats" -H "$AH")"
echo "records[0]: $(curl -sf "$API/game-records?page=1&pageSize=1" -H "$AH" | head -c 200)"
if [ "${AUDIT:-0}" = "1" ]; then
  echo "== DB 级对账 =="
  npm run stats:audit
fi
