#!/usr/bin/env python3
"""根据采集 JSON 构建 Cursor Agent 周报总结 prompt。"""
import json
import sys


def main() -> None:
    data = json.load(sys.stdin)
    since = data.get("period", {}).get("since", "")[:10]
    until = data.get("period", {}).get("until", "")[:10]

    lines = [
        "你是周报写作助手。请根据下方 git commit 记录，为每个有提交的项目写一段归纳总结。",
        "",
        "【项目对照表】（必须使用显示名）",
    ]

    for p in data.get("projects") or []:
        lines.append(f"- {p.get('key', '')} → {p.get('displayName', '')}")

    lines.extend(
        [
            "",
            "【输出格式】（严格遵守，不要输出其它内容）",
            f"统计周期：{since} 至 {until}",
            "按 config 中 projects 数组顺序，每个有提交的项目一行：",
            "N、显示名：完成了xx；实现了xx；优化了xx。",
            "",
            "【写作要求】",
            "- 归纳合并相关 commit，不要逐条照抄 commit message",
            "- 语言自然流畅、有人情味，突出重点，言简意赅",
            "- 动词用「完成了」「实现了」「修复了」「优化了」等",
            "- 同一行内多项成果用中文分号分隔，行末用句号",
            "- 本周无提交的项目不要输出",
            "- 不要 markdown、不要代码块、不要解释性文字",
            "",
            "【提交记录】",
        ]
    )

    for project in data.get("projects") or []:
        display = project.get("displayName", "")
        key = project.get("key", "")
        lines.append(f"\n### {display}（{key}）")
        has_any = False
        for repo in project.get("repos") or []:
            repo_name = repo.get("name", "")
            for c in repo.get("commits") or []:
                has_any = True
                lines.append(
                    f"- [{repo_name}] {c.get('date', '')} {c.get('subject', '')}"
                )
        if not has_any:
            lines.append("- （本周无提交）")

    print("\n".join(lines))


if __name__ == "__main__":
    main()
