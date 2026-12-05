#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
classes=$(mktemp -d)
trap 'rm -rf "$classes"' EXIT
# Explicit source files: a missing source cannot silently produce a zero-match pass.
javac --release 17 -encoding UTF-8 -Xlint:all -Werror -d "$classes/main" src/main/java/wcp/calculation/ExactDecimal.java src/main/java/wcp/calculation/SyntheticCalculator.java src/main/java/wcp/calculation/AdjustmentReplay.java src/main/java/wcp/calculation/ProjectFeeReference.java src/main/java/wcp/calculation/RateCandidateReference.java src/main/java/wcp/calculation/OrdinaryFeeReference.java src/main/java/wcp/calculation/DualPriceReference.java
javac --release 17 -encoding UTF-8 -Xlint:all -Werror -cp "$classes/main" -d "$classes/test" src/test/java/wcp/calculation/ExactDecimalTest.java src/test/java/wcp/calculation/SyntheticCalculatorTest.java src/test/java/wcp/calculation/ReferenceArithmeticTest.java src/test/java/wcp/calculation/AdjustmentReplayTest.java src/test/java/wcp/calculation/ProjectFeeReferenceTest.java src/test/java/wcp/calculation/RateCandidateReferenceTest.java src/test/java/wcp/calculation/OrdinaryFeeReferenceTest.java src/test/java/wcp/calculation/DualPriceReferenceTest.java
java -cp "$classes/main:$classes/test" wcp.calculation.ExactDecimalTest
java -cp "$classes/main:$classes/test" wcp.calculation.SyntheticCalculatorTest
java -cp "$classes/main:$classes/test" wcp.calculation.ReferenceArithmeticTest
java -cp "$classes/main:$classes/test" wcp.calculation.AdjustmentReplayTest
java -cp "$classes/main:$classes/test" wcp.calculation.ProjectFeeReferenceTest
java -cp "$classes/main:$classes/test" wcp.calculation.RateCandidateReferenceTest
java -cp "$classes/main:$classes/test" wcp.calculation.OrdinaryFeeReferenceTest
java -cp "$classes/main:$classes/test" wcp.calculation.DualPriceReferenceTest
# The independent core currently permits only JDK java.math and java.util imports.
if grep -REn '^import[[:space:]]+(static[[:space:]]+)?' src/main/java | grep -Ev ':import (java\.math\.|java\.util\.)'; then
  echo 'Forbidden core import' >&2
  exit 1
fi
deps=$(jdeps --multi-release 17 -s "$classes/main")
printf '%s\n' "$deps"
test "$deps" = "main -> java.base"
