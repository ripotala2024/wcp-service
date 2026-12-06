# MVP-01 候选宿主（仅隔离开发）

从干净检出固定的公开 JEECG 源码，不复制整套上游到 WCP。唯一应用入口仍为上游 JeecgSystemApplication；WCP 自有代码在 backend/host 中。AD-002 保持 PROPOSED。

```sh
git clone https://github.com/jeecgboot/JeecgBoot.git /tmp/wcp-jeecg
git -C /tmp/wcp-jeecg checkout --detach 49c29032e18df784f1a75123d90647bc8f74cedb
bash backend/host/build.sh /tmp/wcp-jeecg
# 完整回放另需 Node 22.16.0/npm 10.9.2、固定 Playwright 1.56.1 与 Chromium，见下。
bash backend/host/verify-dev-runtime.sh /tmp/wcp-jeecg
```

历史实际 CI 47472482600 的 Temurin JDK 21.0.13.1、Maven 3.10.2 完成编译；尚未冻结 runner 及所有 Maven 传递依赖。构建脚本要求干净的固定上游检出并只复制 WCP 自有适配源码；每次用新检出，不长期维护 fork。宿主构建使用已独立测试的同一份纯 Java 计算源码，并生成实际构建 Git SHA；上游单元测试明确跳过，WCP 独立内核另行检查。

## 数据与启动顺序

验证脚本生成随机一次性凭据，创建临时 MySQL 8.4 / Redis 7.4 容器（镜像以历史 PoC 的 manifest digest 固定），绑定 127.0.0.1，导入固定上游官方系统 SQL。测试先刻意启动一次未迁移的宿主，确认不会误报就绪，随后停止并按正常次序迁移、启动。脚本中的容器名、端口仅供独立 CI runner，避免在已有开发或生产容器上执行。

正常顺序：系统 SQL 初始化 → 独立执行 `MYSQL_PWD` 环境变量下的 `bash backend/host/migrate-dev.sh <mysql-container>`（仅 disposable development DB）→ 设置 start-dev.sh 要求的 WCP_APP_PASSWORD、WCP_SIGNATURE_SECRET、WCP_MYSQL_PORT、WCP_REDIS_PORT、WCP_HTTP_PORT、WCP_UPLOAD_DIR → `bash backend/host/start-dev.sh <jar>` → SIGTERM 停止。凭据不写入仓库，启动脚本不将密码放在 java argv。上述临时迁移使用单操作者和 MySQL root；正式升级需要独立迁移账号、并发控制、最小运行账号权限和备份恢复门禁。不要在真实库使用实验脚本。

V001—V008 顺序建立项目/授权、单位工程/合成配置、标准与独立套额、输入价率版本、计算冻结与结果、只读参考快照及单位工程编辑租约。V009–V013 继续建立冻结项目汇总、参考来源/费率及个人运行归档（V013 冻结来源率原字节并保留 V012 旧行）；当前全链 V001–V013。V003/V004 只初始化研发合成配置和数据，真实参考配置不可采用或核价；不初始化客户或真实工程。wcp_schema_migration 记录版本和 SHA-256，同版本重复执行检查摘要与必要列；摘要不一致失败。MySQL DDL 隐式提交，若表已创建而回执未写入，重试必须失败，先核查并恢复临时库，不用 IF NOT EXISTS 掩盖半迁移。此非完整迁移框架或生产迁移验收。

## 健康契约

仅在 wcp-foundation profile 启用。当前 JEECG servlet context 内部路径：

| 路径 | 结果 |
| --- | --- |
| /jeecg-boot/health/live | HTTP 200 UP，不访问依赖 |
| /jeecg-boot/health/ready | HTTP 200 UP，mode=SYNTHETIC_DEVELOPMENT；必需依赖、迁移或合成配置不满足时 HTTP 503 MYSQL_UNAVAILABLE / MIGRATION_REQUIRED / REDIS_UNAVAILABLE / CONFIGURATION_REQUIRED |

