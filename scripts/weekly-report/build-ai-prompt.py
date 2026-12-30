#!/usr/bin/env python3
"""根据采集 JSON 构建周报总结 prompt，支持用户自定义模板。

模板路径优先级：
  1. 环境变量 DAILY_WEEKLY_PROMPT
  2. ~/Library/Application Support/daily/weekly-prompt.txt
  3. 随包默认模板 prompt.txt

模板支持的占位符：{{PROJECTS}}、{{SINCE}}、{{UNTIL}}、{{COMMITS}}。
若模板未包含 {{COMMITS}}，提交记录会自动附在末尾。

提交记录会从 Conventional Commits 前缀（feat/fix/refactor/...）解析出
change type，渲染为 "- [仓库名] 日期 [type(scope)] 内容"，供提示词按类型归纳。
"""
import json
import os
import re
import sys
from pathlib import Path
from typing import Optional, Tuple

# 形如 "feat(login): xxx" / "fix!: xxx" / "fix：xxx"（兼容中英文冒号）
COMMIT_RE = re.compile(r"^\s*([A-Za-z]+)(?:\(([^)]*)\))?!?\s*[:：]\s*(.+)$", re.S)

TYPE_ALIASES = {
    "feat": "feat",
    "feature": "feat",
    "fix": "fix",
    "bugfix": "fix",
    "hotfix": "fix",
    "refactor": "refactor",
    "perf": "perf",
    "style": "style",
    "docs": "docs",
    "doc": "docs",
    "test": "test",
    "tests": "test",
    "chore": "chore",
    "build": "build",
    "ci": "ci",
    "revert": "revert",
}


def parse_commit(subject: str) -> Tuple[str, str, str]:
    """把 commit subject 拆成 (change type, scope, 正文)。

    无法识别（无前缀或前缀不是已知类型）时归为 other，并保留原文。
    """
    raw = (subject or "").strip()
    match = COMMIT_RE.match(raw)
    if not match:
        return "other", "", raw
    kind = TYPE_ALIASES.get(match.group(1).lower())
    if not kind:
        return "other", "", raw
    scope = (match.group(2) or "").strip()
    text = match.group(3).strip()
    return kind, scope, text


def resolve_template() -> Optional[Path]:
    custom = os.environ.get("DAILY_WEEKLY_PROMPT", "").strip()
    candidates = []
    if custom:
        candidates.append(Path(custom).expanduser())
    candidates.append(Path.home() / "Library/Application Support/daily/weekly-prompt.txt")
    candidates.append(Path(__file__).resolve().parent / "prompt.txt")
    for candidate in candidates:
        try:
            if candidate.is_file():
                return candidate
        except OSError:
            continue
    return None


def main() -> None:
    data = json.load(sys.stdin)
    since = data.get("period", {}).get("since", "")[:10]
    until = data.get("period", {}).get("until", "")[:10]
    projects = data.get("projects") or []

    projects_lines = [
        f"- {p.get('key', '')} → {p.get('displayName', '')}"
        for p in projects
    ]

    commits_lines = []
    for project in projects:
        display = project.get("displayName", "")
        key = project.get("key", "")
        commits_lines.append(f"\n### {display}（{key}）")
        has_any = False
        for repo in project.get("repos") or []:
            repo_name = repo.get("name", "")
            for c in repo.get("commits") or []:
                has_any = True
                kind, scope, text = parse_commit(c.get("subject", ""))
                label = f"{kind}({scope})" if scope else kind
                commits_lines.append(
                    f"- [{repo_name}] {c.get('date', '')} [{label}] {text}"
                )
        if not has_any:
            commits_lines.append("- （本周无提交）")

    template_path = resolve_template()
    if template_path is None:
        print("未找到周报提示词模板", file=sys.stderr)
        sys.exit(1)

    template = template_path.read_text(encoding="utf-8")
    commits_text = "\n".join(commits_lines)

    if "{{COMMITS}}" in template:
        prompt = (
            template.replace("{{PROJECTS}}", "\n".join(projects_lines))
            .replace("{{SINCE}}", since)
            .replace("{{UNTIL}}", until)
            .replace("{{COMMITS}}", commits_text)
        )
    else:
        prompt = (
            template.replace("{{PROJECTS}}", "\n".join(projects_lines))
            .replace("{{SINCE}}", since)
            .replace("{{UNTIL}}", until)
            .rstrip()
            + "\n\n【提交记录】\n"
            + commits_text
        )

    print(prompt.strip())


if __name__ == "__main__":
    main()
