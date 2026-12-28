#!/usr/bin/env bash
# Build, push committed lib/, add the dsh-plugin topic, and open the
# awesome-dsh-plugin catalog PR that feeds dsh-market.
#
# Usage:
#   bash scripts/publish-dsh-market.sh
#   bash scripts/publish-dsh-market.sh --dry-run
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CATALOG_REPO="awesome-dsh-plugin/awesome-dsh-plugin"
PLUGIN_OWNER="sysusicily"
PLUGIN_REPO="dsh-cloudoc"
PLUGIN_SLUG="${PLUGIN_OWNER}/${PLUGIN_REPO}"
PLUGIN_URL="https://github.com/${PLUGIN_SLUG}"
ENTRY_FILE="data/plugins/${PLUGIN_OWNER}__${PLUGIN_REPO}.yml"
BRANCH="add-${PLUGIN_REPO}"
DRY_RUN=0

DESC_EN="Browse, search, and cite personal cloud documents (Tencent Docs MCP, WPS kdocs-cli, Feishu personal BYO) via a # mention panel in DSH (avoiding @ conflicts), with guided setup, auto update checks, and on-demand reading."
DESC_ZH="在 DSH 中通过 # 唤起三栏云文档面板（不与内置 @ 冲突），浏览、搜索并引用个人云文档（腾讯文档 MCP、WPS kdocs-cli、飞书个人 BYO），内置引导式配置页、自动版本更新检测与按需正文读取工具。"

usage() {
  cat <<'EOF'
Usage: ./scripts/publish-dsh-market.sh [--dry-run]

  --dry-run   Print the planned steps without committing, pushing, or opening a PR.
EOF
}

log() { printf '==> %s\n' "$*"; }
warn() { printf 'warning: %s\n' "$*" >&2; }
die() { printf 'error: %s\n' "$*" >&2; exit 1; }

run() {
  if [[ "$DRY_RUN" -eq 1 ]]; then
    printf 'dry-run:'
    printf ' %q' "$@"
    printf '\n'
    return 0
  fi
  "$@"
}

need_cmd() {
  command -v "$1" >/dev/null 2>&1 || die "missing required command: $1"
}

yaml_quote() {
  local value="$1"
  value="${value//\'/\'\'}"
  printf "'%s'" "$value"
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run) DRY_RUN=1 ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; die "unknown argument: $1" ;;
  esac
  shift
done

need_cmd git
need_cmd gh
need_cmd pnpm
need_cmd node
need_cmd python3
need_cmd grep

cd "$ROOT"

[[ -f package.json ]] || die "package.json not found in $ROOT"
[[ -f cordis.patch.yml ]] || die "cordis.patch.yml not found; dsh.bundle requires it"

python3 - <<'PY' || die "package.json must declare dsh.bundle.patch"
import json, sys
pkg = json.load(open("package.json"))
bundle = (pkg.get("dsh") or {}).get("bundle") or {}
sys.exit(0 if bundle.get("patch") else 1)
PY

if ! python3 - <<'PY'
import json, sys
pkg = json.load(open("package.json"))
repo = pkg.get("repository")
url = repo.get("url") if isinstance(repo, dict) else repo
sys.exit(0 if url else 1)
PY
then
  warn "package.json has no repository URL; npm downloads will not auto-link to this listing"
fi

gh auth status >/dev/null 2>&1 || die "GitHub CLI is not logged in; run: gh auth login"

CURRENT_BRANCH="$(git rev-parse --abbrev-ref HEAD)"
[[ "$CURRENT_BRANCH" == "main" ]] || die "switch to main before publishing (currently on ${CURRENT_BRANCH})"

git remote get-url origin >/dev/null 2>&1 || die "git remote origin is not configured"

ORIGIN_URL="$(git remote get-url origin)"
case "$ORIGIN_URL" in
  *github.com[:/]"${PLUGIN_SLUG}"|*github.com[:/]"${PLUGIN_SLUG}.git") ;;
  *) die "origin must be ${PLUGIN_URL} (got ${ORIGIN_URL})" ;;
esac

REPO_JSON="$(gh repo view "$PLUGIN_SLUG" --json isPrivate,createdAt,defaultBranchRef)"
AGE_STATUS=0
python3 - "$REPO_JSON" <<'PY' || AGE_STATUS=$?
import json, sys
from datetime import datetime, timezone, timedelta
info = json.loads(sys.argv[1])
if info.get("isPrivate"):
    sys.stderr.write("repository is private\n")
    sys.exit(1)
