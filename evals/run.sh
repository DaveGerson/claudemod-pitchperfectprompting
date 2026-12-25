#!/usr/bin/env bash
# Runs the suite with and without the mod: evals/run.sh [claude plugin eval options]
# Eval sessions are headless and load no user settings, so this runs a copy of
# the mod whose "headless" option is on by default.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
copy=$(mktemp -d)
trap 'rm -rf "$copy"' EXIT
cp -R "$root/.claude-plugin" "$root/hooks" "$root/types" "$root/evals" "$copy/"
rm -rf "$copy/evals/results" "$copy/.claude-plugin/types"
node -e '
  const fs = require("fs"), file = process.argv[1]
  const manifest = JSON.parse(fs.readFileSync(file, "utf8"))
  manifest.userConfig.headless.default = true
  fs.writeFileSync(file, JSON.stringify(manifest, null, 2))
' "$copy/.claude-plugin/plugin.json"
claude plugin eval "$copy" --scaffold --trust-plugin --no-publish \
  --output-dir "$root/evals/results/$(date -u +%Y-%m-%dT%H-%M-%S)" \
  --concurrency 8 "$@" --allow-tools Write Edit