固定 dfb987c 的 CI 47490478732 / 47490482826 已通过真实合成工作台、断网与冲突恢复；本轮新增 readiness 200 候选仅表示隔离研发环境的合成首链依赖可用，不等待某个用户项目或成功 run。缺迁移、必需合成配置缺失、MySQL/Redis 故障必须返回 503，live 不依赖外部服务。新候选运行证据以对应 CI 为准；不代表行业金标、生产可用或 AD-002 最终批准。外部 /health/live、/health/ready 经受限 Nginx 映射，禁止直接公开上游宿主。配置中的非必要功能禁用不是完整安全/裁剪验收。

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

## 原生契约复验（与运行证据分开）

在有权访问两仓库的本地环境，从 WCP 根目录执行：

```sh
bash backend/host/verify-mvp-contract.sh /path/to/pinned-lingmiao-marketplace
```

脚本要求 Harness 干净检出 b7b1f6fb743d6cfbe3339b5046d402001e2c9663，直接调用其原生只读 validator。默认 GitHub Actions 仓库 token 不假定有另一私有仓库权限，不引入新的跨库凭据。当前运行证据、机械复验、独立评审及行业验收状态以 mvp-base.md 后续实施记录为准。


## 授权真实参考数据的原生回读验证（AC-03/06 部分缺口）

普通 CI 仅运行独立合成参考夹具。实际原文件必须由有授权的操作人员在专用受控 Linux/Docker 研发环境中显式提供，不配置普通 CI 的跨私库 token，不把源文件、映射报告、数据库卷或 HTTP 原始响应作为工件上传。运行前确认源仓库权属、该环境的数据存放及清理范围，禁止在已有业务容器、生产服务器或共享 Docker daemon 上执行。

前置：按上文安装固定工具链，WCP 固定候选干净检出，使用 fresh JEECG checkout 完成宿主构建，并设置 WCP_PLAYWRIGHT_MODULE。授权源目录来自固定私有仓库 ripotala2024/wcp-docs@d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc 的 `发布数据/标准规则-v0`，只读取 reference-import.mjs 锁定的五个原文件；不得把 Excel 另存、编码转换或重新拼接的文件视为原始 blob。

```sh
# 在已授权的专用 runner 上，以实际本地目录替换占位路径。
# 不使用 set -x，不单独调用会打印真实映射正文的 reference-import CLI。
test -d "/path/to/authorized/wcp-docs/发布数据/标准规则-v0"
WCP_VERIFY_PINNED_REFERENCE=1 \
WCP_AUTHORIZED_REFERENCE_DIR="/path/to/authorized/wcp-docs/发布数据/标准规则-v0" \
bash backend/host/verify-dev-runtime.sh /tmp/wcp-jeecg
```

脚本仍从 disposable MySQL/Redis 开始，先完成合成业务回归，再验证固定文件 Git blob SHA-1、10248 的只读来源映射、真实 MySQL 持久化/重放、授权 HTTP 来源字段、跨企业/写入拒绝及禁止采用，最后检查停止和本次容器匿名数据卷移除。仅保留候选 SHA、固定阶段 PASS/BLOCKED、计数和必要脱敏诊断；若清理失败，应在该受控 runner 检查本次创建的资源，不执行全局 volume prune。容器/卷移除不是物理介质安全擦除证明。

验收判据：命令 exit 0，`WCP-REFERENCE-ROUNDTRIP REFERENCE_ONLY TOTAL 7 assertions`、`WCP-REFERENCE REAL_PINNED_STORAGE_AND_HTTP PASS (reference only)`、`WCP-RUNTIME STOP_CONFIRMED PASS`、`WCP-RUNTIME DISPOSABLE_STORAGE_REMOVED PASS` 都实际出现。任一失败或缺失仍 NOT_RUN/BLOCKED，不使用合成日志代替真实来源证据。即使成功也只闭合本次固定参考记录的来源回读，不自动启用真实标准核价或宣告 AC-14 行业黄金样本通过。

