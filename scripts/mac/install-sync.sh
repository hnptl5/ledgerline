#!/bin/zsh
# Sets up the 15-minute Delta sync on this Mac (launchd). Run from the repo:
#   zsh scripts/mac/install-sync.sh            install or update
#   zsh scripts/mac/install-sync.sh --remove   stop and remove
set -e
LABEL="com.ledgerline.delta-sync"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
REPO="$(cd "$(dirname "$0")/../.." && pwd)"

if [[ "$1" == "--remove" ]]; then
  launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
  rm -f "$PLIST"
  echo "Removed the Delta sync from this Mac."
  exit 0
fi

NODE="$(command -v node || true)"
[[ -z "$NODE" ]] && { echo "Node.js isn't installed. Install the LTS version from nodejs.org, then run this again."; exit 1; }
[[ -f "$REPO/.env.sync" ]] || { echo "Missing $REPO/.env.sync. Copy it from your PC (AirDrop or USB), then run this again."; exit 1; }
[[ -d "$REPO/node_modules" ]] || { echo "Installing packages (one time)…"; (cd "$REPO" && npm ci --no-audit --no-fund); }
chmod 600 "$REPO/.env.sync"
mkdir -p "$REPO/logs" "$HOME/Library/LaunchAgents"

cat > "$PLIST" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>$NODE</string>
    <string>--conditions=react-server</string>
    <string>--env-file=.env.sync</string>
    <string>scripts/sync-delta.ts</string>
  </array>
  <key>WorkingDirectory</key><string>$REPO</string>
  <key>StartInterval</key><integer>900</integer>
  <key>RunAtLoad</key><true/>
  <key>StandardOutPath</key><string>$REPO/logs/delta-sync.log</string>
  <key>StandardErrorPath</key><string>$REPO/logs/delta-sync.log</string>
</dict>
</plist>
PL

launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "Delta sync is set up on this Mac: every 15 minutes while you're logged in."
echo "Log: $REPO/logs/delta-sync.log"
