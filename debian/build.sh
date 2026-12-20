#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
v=$(node -p "require('./package.json').version")
base=$(mktemp -d)
trap 'rm -rf "$base"' EXIT
mkdir -p packages "$base/DEBIAN" "$base/usr/share/dungeondesk/web"
cat > "$base/DEBIAN/control" <<EOF
Package: dungeondesk
Version: $v-1
Architecture: all
Section: games
Priority: optional
Maintainer: DungeonDesk <noreply@github.com>
Depends: python3 (>= 3.9), chromium (>= 90), zenity
Description: Offline tabletop RPG game master screen
 Campaign planner, scene notes, maps, music and sound effects.
EOF
install -Dm755 debian/dungeondesk "$base/usr/bin/dungeondesk"
install -Dm644 debian/dungeondesk.desktop "$base/usr/share/applications/dungeondesk.desktop"
install -Dm644 dist/icon-192.png "$base/usr/share/icons/hicolor/192x192/apps/dungeondesk.png"
install -Dm644 dist/icon-512.png "$base/usr/share/icons/hicolor/512x512/apps/dungeondesk.png"
install -Dm644 THIRD_PARTY.txt "$base/usr/share/doc/dungeondesk/copyright"
install -m644 docs/LINUX.md docs/BACKUP.md docs/SESSION.md "$base/usr/share/doc/dungeondesk/"
cp -R dist/. "$base/usr/share/dungeondesk/web/"
chmod 755 "$base"
dpkg-deb --root-owner-group -Zxz --build "$base" "packages/dungeondesk_${v}-1_all.deb"