### 个人普通取费参考运行归档（候选宿主）

独立参考模块的固定五个 Java 源及 QLExpress 4.1.4 仅编入一次性候选宿主；正式 JDK-only 计算路径不改，不复制本地 CAS/CLI。V012 仅存个人参考场景完整原输入、来源视图、原独立核结果、计划/输入/回执原字节及摘要；租户+当前用户+命令唯一键、有限历史列表（50），新增需要既有 project:create 权限，读取须当前 project:read 且本人，未扩张 viewer 写权限。POST /api/v1/standards/REF-COASTAL-BUDGET-01/ordinary-reference-runs/create/{kind} 接受 commandId 与既有 fee-preview 完整 scenario，服务端重新验证实际来源/计算，双内核逐项一致后原子插入，重复同命令仅读回、异内容冲突。GET 同根路径列本人历史，GET /{id} 校验冻结字节及回执；POST /{id}/replay（空正文）仅同实际 build ID，独立重算冻结来源/场景与回执，不使用当前定额/费率。原手填百分数机制标明 EXPLICIT_SCENARIO_PERCENTAGE_ONLY，不是已采用标准费率；完整 V011 选定源率连接后续。所有flags false，无正式工程结果/当前指针、报表、规则发布、生产留存或清理。V012、真实原生宿主及授权待验证。

### V011 来源费率驱动普通参考预览（候选）

POST /api/v1/standards/REF-COASTAL-BUDGET-01/ordinary-rate-reference/{kind}/candidates：在已有普通参考请求中增加 expectedRatePayloadSha256，rates 为11个明确状态（NOT_COUNTED只feeCode/state；APPLIED需key含rateProjectId/feeType/feeRateName/distanceBand/regionCode/otherCondition）。禁止传 percentage。服务端读取同租户同kind的V007/V011，精确校验payload/view、项目叶及费码/类别；结构计划的零占位不执行。返回实际双价格、计划/目录指纹及原候选。POST /{kind}/preview 接受 scenario、expectedPlanSha256、expectedCatalogSha256、selections（每个计取feeCode/sourceId/choice/reviewRef/candidateSha256），候选绑定本人scope、来源/计划/策略；重新验证全部候选，不允许自行覆盖比例，费率实际来自固定源行。原JDK-only和QLExpress逐项对拍，返回完整逐项来源及trace；只读，无自动采用/正式核价/归档/出具。歧义明确审阅引用是机械记录非真实专家批准，不建立优先级。当前真实授权目录/审批未执行；CI临时扩展作者V011 fixture并恢复原字节。

### 固定来源费率个人归档（V013，候选）

沿用 V012 个人运行、租户/用户/命令唯一键和统一本人历史，不将固定来源费率伪装为手填场景。V013 增加明确 rate_origin 和固定 V011 原 UTF-8 payload / RATE_CATALOG / RATE_BINDINGS 三组实际字节及 SHA256，旧 V012 行默认手填且保留原 scenario-1/指纹；单行事务完成全部依赖，不发布部分记录。来源留存 POST /api/v1/standards/REF-COASTAL-BUDGET-01/ordinary-reference-runs/create-source/{kind}，正文 commandId、request（原来源 preview 完整请求）、expectedInputSha256、expectedRateProofSha256（上次完整预览所得）；当前数据/决策不一致409，原命令幂等回读，跨模式命令冲突。共用 GET 列表/详情及 POST replay。历史读取用冻结的 V011 原始字节和原完整场景重新构造候选/决策/计划/输入及核对历史回执，不查询现行目录，不执行费用算术；明确重放才用冻结 V007 来源重算双价格、原JDK核和DAG全回执。回传选中原行及证据指纹，不向页面输出原始整库字节。所有参考flags false，不变更正式工程及出具。真实授权目录、行业费率审阅/专业策略仍待核；每运行完整闭包独立保存的容量、保留/去重策略未批准为生产存储。

