#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mvn -B -ntp org.apache.maven.plugins:maven-dependency-plugin:3.8.1:build-classpath -Dmdep.outputFile="$tmp/cp"
cp=$(cat "$tmp/cp")
mkdir -p "$tmp/classes"
javac -encoding UTF-8 -cp "$cp" -d "$tmp/classes" src/wcp/expression/TypedExpressionReference.java src/wcp/expression/ControlledFeeExpression.java src/wcp/expression/ControlledFeeBindingCli.java src/wcp/expression/FeeExecutionPlan.java src/wcp/expression/FeePlanSnapshot.java src/wcp/expression/FeeRateBinding.java src/wcp/expression/FeeRateCatalogCli.java src/wcp/expression/RateBoundFeeRun.java src/wcp/expression/LocalFeeSnapshotStore.java src/wcp/expression/FeeGraphCompileCli.java src/wcp/expression/OrdinaryFeeDagReference.java ../calculation-core/src/main/java/wcp/calculation/OrdinaryFeeReference.java ../calculation-core/src/main/java/wcp/calculation/RateCandidateReference.java test/wcp/expression/TypedExpressionProbe.java test/wcp/expression/ControlledFeeExpressionProbe.java test/wcp/expression/FeeExecutionPlanProbe.java test/wcp/expression/OrdinaryFeeDagProbe.java test/wcp/expression/FeePlanSnapshotProbe.java test/wcp/expression/LocalFeeSnapshotStoreProbe.java test/wcp/expression/FeeRateBindingProbe.java test/wcp/expression/RateBoundFeeRunProbe.java
if [[ $# -eq 0 ]]; then
  java -cp "$tmp/classes:$cp" wcp.expression.TypedExpressionProbe
  java -cp "$tmp/classes:$cp" wcp.expression.ControlledFeeExpressionProbe
  java -cp "$tmp/classes:$cp" wcp.expression.FeeExecutionPlanProbe
  java -cp "$tmp/classes:$cp" wcp.expression.OrdinaryFeeDagProbe
  java -cp "$tmp/classes:$cp" wcp.expression.FeePlanSnapshotProbe
  java -cp "$tmp/classes:$cp" wcp.expression.FeePlanSnapshotProbe --write "$tmp/archive"
  java -cp "$tmp/classes:$cp" wcp.expression.FeePlanSnapshotProbe --reopen "$tmp/archive"
  java -cp "$tmp/classes:$cp" wcp.expression.LocalFeeSnapshotStoreProbe "$tmp/private-store-tests"
  java -cp "$tmp/classes:$cp" wcp.expression.FeeRateBindingProbe
  java -cp "$tmp/classes:$cp" wcp.expression.RateBoundFeeRunProbe --test "$tmp/rate-run-test"
  java -cp "$tmp/classes:$cp" wcp.expression.RateBoundFeeRunProbe --write "$tmp/rate-run-disk"
  java -cp "$tmp/classes:$cp" wcp.expression.RateBoundFeeRunProbe --reopen "$tmp/rate-run-disk"
  WCP_EXPRESSION_CLASSPATH="$tmp/classes:$cp" node --test review-bindings.test.mjs review-fee-graph.test.mjs freeze-rate-catalog.test.mjs
elif [[ $# -eq 3 && "$1" == "--review" ]]; then
  node review-bindings.mjs compile "$2" "$3" "$tmp/classes:$cp"
elif [[ $# -eq 4 && "$1" == "--graph" ]]; then
  node review-fee-graph.mjs compile "$2" "$3" "$4" "$tmp/classes:$cp"
elif [[ $# -eq 5 && "$1" == "--graph-freeze" ]]; then
  node review-fee-graph.mjs freeze "$2" "$3" "$4" "$5" "$tmp/classes:$cp"
elif [[ $# -eq 5 && "$1" == "--rate-freeze" ]]; then
  node freeze-rate-catalog.mjs freeze "$2" "$3" "$4" "$5" "$tmp/classes:$cp"
else
  echo 'Usage: check.sh [--review AUTHORIZED_SOURCE_DIR LOCAL_REVIEW_TSV | --graph AUTHORIZED_SOURCE_DIR BINDINGS_TSV GRAPH_TSV | --graph-freeze AUTHORIZED_SOURCE_DIR BINDINGS_TSV GRAPH_TSV PRIVATE_STORE_DIR | --rate-freeze AUTHORIZED_SOURCE_DIR COMPONENT_VERSION EXPECTED_PAYLOAD_SHA PRIVATE_STORE_DIR]' >&2
  exit 2
fi
