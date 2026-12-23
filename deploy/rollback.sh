#!/usr/bin/env bash
# Puts the previous deployment back online (as a new commit, nothing is lost).
set -euo pipefail
cd "$(dirname "$0")/.."
git fetch -q origin gh-pages
commit=$(git commit-tree 'origin/gh-pages~1^{tree}' -p origin/gh-pages -m "rollback: $(git rev-parse --short origin/gh-pages~1)")
git push origin "$commit:refs/heads/gh-pages"
