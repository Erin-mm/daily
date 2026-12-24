#!/usr/bin/env bash
# 调用 Cursor Agent（只读 ask 模式）生成周报总结。
set -eo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/config.sh"
INPUT="${1:?需要传入采集 JSON 路径}"

if [[ ! -f "$INPUT" ]]; then
  echo "文件不存在: $INPUT" >&2
  exit 1
fi

WEEK=$(jq -r '.week' "$INPUT")
CACHE_DIR="${HOME}/.cursor/weekly-reports/ai"
mkdir -p "$CACHE_DIR"
CACHE_FILE="${CACHE_DIR}/${WEEK}.txt"
PROMPT_FILE="${CACHE_DIR}/${WEEK}.prompt.txt"

python3 "${SCRIPT_DIR}/build-ai-prompt.py" < "$INPUT" > "$PROMPT_FILE"

AGENT_BIN=$(jq -r '.ai.agentBin // "agent"' "$CONFIG")
AGENT_MODE=$(jq -r '.ai.mode // "ask"' "$CONFIG")
AGENT_MODEL=$(jq -r '.ai.model // ""' "$CONFIG")

if ! command -v "$AGENT_BIN" &>/dev/null; then
  echo "未找到 Cursor Agent CLI（${AGENT_BIN}）。请安装并执行：agent login" >&2
  exit 2
fi

# status 文本里 "Not logged in" 也包含 "logged in"，不能用子串判断。
# 过期会话仍会报 isAuthenticated=true，但 message 含 unable to fetch。
STATUS_JSON=$("$AGENT_BIN" status --format json 2>/dev/null || true)
AUTH_STATE=$(printf '%s' "$STATUS_JSON" | jq -r '
  if (.isAuthenticated != true) then "missing"
  elif ((.message // "") | test("unable to fetch|not available"; "i")) then "stale"
  else "ok"
  end
' 2>/dev/null || echo "missing")

if [[ "$AUTH_STATE" != "ok" ]]; then
  echo "Cursor Agent 登录已失效，无法生成 AI 总结。请在终端执行：agent login" >&2
  exit 3
fi

AGENT_ARGS=(-p --trust --mode "$AGENT_MODE" --workspace "${SCRIPT_DIR}")
if [[ -n "$AGENT_MODEL" ]]; then
  AGENT_ARGS+=(--model "$AGENT_MODEL")
fi

PROMPT=$(cat "$PROMPT_FILE")
set +e
RAW_OUTPUT=$("$AGENT_BIN" "${AGENT_ARGS[@]}" "$PROMPT" 2>"${CACHE_DIR}/${WEEK}.err.log")
AGENT_EXIT=$?
set -e
printf '%s\n' "$RAW_OUTPUT" > "${CACHE_DIR}/${WEEK}.raw.txt"

if [[ "$AGENT_EXIT" -ne 0 ]] && grep -Eqi 'Authentication required|authentication is invalid|agent login' "${CACHE_DIR}/${WEEK}.err.log"; then
  echo "Cursor Agent 登录已失效，无法生成 AI 总结。请在终端执行：agent login" >&2
  exit 3
fi

# 提取编号行（macOS sed 需 -E）
FILTERED=$(printf '%s\n' "$RAW_OUTPUT" | sed -En '/^[0-9]+、/p')

if [[ -z "$FILTERED" ]]; then
  echo "AI 总结生成失败，详见 ${CACHE_DIR}/${WEEK}.raw.txt 与 ${CACHE_DIR}/${WEEK}.err.log" >&2
  exit 4
fi

printf '%s\n' "$FILTERED" > "$CACHE_FILE"
cat "$CACHE_FILE"