### 实际授权来源费率运行纵向验证（候选）

新增 `WCP_AUTHORIZED_RATE_SCENARIO` 可选本地场景文件，仅在 `WCP_VERIFY_PINNED_REFERENCE=1` 和明确授权的固定原目录下启用。文件要求仓库之外的绝对真实普通文件、严格有界 UTF-8、JSON.stringify 紧凑 JSON（可有结尾换行；禁止重复键），实际原始SHA256留作本地证据。格式 `WCP-AUTHORIZED-SOURCE-RATE-SCENARIO-1`：

- 顶层 schemaVersion、sourceRevision（固定 d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc）、authorizationRef、scopeReviewRef、expectedQuotaPayloadSha256、expectedRatePayloadSha256、scenario。两个摘要必须独立核对实际固定 V007/V011 导入投影，授权/范围引用必须为真实记录。
- scenario：quantity（正数）、marketPrices（两条实际资源 sourceId/price，非伪行）、amountScale（0–8）、rateCoefficient（1）、otherRegulatoryAmount、specialTaxAmount（0）、equipmentAmount（0）、rates（11项完整费态）。
- 每个 NOT_COUNTED 行为 feeCode/state/reviewRef；每个 APPLIED 行为 feeCode/state/key/sourceId/choice/reviewRef；key 只含 rateProjectId、feeType、feeRateName、distanceBand、regionCode、otherCondition 原始字段（空源值明确空字符串），choice 仅 UNIQUE_EXACT 或 REVIEWED_CANDIDATE，至少一个实际计取源行。操作者须先核定真实适用范围和明确选择，工具不生成费率决策，不传手填百分数给来源引擎。

```sh
WCP_VERIFY_PINNED_REFERENCE=1 \
WCP_AUTHORIZED_REFERENCE_DIR=/authorized/standard-rules-v0 \
WCP_AUTHORIZED_RATE_SCENARIO=/authorized/source-rate-scenario.json \
bash backend/host/verify-dev-runtime.sh /path/to/fresh-jeecg-checkout
```

只在已有一次性环境、真实V007/V011原文件回读通过之后执行实际候选、逐项原行/比例/证据核验、独立实现参考对拍、V013实际字节归档、历史读取/重算/幂等/隔离。未提供时明确 NOT_RUN；普通CI不读取真实源目录/场景，不上传原始费率或工程数据。该机械实际来源闭环不构成专家适用性批准、不替代独立G05或正式出具。

### 授权实际运行的独立证据留存（候选）

一次性验证会删除MySQL及临时卷。确需保留原始授权来源、场景、价格及计算证据时，另外明确设置 `WCP_AUTHORIZED_RATE_EVIDENCE_DIR` 为仓库外、本人拥有的绝对真实0700本地目录；授权场景与原目录仍必须同时提供，普通CI不允许该变量。仅在实际来源候选、预览、V013留存、本人GET及显式POST replay和隔离均成功后，采集三个不同requestId的实际HTTP响应原字节，以及一次性MySQL同一运行7类归档原字节（scenario/plan/input/receipt/V011 payload/catalog/proof），逐一核对实际摘要、运行/来源/选择与完整回读，再以 SHA256 内容寻址原子不覆盖发布0400 `<sha256>.json`。保留实际授权场景文件同字节；不保存认证头/密码，不打印原始值或路径。仅聚合及摘要输出。正常CI只在临时私有目录验证作者1428单元归档证据，然后销毁。

离线校验：
```sh
node backend/host/tools/source-reference-evidence.mjs verify /authorized/evidence/<sha256>.json <sha256> <实际构建提交SHA>
```
使用独立保管的预期摘要/候选；验证数据完整性、原始字节与独立请求身份，并不证明HTTP真实性或审批真实性（这些仍依赖受信运行环境及独立审查），不等同数字签名、正式G05 observation或报表，不主动上传。输出目录为显式受信私人POSIX路径，原证据不允许覆盖，生产级存储、授权分发及保留期未批准。

