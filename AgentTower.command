#!/bin/zsh
# Double-click to open AgentTower. Closing this window stops it.
cd "$(dirname "$0")" || exit 1
export PATH="$HOME/.local/bin:$HOME/.opencode/bin:$HOME/.grok/bin:/opt/homebrew/bin:/usr/local/bin:$HOME/.local/share/fnm/aliases/default/bin:$PATH"
URL="http://127.0.0.1:${OFFICE_PORT:-4786}"
if curl -s -o /dev/null "$URL"; then open "$URL"; echo "AgentTower is already running / 已經開啟 / 已经开启: $URL"; exit 0; fi
if ! node -e 'process.exit(parseInt(process.versions.node) >= 22 ? 0 : 1)' 2>/dev/null; then
  echo "AgentTower needs Node.js 22 or newer: https://nodejs.org"
  echo "需要 Node.js 22 或以上 / 需要 Node.js 22 或以上版本"
  read -k1; exit 1
fi
(for i in {1..40}; do curl -s -o /dev/null "$URL" && { open "$URL"; break; }; sleep 0.25; done) &
exec node app/building.mjs
