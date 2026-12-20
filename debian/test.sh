#!/bin/sh
set -eux
export LANG=C.UTF-8
openbox >/tmp/wm.log 2>&1 &
sleep 1
desktop=/usr/share/applications/dungeondesk.desktop
desktop-file-validate "$desktop"
test -s /usr/share/icons/hicolor/512x512/apps/dungeondesk.png
timeout 10 gio launch "$desktop"
for i in $(seq 1 60); do
  window=$(xdotool search --onlyvisible --name 'DungeonDesk' 2>/dev/null | head -1)
  if [ -n "$window" ] && xprop -id "$window" _NET_WM_STATE | grep -q '_NET_WM_STATE_FULLSCREEN'; then break; fi
  sleep .5
done
test -n "$window"
xprop -id "$window" _NET_WM_STATE | grep '_NET_WM_STATE_FULLSCREEN'
xdotool getwindowgeometry "$window"
url=http://127.0.0.1:4173/
curl --max-time 5 -fsS "$url" | grep -q '<title>DungeonDesk'
curl -fsS "${url}sw.js" >/dev/null
test "$(curl -s -o /dev/null -w '%{http_code}' -H 'Host: other.invalid' "$url")" = 403
timeout 5 dungeondesk
test "$(curl -s -o /dev/null -w '%{http_code}' -X POST "${url}desk-exit")" = 403
curl -fsS -X POST -H 'Origin: http://127.0.0.1:4173' -H 'X-Desk-Exit: 1' "${url}desk-exit"
for i in $(seq 1 30); do
  if ! curl -s "$url" >/dev/null; then echo 'Launcher shut down'; exit 0; fi
  sleep .5
done
exit 1
