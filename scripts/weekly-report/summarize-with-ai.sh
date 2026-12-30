#!/usr/bin/env bash
# 调用 WorkBuddy Code CN（ask 模式）生成周报总结。
set -eo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/config.sh"
INPUT="${1:?需要传入采集 JSON 路径}"

if [[ ! -f "$INPUT" ]]; then
  echo "文件不存在: $INPUT" >&2
  exit 1
fi

WEEK=$(jq -r '.week' "$INPUT")
AI_DIR="${CACHE_DIR}/ai"
mkdir -p "$AI_DIR"
CACHE_FILE="${AI_DIR}/${WEEK}.txt"
PROMPT_FILE="${AI_DIR}/${WEEK}.prompt.txt"
ERR_LOG="${AI_DIR}/${WEEK}.err.log"
RAW_FILE="${AI_DIR}/${WEEK}.raw.txt"

export DAILY_WEEKLY_PROMPT="${DAILY_WEEKLY_PROMPT:-${HOME}/Library/Application Support/daily/weekly-prompt.txt}"
python3 "${SCRIPT_DIR}/build-ai-prompt.py" < "$INPUT" > "$PROMPT_FILE"
PROMPT=$(cat "$PROMPT_FILE")
AI_MODEL=$(jq -r '.ai.model // ""' "$CONFIG")
KEY_FILE="${HOME}/Library/Application Support/daily/ai-key"

CLI="${DAILY_AI_CLI:-}"
if [[ -z "$CLI" ]]; then
  for candidate in "${HOME}/.codebuddy/bin/buddycn" "/usr/local/bin/buddycn"; do
    if [[ -x "$candidate" ]]; then
      CLI="$candidate"
      break
    fi
  done
fi
if [[ -z "$CLI" ]]; then
  CLI=$(command -v buddycn || command -v codebuddy || true)
fi
if [[ -z "$CLI" ]]; then
  echo "未找到 WorkBuddy Code CN CLI（buddycn）。请安装 CodeBuddy CN，或设置 DAILY_AI_CLI。" >&2
  exit 2
fi

AI_KEY="${DAILY_AI_API_KEY:-${CODEBUDDY_API_KEY:-}}"
if [[ -z "$AI_KEY" && -f "$KEY_FILE" ]]; then
  AI_KEY=$(tr -d '\r\n' < "$KEY_FILE")
fi
if [[ -z "$AI_KEY" ]]; then
  echo "未找到 WorkBuddy Code API Key。请在 Daily「设置 → 周报 AI Key」填写，或设置 CODEBUDDY_API_KEY。" >&2
  exit 3
fi

WORK_ARGS=(--cli -- -p --agent-mode ask)
[[ -n "$AI_MODEL" ]] && WORK_ARGS+=(--model "$AI_MODEL")

# 瞬时读取错误（如 EAGAIN）自动重试，避免偶发失败中断整份周报
MAX_ATTEMPTS=3
RAW_OUTPUT=""
EXIT_CODE=1
for ((attempt = 1; attempt <= MAX_ATTEMPTS; attempt++)); do
  set +e
  RAW_OUTPUT=$(CODEBUDDY_API_KEY="$AI_KEY" \
    CODEBUDDY_INTERNET_ENVIRONMENT="${CODEBUDDY_INTERNET_ENVIRONMENT:-internal}" \
    "$CLI" "${WORK_ARGS[@]}" "$PROMPT" < /dev/null 2>"$ERR_LOG")
  EXIT_CODE=$?
  set -e

  if [[ "$EXIT_CODE" -eq 0 ]]; then
    break
  fi

  if grep -Eqi 'Authentication required|Unauthorized|401|invalid.*(api.?key|token)|usage limit' "$ERR_LOG"; then
    unset AI_KEY
    echo "WorkBuddy Code API Key 认证失败或额度不足，详见 ${ERR_LOG}" >&2
    exit 3
  fi

  if grep -Eqi 'EAGAIN|resource temporarily unavailable|ECONNRESET|ETIMEDOUT|socket hang up' "$ERR_LOG" \
    && (( attempt < MAX_ATTEMPTS )); then
    sleep $((attempt * 2))
    continue
  fi
  break
done
unset AI_KEY

printf '%s\n' "$RAW_OUTPUT" > "$RAW_FILE"

# 提取编号行（macOS sed 需 -E）
FILTERED=$(printf '%s\n' "$RAW_OUTPUT" | sed -En '/^[0-9]+、/p')

if [[ -z "$FILTERED" ]]; then
  echo "AI 总结生成失败，详见 ${RAW_FILE} 与 ${ERR_LOG}" >&2
  exit 4
fi

printf '%s\n' "$FILTERED" > "$CACHE_FILE"
cat "$CACHE_FILE"
