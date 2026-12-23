#!/usr/bin/env bash
# Publishes the current commit to https://arkheon.tech (GitHub Pages, branch gh-pages).
# The previous version stays in the branch history; to go back: deploy/rollback.sh
set -euo pipefail
cd "$(dirname "$0")/.."

[ -z "$(git status --porcelain)" ] || { echo "Uncommitted changes. Commit first."; exit 1; }
npm run check
npm test
npm run build
# Pages needs the first for the domain; AdMob checks the second for our games
for f in CNAME app-ads.txt .nojekyll index.html; do [ -e "dist/$f" ] || { echo "dist/$f is missing"; exit 1; }; done

sha=$(git rev-parse --short HEAD)
git fetch -q origin gh-pages
index=$(mktemp -u)
export GIT_INDEX_FILE="$index"
(cd dist && git --git-dir=../.git --work-tree=. add -A -f .)
tree=$(git write-tree)
rm -f "$index"
unset GIT_INDEX_FILE
commit=$(git commit-tree "$tree" -p origin/gh-pages -m "deploy: $sha")
git push -q origin "$commit:refs/heads/gh-pages"
echo "Pushed $sha. Waiting for GitHub Pages..."

asset=$(grep -o 'assets/index-[^"]*\.js' dist/index.html | head -1)
for _ in $(seq 60); do
  if curl -fsS "https://arkheon.tech/?v=$RANDOM" | grep -q "$asset"; then
    curl -fsS https://arkheon.tech/app-ads.txt | grep -q '^google.com' || { echo "app-ads.txt is not served"; exit 1; }
    echo "Live: https://arkheon.tech ($sha)"
    exit 0
  fi
  sleep 5
done
echo "Pages has not served the new version after 5 minutes. Check: gh api repos/lestitan/ark/pages/builds/latest"
exit 1
