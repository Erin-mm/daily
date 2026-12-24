#!/usr/bin/env bash
# 周五定时：采集 → AI 总结 → Obsidian →（可选）企微
set -eo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${DIR}/config.sh"
LOG_DIR="${HOME}/.cursor/weekly-reports"

export PATH="/usr/local/bin:/opt/homebrew/bin:${HOME}/.local/bin:/usr/bin:/bin:/usr/sbin:/sbin:${PATH:-}"

mkdir -p "$LOG_DIR"
exec >> "${LOG_DIR}/scheduled.log" 2>&1

echo "===== $(date '+%Y-%m-%d %H:%M:%S') weekly-report start ====="

MD_FILE=$("${DIR}/generate-weekly-report.sh")

WEBHOOK=$(jq -r '.wecomWebhook // ""' "$CONFIG")
if [[ -n "$WEBHOOK" ]]; then
  "${DIR}/notify-wecom.sh" "$MD_FILE" "$WEBHOOK" || echo "企微通知失败（已写 Obsidian）"
fi

if ! grep -qE '^[0-9]+、' "$MD_FILE" 2>/dev/null; then
  osascript -e 'display notification "周报已写入，但 AI 总结未生成" with title "周报" subtitle "请检查 agent login"'
fi

echo "===== done: ${MD_FILE} ====="
