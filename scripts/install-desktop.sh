#!/usr/bin/env bash
# Link the local dsh-orchestrator checkout into the DSH Desktop profile.
#
# Usage:
#   bash scripts/install-desktop.sh            # install/link into ~/.dsh/profiles/desktop
#   bash scripts/install-desktop.sh restore    # restore the latest package.json backup
#
# The script backs up package.json and adds:
#   dependencies["dsh-orchestrator"] = "link:<repo>"
#   dsh.profile.bundles += "dsh-orchestrator"
# It then runs pnpm install in the profile. Restart DeepSeek Harness afterwards.
# The working Desktop profile is NOT modified unless you run this script yourself.
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PROFILE="${DSH_PROFILE_DIR:-$HOME/.dsh/profiles/desktop}"
MODE="${1:-install}"

if [ ! -f "$PROFILE/package.json" ]; then
  echo "error: DSH Desktop profile not found at $PROFILE" >&2
  echo "Set DSH_PROFILE_DIR to the profile directory and retry." >&2
  exit 1
fi

if [ "$MODE" = "restore" ]; then
  LATEST="$(ls -t "$PROFILE"/package.json.bak-orchestrator-* 2>/dev/null | head -1 || true)"
  if [ -z "$LATEST" ]; then
    echo "error: no package.json.bak-orchestrator-* backup found in $PROFILE" >&2
    exit 1
  fi
  cp "$LATEST" "$PROFILE/package.json"
  echo "Restored $PROFILE/package.json from $LATEST"
  echo "Run 'pnpm install' in the profile, then restart DeepSeek Harness."
  exit 0
fi

STAMP="$(date +%Y%m%d-%H%M%S)"
cp "$PROFILE/package.json" "$PROFILE/package.json.bak-orchestrator-$STAMP"
echo "Backed up package.json -> $PROFILE/package.json.bak-orchestrator-$STAMP"

node - "$PROFILE/package.json" "$REPO" <<'NODE'
const fs = require('node:fs')
const file = process.argv[2]
const repo = process.argv[3]
const pkg = JSON.parse(fs.readFileSync(file, 'utf8'))
pkg.dependencies = pkg.dependencies || {}
pkg.dependencies['dsh-orchestrator'] = 'link:' + repo
pkg.dsh = pkg.dsh || {}
pkg.dsh.profile = pkg.dsh.profile || {}
pkg.dsh.profile.bundles = Array.isArray(pkg.dsh.profile.bundles) ? pkg.dsh.profile.bundles : []
if (!pkg.dsh.profile.bundles.includes('dsh-orchestrator')) pkg.dsh.profile.bundles.push('dsh-orchestrator')
fs.writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n')
console.log('Updated ' + file + ': linked dsh-orchestrator and added bundle')
NODE

if [ ! -d "$REPO/lib" ] || [ ! -f "$REPO/lib/index.js" ] || [ ! -f "$REPO/lib/client.js" ]; then
  echo "error: $REPO/lib is not built. Run 'pnpm install && pnpm build' in $REPO first." >&2
  exit 1
fi
if [ ! -d "$REPO/node_modules" ]; then
  echo "error: $REPO/node_modules is missing. Run 'pnpm install' in $REPO first." >&2
  exit 1
fi

echo "Installing profile dependencies (link only; network is usually not needed)..."
( cd "$PROFILE" && pnpm install --config.confirmModulesPurge=false )
echo
echo "Installed. Next steps:"
echo "  1. Quit and relaunch DeepSeek Harness (the running app keeps its loaded profile)."
echo "  2. Open the Orchestrator entry in the left sidebar."
echo "  3. If the app does not show it, restore with: bash scripts/install-desktop.sh restore"
echo
echo "Note: this script was verified against a COPY of the profile, not the live Desktop profile."
