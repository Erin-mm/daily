#!/usr/bin/env bash
# 只读采集：仅白名单项目，仅 git log，不写业务仓库。
set -eo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/config.sh"
OUTPUT_DIR="${HOME}/.cursor/weekly-reports/raw"
LOCK_FILE="${HOME}/.cursor/weekly-reports/.readonly-session"

if [[ ! -f "$CONFIG" ]]; then
  echo "缺少配置文件: $CONFIG" >&2
  exit 1
fi

mkdir -p "$OUTPUT_DIR"
touch "$LOCK_FILE"

cleanup() {
  rm -f "$LOCK_FILE"
}
trap cleanup EXIT

MONDAY=$(date -v-monday +%Y-%m-%d)
UNTIL=$(date '+%Y-%m-%d %H:%M:%S')
SINCE="${MONDAY} 00:00:00"
WEEK_LABEL=$(date -v-monday +%Y-W%V)

EMAILS=()
while IFS= read -r line; do
  [[ -n "$line" ]] && EMAILS+=("$line")
done < <(jq -r '.authorEmails[]?' "$CONFIG")

NAMES=()
while IFS= read -r line; do
  [[ -n "$line" ]] && NAMES+=("$line")
done < <(jq -r '.authorNames[]?' "$CONFIG")

AUTHOR_PARTS=()
for e in "${EMAILS[@]}"; do AUTHOR_PARTS+=("$e"); done
for n in "${NAMES[@]}"; do AUTHOR_PARTS+=("$n"); done

if [[ ${#AUTHOR_PARTS[@]} -eq 0 ]]; then
  echo "周报配置未配置 authors（或 authorEmails / authorNames）" >&2
  exit 1
fi

AUTHOR_REGEX=$(IFS='|'; echo "${AUTHOR_PARTS[*]}")
SCAN_MAX_DEPTH=$(jq -r '.scanMaxDepth // 3' "$CONFIG")
PROJECT_COUNT=$(jq '.projects | length' "$CONFIG")

discover_repos() {
  local root="$1"
  find "$root" \
    -mindepth 1 \
    -maxdepth "$SCAN_MAX_DEPTH" \
    \( -path '*/node_modules/*' -o -path '*/.Trash/*' -o -path '*/vendor/*' -o -path '*/.umi/*' \) -prune \
    -o -name .git -type d -print 2>/dev/null \
    | while IFS= read -r gitdir; do
        dirname "$gitdir"
      done
}

list_project_repos() {
  local scan_root="$1"
  local scan_nested="$2"
  if [[ "$scan_nested" == "true" ]]; then
    if [[ -d "$scan_root" ]]; then
      discover_repos "$scan_root"
    fi
    return
  fi
  if [[ "$scan_nested" == "false" ]]; then
    if [[ -d "${scan_root}/.git" ]]; then
      echo "$scan_root"
    fi
    return
  fi
  # 默认（未填 scanNested）：根目录本身是仓库就只采它，否则递归找子仓库
  if [[ -d "${scan_root}/.git" ]]; then
    echo "$scan_root"
  elif [[ -d "$scan_root" ]]; then
    discover_repos "$scan_root"
  fi
}

collect_repo() {
  local repo="$1"
  if ! git -C "$repo" rev-parse --is-inside-work-tree &>/dev/null; then
    return 0
  fi

  local log_lines
  log_lines=$(git -C "$repo" log \
    --since="$SINCE" \
    --until="$UNTIL" \
    --extended-regexp \
    --author="$AUTHOR_REGEX" \
    --no-merges \
    --pretty=format:'%x1f%H%x1f%h%x1f%ad%x1f%s' \
    --date=short 2>/dev/null || true)

  if [[ -z "$log_lines" ]]; then
    return 0
  fi

  local name commits_json
  name=$(basename "$repo")
  commits_json=$(printf '%s\n' "$log_lines" | jq -R -s '
    split("\n")
    | map(select(length > 0))
    | map(split("\u001f"))
    | map({ fullHash: .[1], hash: .[2], date: .[3], subject: .[4] })
  ')

  jq -n \
    --arg name "$name" \
    --arg path "$repo" \
    --argjson commits "$commits_json" \
    '{ name: $name, path: $path, commits: $commits }'
}

PROJECT_JSONS=()

for ((i = 0; i < PROJECT_COUNT; i++)); do
  KEY=$(jq -r ".projects[$i].key" "$CONFIG")
  DISPLAY=$(jq -r ".projects[$i].displayName" "$CONFIG")
  SCAN_ROOT=$(jq -r ".projects[$i].scanRoot" "$CONFIG")
  SCAN_NESTED=$(jq -r --argjson i "$i" '.projects[$i].scanNested // ""' "$CONFIG")

  REPO_BLOCKS=()
  SEEN=()

  while IFS= read -r repo; do
    [[ -n "$repo" ]] || continue
    dup=false
    for s in "${SEEN[@]}"; do
      [[ "$s" == "$repo" ]] && dup=true && break
    done
    [[ "$dup" == true ]] && continue
    SEEN+=("$repo")

    block=$(collect_repo "$repo")
    [[ -n "$block" ]] && REPO_BLOCKS+=("$block")
  done < <(list_project_repos "$SCAN_ROOT" "$SCAN_NESTED")

  if [[ ${#REPO_BLOCKS[@]} -eq 0 ]]; then
    REPOS_JSON='[]'
  else
    REPOS_JSON=$(printf '%s\n' "${REPO_BLOCKS[@]}" | jq -s '.')
  fi

  PROJECT_JSON=$(jq -n \
    --arg key "$KEY" \
    --arg displayName "$DISPLAY" \
    --argjson repos "$REPOS_JSON" \
    '{ key: $key, displayName: $displayName, repos: $repos }')

  PROJECT_JSONS+=("$PROJECT_JSON")
done

if [[ ${#PROJECT_JSONS[@]} -eq 0 ]]; then
  PROJECTS_ARRAY='[]'
else
  PROJECTS_ARRAY=$(printf '%s\n' "${PROJECT_JSONS[@]}" | jq -s '.')
fi

TOTAL=$(echo "$PROJECTS_ARRAY" | jq '[.[].repos[].commits | length] | add // 0')
AUTHORS_JSON=$(printf '%s\n' "${AUTHOR_PARTS[@]}" | jq -R -s 'split("\n") | map(select(length > 0))')

OUTPUT_FILE="${OUTPUT_DIR}/${WEEK_LABEL}.json"
jq -n \
  --arg generatedAt "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
  --arg since "$SINCE" \
  --arg until "$UNTIL" \
  --arg week "$WEEK_LABEL" \
  --argjson authors "$AUTHORS_JSON" \
  --argjson projects "$PROJECTS_ARRAY" \
  --argjson totalCommits "$TOTAL" \
  '{
    generatedAt: $generatedAt,
    week: $week,
    period: { since: $since, until: $until },
    authors: $authors,
    projects: $projects,
    totalCommits: $totalCommits
  }' > "$OUTPUT_FILE"

echo "$OUTPUT_FILE"