### 个人参考历史明细 XLSX（候选）

已留存的 V012/V013 本人历史记录支持 GET `/api/v1/standards/REF-COASTAL-BUDGET-01/ordinary-reference-runs/{id}/reference-report.xlsx`。固定版本 WCP-ORDINARY-REFERENCE-XLSX-1，七个表含冻结运行/指纹、资源与明确排除伪行、16费项、实际选择来源、节点/依赖/表达式。只读冻结记录，不重算、不查现行源、不正式出具；金额/数量/百分数/标识均精确文本，避免Excel公式和二进制数值转换。客户端核对运行及回执、实际文件SHA256/格式版本；文件名明确reference-only。行业单价、正式报表及独立专项/设备输出未提供。普通CI以独立Python实际OOXML全量回读与授权测试验证，不构成Excel/Office完整视觉或G05验收。

工作台下载在本人历史区执行，验证实际报表SHA256/长度/运行/回执/版本后才保存。授权来源验证可将实际下载工作簿加入私有证据 WCP-SOURCE-REFERENCE-EVIDENCE-2（原版本1仍可读取）；离线重验调用独立Python解析实际OOXML并与原冻结记录全行匹配，明确 referenceReportCaptured 与 officialReportProduced=false。真实证据不上传普通CI，正式 G05 报表仍缺。

## 固定候选复现清单（2026-12-06，隔离研发）

以 `309b0596bef7566847e595f52c89fa7216826767` 为已通过双轮的历史候选；[固定历史证据](../../docs/architecture/wcp/evidence/verification-309b059.json)。复验后续分支必须替换成待验证40位SHA，不继承历史PASS。专用 Linux（实际 CI ubuntu-24.04），Git、Bash、Temurin 21、Maven、Python 3、curl、OpenSSL、Docker daemon、Nginx、Node 22.16.0/npm 10.9.2；Playwright 1.56.1 使用其 Chromium。固定宿主源码与镜像见上文。CI runner、JDK/Maven patch及全传递依赖尚未完全固定，非位级可重复生产镜像。普通回放严禁真实数据、已有业务Docker daemon或外部网络入口；脚本会创建并销毁测试资源，不是持续部署服务。

在授权专用一次性 runner 从已检出的 WCP 仓库执行（先确认无已有服务、端口占用或同名测试容器；MySQL/Redis 127.0.0.1:13306/16379，宿主18080、受限Nginx18081、Vite4173；不删除已有资源来腾端口）：

```sh
set -euo pipefail
umask 077
candidate=309b0596bef7566847e595f52c89fa7216826767
test -z "$(git status --porcelain)"
git checkout --detach "$candidate"
test "$(git rev-parse HEAD)" = "$candidate"
test "$(node -v)" = v22.16.0
test "$(npm -v)" = 10.9.2
for cmd in git java mvn python3 curl openssl docker nginx node npm; do command -v "$cmd"; done
docker info >/dev/null
if docker container inspect wcp-mvp-mysql >/dev/null 2>&1 || docker container inspect wcp-mvp-redis >/dev/null 2>&1; then
  echo 'Use an empty dedicated runner; existing WCP containers found' >&2
  exit 1
fi
work=$(mktemp -d)
git clone https://github.com/jeecgboot/JeecgBoot.git "$work/upstream"
git -C "$work/upstream" checkout --detach 49c29032e18df784f1a75123d90647bc8f74cedb
bash backend/host/build.sh "$work/upstream"
npm ci --prefix frontend --no-audit --no-fund
npm run build --prefix frontend
npm install --prefix "$work/browser" --no-save --package-lock=false --ignore-scripts --no-audit --no-fund playwright@1.56.1
node "$work/browser/node_modules/playwright/cli.js" install --with-deps chromium
export WCP_PLAYWRIGHT_MODULE="$work/browser/node_modules/playwright"
unset WCP_VERIFY_PINNED_REFERENCE WCP_AUTHORIZED_REFERENCE_DIR WCP_AUTHORIZED_RATE_SCENARIO WCP_AUTHORIZED_RATE_EVIDENCE_DIR
mkdir "$work/visual"
export WCP_VISUAL_DIR="$work/visual"
bash backend/host/verify-dev-runtime.sh "$work/upstream" 2>&1 | tee "$work/runtime.log"
node backend/host/tools/visual-evidence.mjs collect "$WCP_VISUAL_DIR"
node backend/host/tools/visual-evidence.mjs verify "$WCP_VISUAL_DIR" "$candidate" "$candidate"
```

