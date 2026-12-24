#!/bin/bash
# 用 assets/icon-source.jpg 重新生成桌面应用图标
set -eo pipefail

ASSETS="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP="${HOME}/Desktop/生成周报.app/Contents/Resources/AppIcon.icns"
ICONSET="${ASSETS}/AppIcon.iconset"
SRC="${ASSETS}/icon-source.jpg"
PNG="${ASSETS}/icon-1024.png"

if [[ ! -f "$SRC" ]]; then
  echo "缺少图标源图: $SRC" >&2
  exit 1
fi

sips -s format png "$SRC" --out "$PNG" >/dev/null
rm -rf "$ICONSET"
mkdir -p "$ICONSET" "${HOME}/Desktop/生成周报.app/Contents/Resources"

for size in 16 32 128 256 512; do
  sips -z "$size" "$size" "$PNG" --out "$ICONSET/icon_${size}x${size}.png" >/dev/null
  s2=$((size * 2))
  sips -z "$s2" "$s2" "$PNG" --out "$ICONSET/icon_${size}x${size}@2x.png" >/dev/null
done

iconutil -c icns "$ICONSET" -o "$APP"
touch "${HOME}/Desktop/生成周报.app"
echo "已更新: $APP"
