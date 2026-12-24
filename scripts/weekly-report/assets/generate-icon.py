#!/usr/bin/env python3
"""生成周报桌面应用图标（1024px PNG）。"""
from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

SIZE = 1024
OUT = Path(__file__).resolve().parent / "icon-1024.png"


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def rounded_rect(draw: ImageDraw.ImageDraw, box, radius: int, fill):
    draw.rounded_rectangle(box, radius=radius, fill=fill)


def main() -> None:
    img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # 背景圆角底板 + 渐变（自上而下）
    pad = 48
    for y in range(pad, SIZE - pad):
        t = (y - pad) / (SIZE - 2 * pad)
        r = int(lerp(0x1f, 0x2f, t))
        g = int(lerp(0xa8, 0xb8, t))
        b = int(lerp(0xff, 0xff, t))
        draw.line([(pad, y), (SIZE - pad, y)], fill=(r, g, b, 255))

    mask = Image.new("L", (SIZE, SIZE), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        (pad, pad, SIZE - pad, SIZE - pad), radius=200, fill=255
    )
    bg = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    bg_draw = ImageDraw.Draw(bg)
    for y in range(pad, SIZE - pad):
        t = (y - pad) / (SIZE - 2 * pad)
        r = int(lerp(0x12, 0x2f, t))
        g = int(lerp(0x6a, 0xb8, t))
        b = int(lerp(0x9f, 0xff, t))
        bg_draw.line([(pad, y), (SIZE - pad, y)], fill=(r, g, b, 255))
    img = Image.composite(bg, img, mask)
    draw = ImageDraw.Draw(img)

    # 文档卡片
    doc = (220, 200, 804, 760)
    rounded_rect(draw, doc, 48, (255, 255, 255, 245))
    rounded_rect(draw, (doc[0] + 8, doc[1] + 8, doc[2] - 8, doc[3] - 8), 40, (248, 251, 255, 255))

    # 文档折角
    fold = [(620, 200), (804, 200), (804, 384), (620, 384)]
    draw.polygon(fold, fill=(226, 238, 248, 255))
    draw.polygon([(620, 200), (804, 384), (620, 384)], fill=(210, 228, 242, 255))

    # 文本行
    line_color = (47, 184, 255, 200)
    muted = (180, 200, 220, 255)
    for i, (x1, x2, color) in enumerate(
        [
            (280, 560, line_color),
            (280, 680, muted),
            (280, 600, muted),
            (280, 520, muted),
            (280, 640, muted),
        ]
    ):
        y = 430 + i * 52
        draw.rounded_rectangle((x1, y, x2, y + 18), radius=9, fill=color)

    # 标题条
    draw.rounded_rectangle((280, 300, 520, 360), radius=16, fill=(47, 184, 255, 255))

    # 「周」字
    font = None
    for path in (
        "/System/Library/Fonts/PingFang.ttc",
        "/System/Library/Fonts/STHeiti Light.ttc",
        "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
    ):
        try:
            font = ImageFont.truetype(path, 120)
            break
        except OSError:
            continue
    if font is None:
        font = ImageFont.load_default()
    draw.text((300, 286), "周", fill=(255, 255, 255, 255), font=font)

    # AI 笔尖光点
    cx, cy, cr = 700, 620, 56
    for i, alpha in enumerate((40, 70, 110)):
        r = cr + (3 - i) * 18
        draw.ellipse(
            (cx - r, cy - r, cx + r, cy + r),
            fill=(255, 255, 255, alpha),
        )
    draw.ellipse((cx - 34, cy - 34, cx + 34, cy + 34), fill=(255, 255, 255, 230))
    draw.polygon(
        [(cx + 10, cy - 8), (cx + 46, cy + 40), (cx - 6, cy + 18)],
        fill=(47, 184, 255, 255),
    )

    # 底部小日历点
    for i in range(5):
        x = 300 + i * 36
        draw.ellipse((x, 700, x + 14, 714), fill=(47, 184, 255, 180 if i < 4 else 255))

    img.save(OUT, "PNG")
    print(OUT)


if __name__ == "__main__":
    main()
