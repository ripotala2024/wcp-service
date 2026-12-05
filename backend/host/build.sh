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
