#!/usr/bin/env bash
# 采集 JSON → AI 总结 + Obsidian Markdown（只写 vault）。
set -eo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/config.sh"
RAW_DIR="${HOME}/.cursor/weekly-reports/raw"

if [[ $# -ge 1 ]]; then
  INPUT="$1"
else
  INPUT=$(ls -t "${RAW_DIR}"/*.json 2>/dev/null | head -1)
fi

if [[ -z "${INPUT:-}" ]] || [[ ! -f "$INPUT" ]]; then
  echo "未找到采集 JSON，请先运行 collect-commits.sh" >&2
  exit 1
fi

format_cn_date() {
  local d="$1"
  local y m day
  IFS='-' read -r y m day <<< "$d"
  echo "${y}年${m}月${day}日"
}

VAULT=$(jq -r '.obsidian.vaultPath' "$CONFIG")
FOLDER=$(jq -r '.obsidian.folder // "周报"' "$CONFIG")
WEEK=$(jq -r '.week' "$INPUT")
SINCE=$(jq -r '.period.since' "$INPUT" | cut -d' ' -f1)
UNTIL=$(jq -r '.period.until' "$INPUT" | cut -d' ' -f1)
DATE_RANGE="$(format_cn_date "$SINCE")～$(format_cn_date "$UNTIL")"

OUT_DIR="${VAULT}/${FOLDER}"
mkdir -p "$OUT_DIR"
OUT_FILE="${OUT_DIR}/${WEEK}.md"

SUMMARY_BODY=""
if SUMMARY_BODY=$("${SCRIPT_DIR}/summarize-with-ai.sh" "$INPUT"); then
  :
elif [[ -f "${HOME}/.cursor/weekly-reports/ai/${WEEK}.txt" ]]; then
  SUMMARY_BODY=$(cat "${HOME}/.cursor/weekly-reports/ai/${WEEK}.txt")
else
  SUMMARY_BODY="<!-- AI 总结未生成。请执行：bash ${SCRIPT_DIR}/summarize-with-ai.sh ${INPUT} -->"
fi

PROJECT_SECTIONS=$(jq -r '
  .projects
  | map(
      . as $p
      | ($p.repos | map(.commits | length) | add // 0) as $count
      | if $count == 0 then empty
        else
          "## " + $p.displayName + "（" + $p.key + "）\n\n" +
          ($p.repos
            | map(
                if (.commits | length) == 0 then empty
                else
                  (if ($p.repos | length) > 1 then "### " + .name + "\n\n" else "" end) +
                  (.commits | map("- `" + .hash + "` " + .date + " — " + .subject) | join("\n")) +
                  "\n"
                end
              )
            | join("\n")
          )
        end
    )
  | join("\n")
' "$INPUT")

if [[ -z "$PROJECT_SECTIONS" ]]; then
  PROJECT_SECTIONS="_本周白名单项目暂无匹配的 commit 记录。_"
fi

cat > "$OUT_FILE" <<EOF
## 周报总结

${DATE_RANGE}
${SUMMARY_BODY}

## 按项目

${PROJECT_SECTIONS}
EOF

echo "$OUT_FILE"
