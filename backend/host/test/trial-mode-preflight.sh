#!/usr/bin/env bash
# These negative probes must fail before creating any resource or inspecting a jar.
set -euo pipefail
root=$(cd "$(dirname "$0")/../../.." && pwd)
cd "$root"
runtime=backend/host/verify-dev-runtime.sh
export WCP_VERIFY_PINNED_REFERENCE=0
unset WCP_AUTHORIZED_REFERENCE_DIR WCP_AUTHORIZED_RATE_SCENARIO WCP_AUTHORIZED_RATE_EVIDENCE_DIR WCP_VISUAL_DIR
reject() {
  local expected=$1; shift
  local result rc
  if result=$("$@" 2>&1); then echo 'WCP-TRIAL PREFLIGHT_UNEXPECTED_SUCCESS' >&2; return 1; else rc=$?; fi
  [[ "$rc" = 2 && "$result" = *"$expected"* ]] || { echo 'WCP-TRIAL PREFLIGHT_WRONG_FAILURE' >&2; return 1; }
}
reject WCP-RUNTIME\ INVALID_MODE bash "$runtime" /nonexistent --invalid-mode
reject WCP-TRIAL\ INTERACTIVE_PRIVATE_TERMINAL_REQUIRED env CI=true bash "$runtime" /nonexistent --trial
reject WCP-TRIAL\ CHECK_REQUIRES_DISPOSABLE_CI_RUNNER env -u GITHUB_ACTIONS bash "$runtime" /nonexistent --trial-check
reject WCP-TRIAL\ VISUAL_CAPTURE_NOT_ENABLED env WCP_VISUAL_DIR=/nonexistent GITHUB_ACTIONS=true bash "$runtime" /nonexistent --trial-check
reject WCP-TRIAL\ REAL_SOURCE_FORBIDDEN env WCP_VERIFY_PINNED_REFERENCE=1 WCP_AUTHORIZED_REFERENCE_DIR=/tmp GITHUB_ACTIONS=true bash "$runtime" /nonexistent --trial-check
echo 'WCP-TRIAL EARLY_PREFLIGHT_REJECTS_UNSAFE_MODE PASS'
