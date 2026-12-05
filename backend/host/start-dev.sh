#!/usr/bin/env bash
# Local-only candidate host; no public ingress or production credentials.
set -euo pipefail
jar=${1:?usage: bash backend/host/start-dev.sh /path/to/jeecg.jar}
test -f "$jar"
: "${WCP_APP_PASSWORD:?database credential required}"
: "${WCP_SIGNATURE_SECRET:?signature secret required}"
: "${WCP_MYSQL_PORT:?database port required}"
: "${WCP_REDIS_PORT:?redis port required}"
: "${WCP_HTTP_PORT:?HTTP port required}"
: "${WCP_UPLOAD_DIR:?private temporary upload directory required}"
export WCP_APP_PASSWORD WCP_SIGNATURE_SECRET WCP_MYSQL_PORT WCP_REDIS_PORT WCP_HTTP_PORT WCP_UPLOAD_DIR
mkdir -p "$WCP_UPLOAD_DIR"
# Keep credentials out of java argv and avoid shell tracing.
SPRING_APPLICATION_JSON=$(python3 - <<'PY'
import json,os
e=os.environ
def port(k):
    p=int(e[k])
    if not 1 <= p <= 65535: raise ValueError(k)
    return p
mysql=port("WCP_MYSQL_PORT")
redis=port("WCP_REDIS_PORT")
p=port("WCP_HTTP_PORT")
if len(e["WCP_SIGNATURE_SECRET"]) < 16: raise ValueError("signature secret too short")
print(json.dumps({
 "server.address":"127.0.0.1","server.port":p,
 "spring.datasource.dynamic.datasource.master.url":f"jdbc:mysql://127.0.0.1:{mysql}/jeecg-boot?useSSL=false&allowPublicKeyRetrieval=true&serverTimezone=UTC&tinyInt1isBit=false&connectTimeout=2000&socketTimeout=2000",
 "spring.datasource.dynamic.datasource.master.username":"wcp_app",
 "spring.datasource.dynamic.datasource.master.password":e["WCP_APP_PASSWORD"],
 "spring.datasource.dynamic.druid.max-wait":2000,
 "spring.data.redis.host":"127.0.0.1","spring.data.redis.port":redis,
 "spring.data.redis.password":"","spring.data.redis.timeout":"2s","spring.data.redis.connect-timeout":"2s",
 "jeecg.redisson.address":f"127.0.0.1:{redis}",
 "jeecg.signatureSecret":e["WCP_SIGNATURE_SECRET"],
 "jeecg.ai-rag.embed-store.host":"127.0.0.1","jeecg.ai-rag.embed-store.port":15432,
 "jeecg.path.upload":e["WCP_UPLOAD_DIR"],"jeecg.path.webapp":e["WCP_UPLOAD_DIR"],
 "logging.level.root":"INFO","logging.level.org.jeecg":"INFO"
}))
PY
)
export SPRING_APPLICATION_JSON
exec java -Xmx2g -jar "$jar" --spring.profiles.active=docker,wcp-foundation
