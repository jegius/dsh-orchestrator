#!/usr/bin/env bash
# Install dsh-orchestrator from a release archive (.tgz) into the DSH Desktop profile.
#
# Reuses the profile wiring of scripts/install-desktop.sh: backs up package.json,
# extracts the archive into a stable plugin directory, links it as
# dependencies["dsh-orchestrator"] = "link:<plugin dir>", adds "dsh-orchestrator"
# to dsh.profile.bundles, and runs pnpm install --ignore-scripts in the profile.
#
# Usage:
#   bash scripts/install-release.sh <path-or-url-to-.tgz> [options]
#   bash scripts/install-release.sh --restore   [options]
#   bash scripts/install-release.sh --uninstall [options]
#
# Options:
#   --profile DIR       DSH profile (default: $DSH_PROFILE_DIR or $DSH_HOME/profiles/desktop)
#   --plugin-dir DIR    Extraction target (default: $DSH_PLUGIN_DIR or $DSH_HOME/plugins/dsh-orchestrator)
#   --checksum HEX      Expected SHA-256 of the archive (skips sidecar lookup)
#   --require-checksum  Fail when no .sha256/SHA256SUMS checksum is available
#   --skip-verify       Skip SHA-256 verification (not recommended)
#   --dry-run           Download, verify, extract and validate only; change nothing
#   --restore           Restore the latest package.json.bak-orchestrator-* backup
#   --uninstall         Remove the plugin from the profile (keeps plugin dir and state)
#   -h, --help          Show this help
#
# The script never reads, writes or prints secrets. Network access is used only
# for an http(s) source and its checksum sidecar. Archive: dist/dsh-orchestrator-<version>.tgz,
# checksums: dist/SHA256SUMS (see docs/INSTALL.md).
set -euo pipefail

DSH_HOME="${DSH_HOME:-$HOME/.dsh}"
PROFILE="${DSH_PROFILE_DIR:-$DSH_HOME/profiles/desktop}"
PLUGIN_DIR="${DSH_PLUGIN_DIR:-$DSH_HOME/plugins/dsh-orchestrator}"
MODE="install"
SOURCE=""
CHECKSUM=""
EXPECTED=""
REQUIRE_CHECKSUM=0
SKIP_VERIFY=0
DRY_RUN=0
TMP_DIR=""; STAGE_DIR=""; ARCHIVE=""; PKG_VERSION=""; PROFILE_BACKUP=""
STAMP="$(date +%Y%m%d-%H%M%S)"

note() { printf '%s\n' "$*"; }
warn() { printf 'warning: %s\n' "$*" >&2; }
die() { printf 'error: %s\n' "$*" >&2; exit 1; }
need() { command -v "$1" >/dev/null 2>&1 || die "'$1' is required but was not found in PATH"; }

usage() { awk 'NR > 1 && /^#/ { sub(/^# ?/, ""); print } /^set -euo/ { exit }' "${BASH_SOURCE[0]}"; }

cleanup() {
  if [ -n "${TMP_DIR:-}" ] && [ -d "$TMP_DIR" ]; then rm -rf "$TMP_DIR"; fi
  if [ -n "${STAGE_DIR:-}" ] && [ -d "$STAGE_DIR" ]; then rm -rf "$STAGE_DIR"; fi
}
trap cleanup EXIT

while [ $# -gt 0 ]; do
  case "$1" in
    --profile) [ $# -ge 2 ] || die "--profile needs a directory"; PROFILE="$2"; shift 2 ;;
    --profile=*) PROFILE="${1#*=}"; shift ;;
    --plugin-dir) [ $# -ge 2 ] || die "--plugin-dir needs a directory"; PLUGIN_DIR="$2"; shift 2 ;;
    --plugin-dir=*) PLUGIN_DIR="${1#*=}"; shift ;;
    --checksum) [ $# -ge 2 ] || die "--checksum needs a SHA-256 hex value"; CHECKSUM="$2"; shift 2 ;;
    --checksum=*) CHECKSUM="${1#*=}"; shift ;;
    --require-checksum) REQUIRE_CHECKSUM=1; shift ;;
    --skip-verify) SKIP_VERIFY=1; shift ;;
    --dry-run) DRY_RUN=1; shift ;;
    --restore) MODE="restore"; shift ;;
    --uninstall) MODE="uninstall"; shift ;;
    -h|--help) usage; exit 0 ;;
    --) shift; [ $# -gt 0 ] || die "missing archive path or URL"; SOURCE="$1"; shift ;;
    -*) die "unknown option: $1 (try --help)" ;;
    *) [ -z "$SOURCE" ] || die "unexpected extra argument: $1"; SOURCE="$1"; shift ;;
  esac
