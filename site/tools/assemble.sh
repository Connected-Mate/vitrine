#!/bin/sh
# Builds what GitHub Pages serves at https://connected-mate.github.io/vitrine/ into one folder:
#   /            the showcase site, FR (site/docs/)        /en/  the site in English
#   /app/        the app (Vite build with base /vitrine/app/)
#   /decouvrir/  old presentation address → redirects to the site
#   /agents.md, /llms.txt  copies of the app's, so prompts shared before the move still resolve
# Usage: sh site/tools/assemble.sh [out-dir]   (default: pages/, git-ignored)
set -eu
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
OUT=${1:-$ROOT/pages}
cd "$ROOT"
if [ -e "$OUT" ]; then
  case "$OUT" in pages|dist|*/pages|*/dist|*/pages-*) rm -rf "$OUT" ;; *) echo "refusing to clear $OUT" >&2; exit 1 ;; esac
fi
mkdir -p "$OUT"
npx tsc --noEmit
VITRINE_BASE=/vitrine/app/ npx vite build --outDir "$OUT/app" --emptyOutDir
cp -R site/docs/. "$OUT/"
cp -R site/redirects/. "$OUT/"
for f in agents.md llms.txt; do
  [ -e "$OUT/$f" ] || cp "$OUT/app/$f" "$OUT/$f"
done
touch "$OUT/.nojekyll"
echo "assembled: $OUT"
