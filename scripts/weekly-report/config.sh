#!/usr/bin/env bash
# 统一解析周报配置，供所有周报脚本 source。
# 用户直接维护：~/Library/Application Support/daily/weekly-config.json
# 简洁格式示例：
#   {
#     "authors": ["yuanmengjie@mcst.org.cn", "袁梦婕"],
#     "reportDir": "/Users/erin/work/vault/周报",
#     "projects": {
#       "影阵": "/Users/erin/work/code/yz-frontend",
#       "nlyz": "/Users/erin/work/code/nlyz"
#     }
#   }
# scanNested 无需填写：scanRoot 下有 .git 就只采它，否则自动递归找子仓库。
# 本脚本把简洁格式归一化为旧版完整格式，供下游脚本稳定读取。

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
USER_CONFIG="${HOME}/Library/Application Support/daily/weekly-config.json"

if [[ -n "${DAILY_WEEKLY_CONFIG:-}" ]]; then
  RAW_CONFIG="${DAILY_WEEKLY_CONFIG}"
elif [[ -f "$USER_CONFIG" ]]; then
  RAW_CONFIG="$USER_CONFIG"
else
  RAW_CONFIG="${SCRIPT_DIR}/config.json"
fi

CACHE_DIR="${HOME}/.cursor/weekly-reports"
NORMALIZED_CONFIG="${CACHE_DIR}/config.normalized.json"
mkdir -p "$CACHE_DIR"

if ! jq -e '
  def bname: sub("^.*/"; "") | sub("\\.git$"; "");
  def norm_project:
    if type == "string" then
      { key: bname, displayName: ., scanRoot: ., scanNested: null }
    else
      { key: (.key // ((.scanRoot // .path // "") | bname)),
        displayName: (.displayName // .name // .key // "project"),
        scanRoot: (.scanRoot // .path // ""),
        scanNested: (.scanNested // .nested // null) }
    end;
  def projects_array:
    if (.projects | type) == "object" then
      [ .projects | to_entries[] as $e |
        ($e.value | if type == "string" then { displayName: $e.key, scanRoot: $e.value }
                   else ({ displayName: $e.key } + .) end) ]
    else
      (.projects // [])
    end;
  {
    authorEmails: (.authorEmails // ((.authors // []) | map(select(contains("@")))) // []),
    authorNames: (.authorNames // ((.authors // []) | map(select(contains("@") | not))) // []),
    scanMaxDepth: (.scanMaxDepth // 3),
    projects: (projects_array | map(norm_project)),
    ai: (.ai // { agentBin: "agent", mode: "ask", model: "" }),
    obsidian: (
      if .reportDir then
        { vaultPath: (.reportDir | sub("/[^/]+$"; "")),
          folder: (.reportDir | sub("^.*/"; "")),
          notifyOnComplete: (.notifyOnComplete // true) }
      else
        { vaultPath: (.obsidian.vaultPath // ((env.HOME) + "/work/vault")),
          folder: (.obsidian.folder // "周报"),
          notifyOnComplete: (.obsidian.notifyOnComplete // true) }
      end
    ),
    wecomWebhook: (.wecomWebhook // "")
  }
' "$RAW_CONFIG" > "${NORMALIZED_CONFIG}.tmp" 2>/dev/null; then
  cp "$RAW_CONFIG" "$NORMALIZED_CONFIG"
  rm -f "${NORMALIZED_CONFIG}.tmp"
else
  mv "${NORMALIZED_CONFIG}.tmp" "$NORMALIZED_CONFIG"
fi

CONFIG="$NORMALIZED_CONFIG"
export CONFIG
export WEEKLY_CONFIG_PATH="$RAW_CONFIG"
export SCRIPT_DIR
