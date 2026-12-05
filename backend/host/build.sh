#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
upstream=$(cd "${1:?usage: bash backend/host/build.sh /path/to/fresh-jeecg-checkout}" && pwd)
pin=49c29032e18df784f1a75123d90647bc8f74cedb
test "$(git -C "$upstream" rev-parse HEAD)" = "$pin"
test -z "$(git -C "$upstream" status --porcelain)"
command -v mvn
java -version
mvn -version
start="$upstream/jeecg-boot/jeecg-module-system/jeecg-system-start"
test -f "$start/pom.xml"
test ! -e "$start/src/main/java/org/jeecg/wcp"
test ! -e "$start/src/main/resources/application-wcp-foundation.yml"
mkdir -p "$start/src/main/java/org/jeecg/wcp"
cp -R "$root/backend/host/src/main/java/org/jeecg/wcp/foundation" "$start/src/main/java/org/jeecg/wcp/"
# Build the same tested pure source into the candidate host; no duplicate arithmetic.
test ! -e "$start/src/main/java/wcp"
mkdir -p "$start/src/main/java/wcp"
cp -R "$root/backend/calculation-core/src/main/java/wcp/calculation" "$start/src/main/java/wcp/"
# Candidate-only isolated ordinary reference replay. Do not import the local
# filesystem/CLI tooling or route official calculation through QLExpress.
mkdir -p "$start/src/main/java/wcp/expression"
for source in TypedExpressionReference ControlledFeeExpression FeeExecutionPlan OrdinaryFeeDagReference FeePlanSnapshot FeeRateBinding; do
  cp "$root/backend/expression-reference/src/wcp/expression/$source.java" "$start/src/main/java/wcp/expression/"
done
python3 - "$start/pom.xml" "$root/backend/expression-reference/pom.xml" <<'PY'
from pathlib import Path
import xml.etree.ElementTree as ET
import sys
p=Path(sys.argv[1])
ns={"m":"http://maven.apache.org/POM/4.0.0"}
deps=ET.parse(sys.argv[2]).findall("m:dependencies/m:dependency",ns)
assert len(deps)==1
d=deps[0]
assert [d.findtext("m:"+k,namespaces=ns) for k in ("groupId","artifactId","version")]==["com.alibaba","qlexpress4","4.1.4"]
s=p.read_text()
assert s.count("<dependencies>")==1 and "qlexpress4" not in s
p.write_text(s.replace("<dependencies>","<dependencies>\n        <dependency><groupId>com.alibaba</groupId><artifactId>qlexpress4</artifactId><version>4.1.4</version></dependency>",1))
PY
build_id=$(git -C "$root" rev-parse HEAD)
[[ "$build_id" =~ ^[0-9a-f]{40}$ ]]
printf 'package wcp.calculation; public final class BuildIdentity { private BuildIdentity() {} public static final String ID="%s"; }\n' "$build_id" > "$start/src/main/java/wcp/calculation/BuildIdentity.java"
cp "$root/backend/host/src/main/resources/application-wcp-foundation.yml" "$start/src/main/resources/"
# Use the fixed PoC's compile-time tenant control switch. Business authorization
# still explicitly checks current membership and tenant-scoped grants.
python3 - "$upstream" <<'PY'
from pathlib import Path
import sys
p=Path(sys.argv[1])/"jeecg-boot/jeecg-boot-base-core/src/main/java/org/jeecg/config/mybatis/MybatisPlusSaasConfig.java"
s=p.read_text()
old="OPEN_SYSTEM_TENANT_CONTROL = false;"
assert s.count(old)==1
p.write_text(s.replace(old,"OPEN_SYSTEM_TENANT_CONTROL = true;"))
PY
cd "$upstream/jeecg-boot"
mvn -B -ntp -Pdocker -pl jeecg-module-system/jeecg-system-start -am -DskipTests -Dmaven.test.skip=true package
