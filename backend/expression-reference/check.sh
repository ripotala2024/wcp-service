#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mvn -B -ntp org.apache.maven.plugins:maven-dependency-plugin:3.8.1:build-classpath -Dmdep.outputFile="$tmp/cp"
cp=$(cat "$tmp/cp")
mkdir -p "$tmp/classes"
javac -encoding UTF-8 -cp "$cp" -d "$tmp/classes" src/wcp/expression/TypedExpressionReference.java src/wcp/expression/ControlledFeeExpression.java test/wcp/expression/TypedExpressionProbe.java test/wcp/expression/ControlledFeeExpressionProbe.java
java -cp "$tmp/classes:$cp" wcp.expression.TypedExpressionProbe
java -cp "$tmp/classes:$cp" wcp.expression.ControlledFeeExpressionProbe