created = datetime.fromisoformat(info["createdAt"].replace("Z", "+00:00"))
age = datetime.now(timezone.utc) - created
if age < timedelta(days=1):
    remain = timedelta(days=1) - age
    hours = int(remain.total_seconds() // 3600)
    minutes = int((remain.total_seconds() % 3600) // 60)
    sys.stderr.write(f"repository is younger than 1 day; wait about {hours}h {minutes}m\n")
    sys.exit(2)
default_branch = ((info.get("defaultBranchRef") or {}).get("name")) or ""
if default_branch and default_branch != "main":
    sys.stderr.write(f"default branch is {default_branch}, expected main\n")
    sys.exit(1)
PY
if [[ "$AGE_STATUS" -ne 0 ]]; then
  if [[ "$DRY_RUN" -eq 1 && "$AGE_STATUS" -eq 2 ]]; then
    warn "catalog CI requires the repository to be at least 1 day old"
  else
    die "repository must be public and at least 1 day old"
  fi
fi

if [[ -n "$(git status --porcelain --untracked-files=all | grep -vE '^(..|\?\?) lib/' || true)" ]]; then
  git status --short
  if [[ "$DRY_RUN" -eq 1 ]]; then
    warn "commit and push source changes first; this script only commits lib/"
  else
    die "commit and push source changes first; this script only commits lib/"
  fi
fi

git fetch origin main
LOCAL_SHA="$(git rev-parse HEAD)"
REMOTE_SHA="$(git rev-parse origin/main)"
BASE_SHA="$(git merge-base HEAD origin/main)"
if [[ "$LOCAL_SHA" != "$REMOTE_SHA" && "$BASE_SHA" != "$LOCAL_SHA" && "$BASE_SHA" != "$REMOTE_SHA" ]]; then
  die "local main has diverged from origin/main"
fi
if [[ "$BASE_SHA" == "$LOCAL_SHA" && "$LOCAL_SHA" != "$REMOTE_SHA" ]]; then
  die "local main is behind origin/main; pull first"
fi

if [[ ! -d node_modules ]]; then
  log "Installing dependencies"
  run pnpm install
fi

log "Running typecheck, unit tests, and build"
run pnpm run typecheck
run pnpm run test
run pnpm run build

if [[ "$DRY_RUN" -eq 0 ]]; then
  [[ -f lib/host/index.js ]] || die "build did not produce lib/host/index.js"
  [[ -f lib/client/index.js ]] || die "build did not produce lib/client/index.js"
fi

if [[ -n "$(git status --porcelain -- lib/)" ]]; then
  log "Committing built lib/"
  run git add lib/
  run git commit -m "chore: update built lib for release"
else
  log "lib/ is already up to date"
fi

if [[ "$(git rev-parse HEAD)" != "$(git rev-parse origin/main)" ]]; then
  log "Pushing main to origin"
  run git push origin main
else
  log "origin/main is already up to date"
fi

log "Ensuring GitHub topic dsh-plugin"
if gh repo view "$PLUGIN_SLUG" --json repositoryTopics --jq '.repositoryTopics // [] | .[].name' | grep -qx 'dsh-plugin'; then
  log "topic dsh-plugin already present"
else
  run gh repo edit "$PLUGIN_SLUG" --add-topic dsh-plugin
fi

EXISTING_PR="$(gh pr list --repo "$CATALOG_REPO" --state open --search "${PLUGIN_SLUG} in:title" --json url,title --jq ".[] | select(.title | contains(\"${PLUGIN_SLUG}\")) | .url" | head -n 1 || true)"
if [[ -z "$EXISTING_PR" ]]; then
  EXISTING_PR="$(gh pr list --repo "$CATALOG_REPO" --state open --author "@me" --json url,headRefName --jq ".[] | select(.headRefName == \"${BRANCH}\") | .url" | head -n 1 || true)"
fi

if gh api "repos/${CATALOG_REPO}/contents/${ENTRY_FILE}" >/dev/null 2>&1; then
  log "${ENTRY_FILE} is already on ${CATALOG_REPO} main"
  if [[ -n "$EXISTING_PR" ]]; then
    log "open catalog PR: ${EXISTING_PR}"
  fi
  log "dsh-market indexes merged catalog entries, usually within one day"
  exit 0
fi

if [[ -n "$EXISTING_PR" ]]; then
  log "catalog PR already open: ${EXISTING_PR}"
  exit 0
fi

GH_USER="$(gh api user --jq .login)"
WORK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/dsh-market-publish.XXXXXX")"
cleanup() { rm -rf "$WORK_DIR"; }
trap cleanup EXIT

log "Preparing fork of ${CATALOG_REPO}"
if [[ "$DRY_RUN" -eq 1 ]]; then
  printf 'dry-run: gh repo fork %q --clone=false\n' "$CATALOG_REPO"
  printf 'dry-run: write %s and open PR from %s:%s\n' "$ENTRY_FILE" "$GH_USER" "$BRANCH"
  log "dry-run complete"
  exit 0
fi

gh repo fork "$CATALOG_REPO" --clone=false >/dev/null
gh repo clone "${GH_USER}/awesome-dsh-plugin" "$WORK_DIR/awesome-dsh-plugin" -- --quiet
cd "$WORK_DIR/awesome-dsh-plugin"

if git remote get-url upstream >/dev/null 2>&1; then
  git remote set-url upstream "https://github.com/${CATALOG_REPO}.git"
else
  git remote add upstream "https://github.com/${CATALOG_REPO}.git"
fi
git fetch origin
git fetch upstream
git checkout -B "$BRANCH" upstream/main

mkdir -p data/plugins
{
  printf 'url: %s\n' "$PLUGIN_URL"
  printf 'name: %s\n' "$PLUGIN_SLUG"
  printf 'category: workflow\n'
  printf 'description:\n'
  printf '  en: %s\n' "$(yaml_quote "$DESC_EN")"
  printf '  zh: %s\n' "$(yaml_quote "$DESC_ZH")"
} > "$ENTRY_FILE"

git add "$ENTRY_FILE"
if git diff --cached --quiet; then
  die "catalog entry produced no changes"
fi
git commit -m "Add ${PLUGIN_SLUG}"
git push -u origin "$BRANCH" --force-with-lease

PR_URL="$(gh pr create \
  --repo "$CATALOG_REPO" \
  --head "${GH_USER}:${BRANCH}" \
  --base main \
  --title "Add ${PLUGIN_SLUG}" \
  --body "$(cat <<EOF
Submit ${PLUGIN_SLUG} for the dsh-market / awesome-dsh-plugin catalog.

- url: ${PLUGIN_URL}
- category: workflow
- dsh.bundle: declared in package.json
EOF
)")"

log "Opened catalog PR: ${PR_URL}"
log "After merge, dsh-market usually indexes the plugin within one day"