独立内核/表达式/原版Harness检查：`bash backend/calculation-core/check.sh`、`bash backend/expression-reference/check.sh`、`bash backend/host/verify-mvp-contract.sh --pinned-validator`、`node backend/host/tools/check-pinned-evidence.mjs`。实际CI还执行G05、参考映射及视觉清单等作者机制测试，完整命令以固定候选的两个工作流为准。保留真实候选/checkout SHA、退出状态、原始日志、实际环境版本、截图摘要（仅合成图）；期待 SYNTHETIC_FIRST_LOOP_PASS、STOP_CONFIRMED PASS、DISPOSABLE_STORAGE_REMOVED PASS、27 captures/15 of 17 partial states，四组真实源仍NOT_RUN。任一缺失，保留失败；不能仅凭构建通过认定运行成功。脚本停止后页面不会继续服务。不得上传原始凭据/HTTP响应/数据库卷；确认路径及授权后清理本次工作目录，不全局prune。上述组合说明从已跑CI步骤归纳，尚未独立本地复跑。

### 真实源执行与验收分界

普通运行完成后，另开专用授权runner，重复固定代码、上游构建及工具链准备。用仓库外原文件目录与授权实际场景，禁用合成截图，不向普通CI上传文件；不打开shell追踪，不在不受信环境留完整日志。逐项核对原始固定blob及授权范围（当前发布目录16个pin元数据均匹配，不是实际字节验收）。必须提供实际场景才可能闭合全部四组；只提供源目录不足以闭合第四组。

| 必须实际出现的原生标记 | 范围 |
| --- | --- |
| WCP-REFERENCE REAL_PINNED_STORAGE_AND_HTTP PASS | 原生定额固定参考持久化与授权HTTP |
| WCP-RATE-REFERENCE REAL_PINNED_STORAGE_AND_HTTP PASS | 固定费率投影与授权HTTP |
| WCP-ORDINARY-REFERENCE REAL_PINNED_SOURCE_TO_REFERENCE_FEES PASS | 真实源到普通参考费项 |
| WCP-ORDINARY-RATE-BOUND REAL_PINNED_SOURCE_ARCHIVE_REPLAY PASS | 实际适用场景来源率留存/重放 |

全部四组、命令退出0、停止及清理均观察到方可写本次真实参考纵切通过；G05正式验收另按 [g05-intake.md](../../docs/architecture/wcp/g05-intake.md) 执行，须有独立期望及实际正式输出。持续多人试用部署另核定账号与租约策略、最小权限、Redis认证、TLS/入口、备份恢复、迁移、数据许可/审计、安全与容量；当前脚本只绑定loopback且销毁卷，无生产部署批准。

## 固定原型本地原件采集与候选逐态配对（仅授权隔离环境）

固定原件来自 wcp-docs@d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc 的 index.html（Git blob 53a8ec81f9bb991b05afc16e5863c369a494d6df，1251160 bytes）。原件含嵌入业务演示与部分历史数据：仅由有授权的操作者在专用离线/受控环境从固定检出提供原始文件，不重新保存、不复制到服务仓或普通CI、不上传截图。候选截图从对应GitHub Actions下载的合成ZIP安全解包至私有目录（拒绝路径穿越、重复文件与链接），核对平台ZIP摘要；工具进一步对27张候选PNG、sidecar及清单做原有完整校验。以下是已验证历史候选5d1a419的实际Push attempt2例子；其他候选必须替换全部身份参数：

