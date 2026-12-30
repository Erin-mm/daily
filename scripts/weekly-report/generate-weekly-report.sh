#!/usr/bin/env bash
# 手动 / 定时统一入口：采集 → AI 总结 → 写入 Obsidian（同周覆盖同一文件）
set -eo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${DIR}/config.sh"
LOG_DIR="${CACHE_DIR}"

export PATH="/usr/local/bin:/opt/homebrew/bin:${HOME}/.local/bin:/usr/bin:/bin:/usr/sbin:/sbin:${PATH:-}"

mkdir -p "$LOG_DIR"

WEEK_LABEL=$(date -v-monday +%Y-W%V)
JSON_FILE="${LOG_DIR}/raw/${WEEK_LABEL}.json"
MD_FILE=""

echo "▶ 开始生成本周周报（${WEEK_LABEL}）…"
echo "   同周多次运行会覆盖：${JSON_FILE}"

JSON_FILE=$("${DIR}/collect-commits.sh")
echo "✓ 采集完成：${JSON_FILE}"

MD_FILE=$("${DIR}/format-obsidian.sh" "$JSON_FILE")
echo "✓ 周报已写入：${MD_FILE}"

if grep -qE '^[0-9]+、' "$MD_FILE" 2>/dev/null; then
  echo "✓ AI 总结已生成"
else
  echo "⚠ AI 总结未生成：请在 Daily「设置 → 周报 AI Key」填写 WorkBuddy Code API Key，或查看 ${LOG_DIR}/ai/"
fi

if [[ "$(jq -r '.obsidian.notifyOnComplete // false' "$CONFIG")" == "true" ]]; then
  osascript -e "display notification \"${MD_FILE}\" with title \"周报已生成\" subtitle \"${WEEK_LABEL}\""
fi

echo "$MD_FILE"
