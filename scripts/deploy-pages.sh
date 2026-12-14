#!/bin/sh
# Publish the built app to GitHub Pages: the `gh-pages` branch of the project's GitHub
# repository, rewritten as a single commit on every deploy.
#
#   scripts/deploy-pages.sh <github-owner> [repo-name]
#   DRY_RUN=1 scripts/deploy-pages.sh <github-owner> [repo-name]   # build the bundle in data/deploy, publish nothing
#   PUSH_URL=<url> scripts/deploy-pages.sh ...   # push gh-pages somewhere other than git@github.com:<owner>/<repo>.git
#
# It also runs by itself on GitHub once Check passes on main (.github/workflows/publish.yml, ADR-112).
#
# A real publish needs this commit pushed to GitHub and green there (ADR-088): every check run on it
# (.github/workflows/check.yml: type check, unit tests, build, and the browser suite in both browsers)
# finished and passed. There is no way to skip this: a red run is fixed, not published.
#
# What is published: the contents of dist/ (the app and its rights-cleared content packs)
# and source.tar.gz (a snapshot of the tracked source of exactly this build).
# What is never published: data/ (raw downloads, your games and their analysis) and anything
# from the browser's storage. The deploy commit uses the owner's GitHub no-reply address.
set -eu
OWNER="$1"
REPO="${2:-chess-trainer}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/data/deploy"
cd "$ROOT"

[ -z "$(git status --porcelain)" ] || { echo "Commit your changes first: the source snapshot is taken from HEAD." >&2; exit 1; }
if [ "${DRY_RUN:-}" != "1" ]; then
  SHA="$(git rev-parse HEAD)"
  # name and conclusion of every check run GitHub has for this commit, one per line; DEPLOY_SELF names
  # a check run to leave out, the publishing job's own when .github/workflows/publish.yml runs this (ADR-112)
  RUNS="$(gh api "repos/$OWNER/$REPO/commits/$SHA/check-runs?per_page=100" --jq '.check_runs[] | select(.name != ($ENV.DEPLOY_SELF // "")) | "\(.status) \(.conclusion) \(.name)"')" \
    || { echo "Could not read GitHub's checks for $SHA. Push it to main and wait for its run." >&2; exit 1; }
  TOTAL="$(printf '%s\n' "$RUNS" | grep -c . || true)"
  GREEN="$(printf '%s\n' "$RUNS" | grep -c '^completed success ' || true)"
  if [ "$TOTAL" -lt 3 ] || [ "$GREEN" -ne "$TOTAL" ]; then
    echo "Not published: $SHA has $GREEN of ${TOTAL} checks passed on GitHub (all, and at least 3, are needed)." >&2
    [ -n "$RUNS" ] && printf '%s\n' "$RUNS" >&2
    echo "See https://github.com/$OWNER/$REPO/actions" >&2
    exit 1
  fi
  echo "GitHub checks for $SHA: $GREEN of $TOTAL passed."
fi
# Optional settings for the published build, kept out of git (data/ is ignored):
#   data/deploy.env:  FIREBASE_CONFIG='<the Firebase web config as JSON>' (accounts, ADR-063: with it the
#                     published app has Google sign-in and invites; without it, it runs with no accounts)
#                     REVIEW_REPO=<owner/name of your private repository for backup copies> (optional;
#                     only fills in the field under "Private copy for review"; no token is ever built in)
#                     APPCHECK_SITE_KEY=<the score-based reCAPTCHA site key registered under App Check, "Fraud Defense"> (optional,
#                     ADR-077: a public value; with it the app proves to Firebase that requests come from it)
# No Chess.com name is built in any more (ADR-063): each account links its own.
[ -f "$ROOT/data/deploy.env" ] && . "$ROOT/data/deploy.env"
rm -rf "$OUT" && mkdir -p "$OUT"
# Built straight into data/deploy so dist/ (which the tests serve) never holds a personalised build.
npx tsc --noEmit
# VITE_PUBLIC_URL: where this build is published, for the share button and for what a shared link shows (ADR-066).
VITE_BUILD="$(git rev-parse --short HEAD)" VITE_PUBLIC_URL="https://$OWNER.github.io/$REPO/" VITE_FIREBASE_CONFIG="${FIREBASE_CONFIG:-}" VITE_APPCHECK_SITE_KEY="${APPCHECK_SITE_KEY:-}" VITE_REVIEW_REPO="${REVIEW_REPO:-}" npx vite build --outDir "$OUT" --emptyOutDir
git archive --format=tar.gz --prefix=chess-trainer/ -o "$OUT/source.tar.gz" HEAD
touch "$OUT/.nojekyll"
cat > "$OUT/README.md" <<TXT
# Chess Trainer (built app)

Built files served at https://$OWNER.github.io/$REPO/ . Source: the \`main\` branch of this
repository; \`source.tar.gz\` is the snapshot this build was made from (commit $(git rev-parse --short HEAD)).
No personal training data is stored here: progress lives in the browser of the device that
uses the app and, with accounts, in a copy in the person's account (Firebase).
TXT

if [ "${DRY_RUN:-}" = "1" ]; then
  echo "Dry run: bundle is in $OUT ($(du -sh "$OUT" | cut -f1)); nothing was published."
  exit 0
fi

cd "$OUT"
git init -q -b gh-pages
git add -A
git -c user.name="$OWNER" -c user.email="$OWNER@users.noreply.github.com" commit -q -m "Deploy build of $(cd "$ROOT" && git rev-parse --short HEAD)"
git push -q --force "${PUSH_URL:-git@github.com:$OWNER/$REPO.git}" gh-pages
# GitHub usually turns Pages on by itself when a gh-pages branch appears; ask anyway and ignore "already enabled".
gh api -X POST "repos/$OWNER/$REPO/pages" -f 'source[branch]=gh-pages' -f 'source[path]=/' >/dev/null 2>&1 || true
echo "Published. It can take a minute to appear at https://$OWNER.github.io/$REPO/"
