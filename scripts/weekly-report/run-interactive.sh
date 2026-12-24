#!/bin/bash
# 桌面应用 / .command 共用的交互式生成流程
export PATH="/usr/local/bin:/opt/homebrew/bin:${HOME}/.local/bin:/usr/bin:/bin:/usr/sbin:/sbin:${PATH:-}"

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${DIR}/config.sh"
WEEK=$(date -v-monday +%Y-W%V)

cd "$HOME" || exit 1

echo "=========================================="
echo "  周报生成  ${WEEK}"
echo "  同周重复运行会覆盖同一份文件"
echo "=========================================="
echo ""

if ! bash "${DIR}/generate-weekly-report.sh"; then
  echo ""
  echo "❌ 生成失败，请查看上方错误信息"
  read -r -p "按回车键关闭…"
  exit 1
fi

MD_FILE=$(jq -r '.obsidian.vaultPath' "$CONFIG")/$(jq -r '.obsidian.folder // "周报"' "$CONFIG")/${WEEK}.md

echo ""
echo "✅ 完成"
echo "   ${MD_FILE}"
echo ""

if [[ -f "$MD_FILE" ]]; then
  if open -Ra "Obsidian" 2>/dev/null; then
    open -a "Obsidian" "$MD_FILE"
  else
    open "$MD_FILE"
  fi
fi

read -r -p "按回车键关闭…"