```sh
umask 077
# 目录均为仓库外实际绝对、规范路径（无符号链接）；review目录本人0700
# output-5d1a419 必须尚不存在；使用已安装的 Playwright 1.56.1 Chromium
export WCP_PLAYWRIGHT_MODULE=/private/tools/node_modules/playwright
node backend/host/tools/original-prototype-capture.mjs \
  /private/wcp-docs-pinned/index.html \
  /private/review/output-5d1a419 \
  /private/review/candidate-15969410583 \
  5d1a4196e30088197dc87f7852f22fde084ae272 \
  5d1a4196e30088197dc87f7852f22fde084ae272 \
  47604565732 2
```

工具本身拒绝CI/GITHUB_ACTIONS环境，核对原件字节长度与固定Git blob，候选目录清单须独立复验并匹配显式SHA、run、attempt。原件只经Chromium内存路由提供，无网络服务，对其他请求拒绝；不写原型源、不调用导出、不确认重置、不注入页面私有状态。每态全新context，固定1440x960视口；实际seed页面交互定位，异常状态若不可达则NOT_CAPTURED，不修改内部业务对象。输出原件图片与prototype-pair-index.json仅本地保管；状态索引明确候选为局部区域截图、原件为全视口，不能直接像素等同。退出0表示17态原件采集成功（不表示通过视觉）；退出2表示部分状态未捕获；退出1表示预检或执行失败。每个PAIR_READY_FOR_HUMAN_REVIEW仍为NOT_REVIEWED，人工需核对导航、作用域、布局、内容、交互及缺失。没有候选对应图片的STATE-project-report-invalid和STATE-basedata-rejected继续NOT_PAIRED；即使原型原件捕获也不代表候选功能完成。原件导入拒绝是原型演示，不是实际标准包导入。当前代码与两组作者机制检查待CI；真实原件运行/逐态对比、辅助技术及Office仍未执行。

## 前台隔离试用模式（候选，非持续部署）

复用上文固定 JEECG 构建、V001–V013 迁移、MySQL/Redis 固定镜像和默认拒绝的 Nginx/Vite 本地代理。普通 `verify-dev-runtime.sh <upstream>` 保持全量验证并自动清理；新增显式 `--trial` 只用于专用 Linux 开发机的前台交互终端。模式拒绝 CI、真实来源模式、截图工件目录、远程 Docker、同名现有容器和占用的固定端口，检查已构建 JAR 内 BuildIdentity 与当前 WCP 检出 SHA 一致。不使用真实工程或真实标准源，不在已有业务宿主运行，不启用公网入口或长期留存。检查不能证明机器本身符合数据安全要求，仍须操作者确认专用环境。

先在新检出的候选仓库根目录按“固定候选复现清单”准备 JDK21、Maven、Node22.16.0/npm10.9.2、Docker、Nginx 等及固定 fresh JEECG 源码。构建一次并安装前端锁定依赖：

```sh
# 使用专用隔离 Linux 主机上的私人终端，不执行 set -x，不使用 tee 记录凭据。
umask 077
test -z "$(git status --porcelain)"
git rev-parse HEAD
# 这里的 upstream 是专用工作目录外的新检出，不是既有客户工程。
bash backend/host/build.sh /path/to/fresh-jeecg-checkout
npm ci --prefix frontend --no-audit --no-fund
unset WCP_VERIFY_PINNED_REFERENCE WCP_AUTHORIZED_REFERENCE_DIR WCP_AUTHORIZED_RATE_SCENARIO WCP_AUTHORIZED_RATE_EVIDENCE_DIR WCP_VISUAL_DIR
bash backend/host/verify-dev-runtime.sh /path/to/fresh-jeecg-checkout --trial
```

