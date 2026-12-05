# MVP-01 候选宿主（仅隔离开发）

从干净检出固定的公开 JEECG 源码，不复制整套上游到 WCP。唯一应用入口仍为上游 JeecgSystemApplication；WCP 自有代码在 backend/host 中。AD-002 保持 PROPOSED。

```sh
git clone https://github.com/jeecgboot/JeecgBoot.git /tmp/wcp-jeecg
git -C /tmp/wcp-jeecg checkout --detach 49c29032e18df784f1a75123d90647bc8f74cedb
bash backend/host/build.sh /tmp/wcp-jeecg
# 完整回放另需 Node 22.16.0/npm 10.9.2、固定 Playwright 1.56.1 与 Chromium，见下。
bash backend/host/verify-dev-runtime.sh /tmp/wcp-jeecg
```

历史实际 CI 47472482600 的 Temurin JDK 21.0.13.1、Maven 3.10.2 完成编译；尚未冻结 runner 及所有 Maven 传递依赖。构建脚本要求干净的固定上游检出并只复制 WCP 自有适配源码；每次用新检出，不长期维护 fork。编译当前不含纯内核的宿主接线；上游单元测试明确跳过，WCP 独立内核另行检查。

## 数据与启动顺序

验证脚本生成随机一次性凭据，创建临时 MySQL 8.4 / Redis 7.4 容器（镜像以历史 PoC 的 manifest digest 固定），绑定 127.0.0.1，导入固定上游官方系统 SQL。测试先刻意启动一次未迁移的宿主，确认不会误报就绪，随后停止并按正常次序迁移、启动。脚本中的容器名、端口仅供独立 CI runner，避免在已有开发或生产容器上执行。

正常顺序：系统 SQL 初始化 → 独立执行 `MYSQL_PWD` 环境变量下的 `bash backend/host/migrate-dev.sh <mysql-container>`（仅 disposable development DB）→ 设置 start-dev.sh 要求的 WCP_APP_PASSWORD、WCP_SIGNATURE_SECRET、WCP_MYSQL_PORT、WCP_REDIS_PORT、WCP_HTTP_PORT、WCP_UPLOAD_DIR → `bash backend/host/start-dev.sh <jar>` → SIGTERM 停止。凭据不写入仓库，启动脚本不将密码放在 java argv。上述临时迁移使用单操作者和 MySQL root；正式升级需要独立迁移账号、并发控制、最小运行账号权限和备份恢复门禁。不要在真实库使用实验脚本。

V001 建立 MOD-02 的空项目表 wcp_project，租户归属非空且正值，保留复合唯一键和列表索引；不初始化项目、标准或客户数据。wcp_schema_migration 记录版本和 SHA-256，同版本重复执行检查摘要与必要列；摘要不一致失败。MySQL DDL 隐式提交，若表已创建而回执未写入，重试必须失败，先核查并恢复临时库，不用 IF NOT EXISTS 掩盖半迁移。此非完整迁移框架或生产迁移验收。

## 健康契约

仅在 wcp-foundation profile 启用。当前 JEECG servlet context 内部路径：

| 路径 | 结果 |
| --- | --- |
| /jeecg-boot/health/live | HTTP 200 UP，不访问依赖 |
| /jeecg-boot/health/ready | HTTP 503 MYSQL_UNAVAILABLE / MIGRATION_REQUIRED / REDIS_UNAVAILABLE；依赖齐全仍返回 FOUNDATION_INCOMPLETE |

首个真实项目写读已在 CI 47473927035 / 47474017473 验证通过，但沿海预算单位工程、标准与计算尚未接通，ready 仍拒绝 503。外部无前缀路径与入口默认拒绝已在本地 Nginx 验证；不直接对外开放上游宿主。配置中的非必要功能禁用不是完整安全/裁剪验收。脚本通过也只能证明隔离环境、迁移及有限探针断言，不能声称 AC-15 整体完成或生产验收。

## 项目写读及浏览器回放

V002 增加 wcp_project_grant、wcp_project_create_receipt。V001/V002 首次及重复迁移、真实认证、创建及列表、并发幂等、权限拒绝与持久化数量已在 CI 47473927035 和 47474017473 验证通过（各 38 项 HTTP 断言）。新增撤权与会话失效测试，以及浏览器实测代码，结果以对应 CI 实际日志为准。

从仓库根目录，在独立 CI runner 执行：

```sh
npm ci --prefix frontend --no-audit --no-fund
# 以下工具仅在一次性测试目录安装，不进入前端运行依赖或应用 lockfile。
test_tools=$(mktemp -d)
npm install --prefix "$test_tools" --no-save --package-lock=false --ignore-scripts --no-audit --no-fund playwright@1.56.1
node "$test_tools/node_modules/playwright/cli.js" install --with-deps chromium
export WCP_PLAYWRIGHT_MODULE="$test_tools/node_modules/playwright"
bash backend/host/verify-dev-runtime.sh /tmp/wcp-jeecg
```

测试脚本读取自身临时 Redis 验证码及删除合成会话的缓存键，仅为隔离测试。不会打印令牌或客户凭据。不以此证明真实生产环境的全量权限撤销、JWT 时钟过期、TLS、安全或许可验收。浏览器使用 Vite 开发服务器和受限本地代理；不是正式生产部署或原型验收。

下一增量：先核验新增运行测试，再推进单位工程、版本化计价配置、标准及独立计算内核接线。无获准真实数据时只使用合成夹具。
