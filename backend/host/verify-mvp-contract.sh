#!/usr/bin/env bash
# Native read-only Harness contract check; use the separately authorized local checkout.
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
harness=$(cd "${1:?usage: bash backend/host/verify-mvp-contract.sh /path/to/pinned-lingmiao-marketplace}" && pwd)
pin=b7b1f6fb743d6cfbe3339b5046d402001e2c9663
test "$(git -C "$harness" rev-parse HEAD)" = "$pin"
test -z "$(git -C "$harness" status --porcelain)"
node "$harness/plugins/lingmiao-ai-bridge/skills/dev-mvp/scripts/validate-mvp-contract.mjs" \
  --input "$root/docs/architecture/wcp/mvp-base.md" \
  --blueprint "$root/docs/architecture/wcp/architecture.md" \
  --prototype-baseline "$root/docs/prototypes/wcp/prototype-baseline.json" --json
