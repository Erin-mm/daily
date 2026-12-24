#!/usr/bin/env bash
# 可选：企业微信 / 政务微信群机器人 Webhook（需单位开通，只发通知不改仓库）
set -euo pipefail

MD_FILE="${1:?markdown file}"
WEBHOOK="${2:?webhook url}"

if [[ ! -f "$MD_FILE" ]]; then
  echo "文件不存在: $MD_FILE" >&2
  exit 1
fi

# 企微 markdown 消息上限约 4096，保守截断
CONTENT=$(head -c 3500 "$MD_FILE")
TITLE=$(basename "$MD_FILE" .md)

PAYLOAD=$(jq -n \
  --arg title "周报 ${TITLE}" \
  --arg content "$CONTENT" \
  '{
    msgtype: "markdown",
    markdown: { content: ("## " + $title + "\n\n" + $content) }
  }')

curl -fsS -X POST "$WEBHOOK" \
  -H 'Content-Type: application/json' \
  -d "$PAYLOAD"

echo "已发送到企微/政务微信 Webhook"