done

PROFILE="${PROFILE/#\~/$HOME}"
PLUGIN_DIR="${PLUGIN_DIR/#\~/$HOME}"
PROFILE="${PROFILE%/}"
PLUGIN_DIR="${PLUGIN_DIR%/}"
case "$PLUGIN_DIR" in /*) ;; *) PLUGIN_DIR="$PWD/$PLUGIN_DIR" ;; esac
[ "$REQUIRE_CHECKSUM" = 0 ] || [ "$SKIP_VERIFY" = 0 ] || die "--require-checksum and --skip-verify are mutually exclusive"

check_profile() {
  [ -n "$PROFILE" ] && [ "$PROFILE" != "/" ] && [ "$PROFILE" != "$HOME" ] || die "refusing unsafe profile path: $PROFILE"
  [ -d "$PROFILE" ] || die "DSH Desktop profile not found at $PROFILE (set --profile or DSH_PROFILE_DIR)"
  PROFILE="$(cd "$PROFILE" && pwd)"
  [ -f "$PROFILE/package.json" ] || die "DSH Desktop profile has no package.json at $PROFILE"
}

check_install_paths() {
  check_profile
  case "$PLUGIN_DIR" in ""|"/"|"$HOME") die "refusing unsafe plugin directory: $PLUGIN_DIR" ;; esac
  case "$PROFILE/" in "$PLUGIN_DIR"/*) die "plugin directory ($PLUGIN_DIR) must not contain the profile ($PROFILE)" ;; esac
  case "$PLUGIN_DIR/" in "$PROFILE"/*) die "plugin directory ($PLUGIN_DIR) must not be inside the profile ($PROFILE)" ;; esac
}

sha256_file() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | awk '{print $1}'
  else need shasum; shasum -a 256 "$1" | awk '{print $1}'; fi
}
extract_hash() { awk 'match($0, /[0-9a-fA-F]{64}/) { print substr($0, RSTART, RLENGTH); exit }' <<< "$1"; }
checksum_from_sums() { awk -v name="$2" '$2 == name || $2 == "*" name { print $1; exit }' <<< "$1"; }
lookup_local_checksum() {
  local file="$1" dir base
  dir="$(cd "$(dirname "$file")" && pwd)"; base="$(basename "$file")"
  if [ -f "$file.sha256" ]; then extract_hash "$(<"$file.sha256")"; return 0; fi
  [ -f "$dir/SHA256SUMS" ] && awk -v name="$base" '$2 == name || $2 == "*" name { print $1; exit }' "$dir/SHA256SUMS"
  return 0
}
lookup_url_checksum() {
  local url="$1" base="$2" side sums dir
  side="$(curl -fsSL --connect-timeout 15 --max-time 60 "${url}.sha256" 2>/dev/null || true)"
  if [ -n "$side" ]; then extract_hash "$side"; return 0; fi
  dir="${url%/*}"
  sums="$(curl -fsSL --connect-timeout 15 --max-time 60 "$dir/SHA256SUMS" 2>/dev/null || true)"
  if [ -n "$sums" ]; then checksum_from_sums "$sums" "$base"; fi
  return 0
}
prepare_archive() {
  local source="$1" base
  if [[ "$source" == http://* || "$source" == https://* ]]; then
    need curl
    base="${source%%\?*}"; base="${base##*/}"
    [ -n "$base" ] || base="dsh-orchestrator.tgz"
    ARCHIVE="$TMP_DIR/$base"
    note "Downloading $source"
    curl -fsSL --retry 3 --connect-timeout 20 -o "$ARCHIVE" "$source" || die "failed to download $source"
    if [ -z "$EXPECTED" ] && [ "$SKIP_VERIFY" = 0 ]; then EXPECTED="$(lookup_url_checksum "$source" "$base")"; fi
  else
    if [[ "$source" == file://* ]]; then source="${source#file://}"; fi
    [ -f "$source" ] || die "archive not found: $source"
    source="$(cd "$(dirname "$source")" && pwd)/$(basename "$source")"
    ARCHIVE="$source"
    if [ -z "$EXPECTED" ] && [ "$SKIP_VERIFY" = 0 ]; then EXPECTED="$(lookup_local_checksum "$ARCHIVE")"; fi
  fi
}
verify_archive() {
  local actual
  [ "$SKIP_VERIFY" = 1 ] && { note "SHA-256: skipped (--skip-verify)"; return 0; }
  need node
  actual="$(sha256_file "$ARCHIVE")"
  if [ -z "$EXPECTED" ]; then
    if [ "$REQUIRE_CHECKSUM" = 1 ]; then die "no checksum found for $(basename "$ARCHIVE"); pass --checksum <hex> or place .sha256/SHA256SUMS next to the archive"; fi
    warn "no .sha256/SHA256SUMS found; archive was NOT verified (computed sha256: $actual)"
    warn "pass --checksum <hex> or --require-checksum to enforce verification"
    return 0
  fi
  EXPECTED="$(printf '%s' "$EXPECTED" | tr '[:upper:]' '[:lower:]')"
  [ "$actual" = "$EXPECTED" ] || die "SHA-256 mismatch for $(basename "$ARCHIVE"): expected $EXPECTED, got $actual"
  note "SHA-256: $actual (verified)"
}
extract_archive() {
  local target="$1" entries top strip=0
  need tar
  entries="$(tar -tzf "$ARCHIVE")" || die "cannot read archive: $ARCHIVE"
  [ -n "$entries" ] || die "archive is empty: $ARCHIVE"
  if ! printf '%s\n' "$entries" | awk '/^\// || /(^|\/)\.\.(\/|$)/ { bad = 1 } END { exit bad ? 1 : 0 }'; then
    die "archive contains unsafe paths (absolute or '..'); refusing to extract"
  fi
  top="$(printf '%s\n' "$entries" | awk -F/ 'NF > 0 && $1 != "" && $1 != "." { print $1 }' | sort -u)"
  if [ "$top" = "package" ]; then strip=1; fi
  mkdir -p "$target"
  if [ "$strip" = 1 ]; then tar -xzf "$ARCHIVE" -C "$target" --strip-components=1
  else tar -xzf "$ARCHIVE" -C "$target"; fi
  [ -f "$target/package.json" ] || die "archive has no package.json at its root (or package/); not a dsh-orchestrator release archive"
}
read_meta() {
  local stage="$1" meta
  need node
  [ -f "$stage/lib/index.js" ] && [ -f "$stage/lib/client.js" ] && [ -f "$stage/cordis.patch.yml" ] || die "incomplete archive: lib/index.js, lib/client.js and cordis.patch.yml are required"
  [ -d "$stage/skills" ] || die "incomplete archive: skills/ is missing"
  meta="$(node -e 'const p = require(process.argv[1]); process.stdout.write(String(p.name) + " " + String(p.version))' "$stage/package.json")" || die "cannot read package.json from archive"
  local pkg_name="${meta%% *}"
  PKG_VERSION="${meta#* }"
  [ "$pkg_name" = "dsh-orchestrator" ] || die "archive package is '$pkg_name', expected 'dsh-orchestrator'"
  [ -n "$PKG_VERSION" ] && [ "$PKG_VERSION" != "$meta" ] || die "cannot read package version from archive"
}
backup_profile() {
  local path
  path="$PROFILE/package.json.bak-orchestrator-$STAMP"
  if [ -e "$path" ]; then path="$path-$$"; fi
  cp "$PROFILE/package.json" "$path"
  PROFILE_BACKUP="$path"
}
apply_profile_deps() {
  if ! command -v pnpm >/dev/null 2>&1; then
    warn "pnpm not found; run manually: (cd \"$PROFILE\" && pnpm install --ignore-scripts --config.confirmModulesPurge=false)"
    return 0
  fi
  ( cd "$PROFILE" && pnpm install --ignore-scripts --config.confirmModulesPurge=false )
}
do_install() {
  [ -n "$SOURCE" ] || die "missing archive path or URL (try --help)"
  if [ -n "$CHECKSUM" ] && ! [[ "$CHECKSUM" =~ ^[0-9a-fA-F]{64}$ ]]; then die "--checksum must be a 64-character SHA-256 hex value"; fi
  EXPECTED="$CHECKSUM"
  check_install_paths
  TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/dsh-orchestrator-install.XXXXXX")"
  prepare_archive "$SOURCE"
  verify_archive
  if [ "$DRY_RUN" = 1 ]; then
    STAGE_DIR="$TMP_DIR/stage"
    extract_archive "$STAGE_DIR"
    read_meta "$STAGE_DIR"
    note "Dry run: no files in the profile or plugin directory are modified."
    note "  archive:    $ARCHIVE"
    note "  version:    $PKG_VERSION"
    note "  plugin dir: $PLUGIN_DIR"
    note "  profile:    $PROFILE"
    note "  dependency: dsh-orchestrator -> link:$PLUGIN_DIR"
    note "  bundle:     dsh-orchestrator (dsh.profile.bundles)"
    note "  install:    pnpm install --ignore-scripts --config.confirmModulesPurge=false"
    if [ -e "$PLUGIN_DIR" ] || [ -L "$PLUGIN_DIR" ]; then note "  note: existing plugin directory would be moved to $PLUGIN_DIR.bak-<timestamp>"; fi
    return 0
  fi
  need pnpm
  local plugin_parent old
  plugin_parent="$(dirname "$PLUGIN_DIR")"
  mkdir -p "$plugin_parent"
  STAGE_DIR="$(mktemp -d "$plugin_parent/.dsh-orchestrator-stage.XXXXXX")"
  extract_archive "$STAGE_DIR"
  read_meta "$STAGE_DIR"
  backup_profile
  old="$PLUGIN_DIR.bak-$STAMP"; if [ -e "$old" ] || [ -L "$old" ]; then old="$old-$$"; fi
  if [ -e "$PLUGIN_DIR" ] || [ -L "$PLUGIN_DIR" ]; then
    mv "$PLUGIN_DIR" "$old"
    note "Previous plugin directory moved to $old"
  fi
  mv "$STAGE_DIR" "$PLUGIN_DIR"
  STAGE_DIR=""
  node - "$PROFILE/package.json" "$PLUGIN_DIR" <<'NODE'
const fs = require('node:fs')
const [file, pluginDir] = process.argv.slice(2)
const pkg = JSON.parse(fs.readFileSync(file, 'utf8'))
pkg.dependencies = pkg.dependencies || {}
pkg.dependencies['dsh-orchestrator'] = 'link:' + pluginDir
pkg.dsh = pkg.dsh || {}
pkg.dsh.profile = pkg.dsh.profile || {}
pkg.dsh.profile.bundles = Array.isArray(pkg.dsh.profile.bundles) ? pkg.dsh.profile.bundles : []
if (!pkg.dsh.profile.bundles.includes('dsh-orchestrator')) pkg.dsh.profile.bundles.push('dsh-orchestrator')
fs.writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n')
NODE
  note "Linked dsh-orchestrator -> $PLUGIN_DIR in $PROFILE/package.json (backup: $PROFILE_BACKUP)"
  if ! apply_profile_deps; then die "pnpm install failed; restore with: bash scripts/install-release.sh --restore --profile \"$PROFILE\""; fi
  local installed
  installed="$(node -e 'const p = require(process.argv[1]); process.stdout.write(String(p.version))' "$PROFILE/node_modules/dsh-orchestrator/package.json" 2>/dev/null || true)"
  if [ -z "$installed" ]; then die "pnpm finished but $PROFILE/node_modules/dsh-orchestrator/package.json is missing; restore with: bash scripts/install-release.sh --restore --profile \"$PROFILE\""; fi
  [ "$installed" = "$PKG_VERSION" ] || die "installed version '$installed' does not match archive version '$PKG_VERSION'; restore with: bash scripts/install-release.sh --restore --profile \"$PROFILE\""
  note "Installed dsh-orchestrator $PKG_VERSION."
  note "  plugin:  $PLUGIN_DIR"
  note "  profile: $PROFILE (package.json backup: $PROFILE_BACKUP)"
  note "Next steps:"
  note "  1. Fully quit and relaunch DeepSeek Harness (the running app keeps its loaded profile)."
  note "  2. Open Orchestrator in the left sidebar (or reload the window if it is missing)."
  note "  3. Demo mode works without models; live mode needs DSH providers configured."
  note "Rollback: bash scripts/install-release.sh --restore --profile \"$PROFILE\""
  note "Docs: docs/INSTALL.md (requirements, models, updates, uninstall, troubleshooting)."
}
do_restore() {
  check_profile
  local backups latest
  backups="$(ls -t "$PROFILE"/package.json.bak-orchestrator-* 2>/dev/null || true)"
  latest="${backups%%$'\n'*}"
  [ -n "$latest" ] || die "no package.json.bak-orchestrator-* backup found in $PROFILE"
  if [ "$DRY_RUN" = 1 ]; then note "Dry run: would restore $PROFILE/package.json from $latest"; return 0; fi
  cp "$latest" "$PROFILE/package.json"
  note "Restored $PROFILE/package.json from $latest"
  apply_profile_deps || die "pnpm install failed in $PROFILE"
  note "Next steps: fully quit and relaunch DeepSeek Harness."
}
do_uninstall() {
  check_profile
  need node
  local linked
  linked="$(node -e 'const p = require(process.argv[1]); const d = (p.dependencies || {})["dsh-orchestrator"] || ""; process.stdout.write(String(d).replace(/^(link:|file:)/, ""))' "$PROFILE/package.json" 2>/dev/null || true)"
  if [ -n "$linked" ]; then PLUGIN_DIR="$linked"; fi
  if [ "$DRY_RUN" = 1 ]; then note "Dry run: would remove dsh-orchestrator from $PROFILE/package.json and run pnpm install --ignore-scripts (plugin dir: $PLUGIN_DIR)"; return 0; fi
  backup_profile
  node - "$PROFILE/package.json" <<'NODE'
const fs = require('node:fs')
const file = process.argv[2]
const pkg = JSON.parse(fs.readFileSync(file, 'utf8'))
if (pkg.dependencies) delete pkg.dependencies['dsh-orchestrator']
if (pkg.dsh && pkg.dsh.profile && Array.isArray(pkg.dsh.profile.bundles)) {
  pkg.dsh.profile.bundles = pkg.dsh.profile.bundles.filter(name => name !== 'dsh-orchestrator')
}
fs.writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n')
NODE
  note "Removed dsh-orchestrator from $PROFILE/package.json (backup: $PROFILE_BACKUP)"
  apply_profile_deps || die "pnpm install failed in $PROFILE"
  note "Plugin files kept at $PLUGIN_DIR; state kept at $DSH_HOME/orchestrator (or configured stateDir)."
  note "To delete them: rm -rf \"$PLUGIN_DIR\" \"$DSH_HOME/orchestrator\" (back up state first)."
  note "Next steps: fully quit and relaunch DeepSeek Harness."
}

case "$MODE" in
  restore) do_restore ;;
  uninstall) do_uninstall ;;
  install) do_install ;;
esac