启动先实际完成隔离初始化和迁移检查，然后显示 WCP-TRIAL READY。操作终端会显示本次随机合成账号密码（账号 wcp_mvp_a，企业91001）；浏览器访问 `http://127.0.0.1:4173/`，按页面图片输入验证码。初始无项目，必须在 UI 中显式创建。没有 Playwright 依赖要求；默认合成标准配置可用于套额、输入、保存、核价、查看报表。实际来源参考目录在此模式未导入；不要把该试用称为真实工程试算。若浏览器和专用机器不在一起，可由已授权操作者使用自身已配置的 SSH 本地转发（如 `ssh -N -L 4173:127.0.0.1:4173 <专用主机>`），仍访问本机 loopback，不开放服务端口；不建议暴露 Vite、Nginx、JEECG、MySQL 或 Redis。

独立试用步骤：建合成项目及单位工程，套用 SYNTH-ARITH-001，工程量250，工料机采用全部标准基价，施工取费明确计取0.1，保存后执行计算；按合成首链契约预期 385.00。预览计算明细，下载并查看研发 Excel；返回项目列表再打开工程核对输入与当前运行。以上不代表 G05 或行业标准结果。

在操作终端按 Enter 正常停止，检查 WCP-TRIAL STOP_CONFIRMED PASS 和 WCP-RUNTIME DISPOSABLE_STORAGE_REMOVED PASS。试用数据随临时库销毁，不提供续用或备份恢复承诺；退出浏览器不等于停止终端进程。SIGINT/SIGTERM 触发本次资源清理，但不伪造正常停止证据。异常时仅核对本次容器 ID/私有目录，不全局 prune、不删除既有资源。删除临时卷不证明物理介质擦除。凭据仅在私人终端显示，禁止上传终端录屏或凭据；CI 的 `--trial-check` 独立模式不打印密码、不进入交互等待、不导入真实源，使用真实 Chromium 完成空库登录、建项目、套额、385.00、报表下载摘要、重开与跨租户拒绝，并确认实际 DB、停止和清理。该模式的真实CI结果仍以具体候选日志为准，人工前台终端交互与远程转发并未因此验收。

## 固定沿海主定额库整库只读预检（不导入）

```sh
# 仅在明确授权的独立目录执行；原文件必须与固定源 Git blob 完全一致。
node backend/host/tools/coastal-catalog-source-audit.mjs /authorized/standard-rules-v0
```

工具固定 wcp-docs@d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc 的7个原CSV（含定额章节、工料机库），按原始字节数及 Git blob SHA-1 校验后读取完整 CSV。诊断仅限沿海水工主库 CN-19Water-Coastal-SGJZ-DE 与其引用的工料机库；检查库关联、章节父链、定额/资源/类型/消耗身份与引用、缺失必要原始值及发布状态。仅对 raw 类型0/1/2且仅计量=0的可发布消耗检查普通资源必需量价；类型3基价伪行、仅计量、其他原始类型分别统计，计数可能交叉，不将其自动作为普通资源，也不判定各专业规则。合法零、空值、非法数值文本及负值分开；不推断基数、市场价、地区费率、行业舍入或正式采用。源结构错误或上述普通量价必需值缺失/非法时退出非零；退出0只表示这个窄结构预检通过，仍须人工审查，所有放行标志恒false。不输出原始金额、费率、公式或行正文，不写数据库，不改变标准包管理权限和导入契约。

实际固定源的隔离连接器只读观察见 [coastal-catalog-source-observation.json](../../docs/architecture/wcp/evidence/coastal-catalog-source-observation.json)。本地 Node 文件 CLI 需授权原文件实际执行；普通CI仅作者小型结构夹具，不加载真实文件。原生 V007/V011/V013 真实目录回读、正式导入、行业核价和 G05 仍独立验证。
