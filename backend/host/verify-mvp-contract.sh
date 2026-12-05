#!/usr/bin/env bash
# Native read-only Harness contract validation.
# Prefer a clean authorized full checkout when supplied. The default CI uses
# only the exact pinned upstream CLI and its single parser dependency.
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
pin=b7b1f6fb743d6cfbe3339b5046d402001e2c9663
if [[ "${1:-}" = --pinned-validator ]]; then
  test "$#" = 1
  plugin="$root/backend/host/tools/harness-pinned"
  node "$root/backend/host/tools/verify-pinned-harness.mjs"
  echo "WCP-HARNESS SOURCE_MODE PINNED_VALIDATOR_SNAPSHOT (not full checkout)"
else
  test "$#" = 1 || { echo 'usage: bash backend/host/verify-mvp-contract.sh <authorized-harness-checkout>|--pinned-validator' >&2; exit 1; }
  harness=$(cd "$1" && pwd)
  test "$(git -C "$harness" rev-parse HEAD)" = "$pin"
  test -z "$(git -C "$harness" status --porcelain)"
  plugin="$harness/plugins/lingmiao-ai-bridge"
  echo "WCP-HARNESS SOURCE_MODE CLEAN_PINNED_CHECKOUT"
fi
node "$plugin/skills/dev-mvp/scripts/validate-mvp-contract.mjs" \
  --input "$root/docs/architecture/wcp/mvp-base.md" \
  --blueprint "$root/docs/architecture/wcp/architecture.md" \
  --prototype-baseline "$root/docs/prototypes/wcp/prototype-baseline.json" --json
