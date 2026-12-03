# JEECG 后端底座局部 PoC 与边界审查

初稿日期：2026-12-03；续验更新：2026-12-04。AD-002 仍为 [PROPOSED]，用户确认 D-038 混合费用方向及继续验证底座，不等于批准 JEECG 生产选型。候选固定到 [v3.9.6](https://github.com/jeecgboot/JeecgBoot/releases/tag/v3.9.6)（2026-11-05 发布），upstream commit 49c29032e18df784f1a75123d90647bc8f74cedb。该版发布说明称修复 67 项安全问题，不能据此认定漏洞为零。根仓库 Apache-2.0；单独组件、二进制依赖、商用部署与升级义务需单独核查。

> 当前结论：真实宿主构建、启动及本报告限定的 HTTP 夹具复测已通过；修正两个适配问题后，CI 47206944146 的 31 项断言全部通过。原始失败和中间失败保留，详见 §6 及[脱敏回放摘录](jeecg-host-replay-20261204.md)。这不是全量生产授权、安全、许可或完整 Harness 蓝图验收。

## 1. 实际版本与源码边界

- [父 POM](https://github.com/jeecgboot/JeecgBoot/blob/49c29032e18df784f1a75123d90647bc8f74cedb/jeecg-boot/pom.xml)：Spring Boot 4.1.0、MyBatis-Plus 3.5.16、Shiro 3.0.0、java.version 17；PoC 用 Temurin 21；MySQL Connector/J 旧固定版本 8.0.27；不得认为生产兼容性已证明。依赖包含 JEECG 自有 Maven 仓库、Aliyun 镜像等，构建及供应链需可重复。
- [base-core POM](https://github.com/jeecgboot/JeecgBoot/blob/49c29032e18df784f1a75123d90647bc8f74cedb/jeecg-boot/jeecg-boot-base-core/pom.xml)、[system-biz POM](https://github.com/jeecgboot/JeecgBoot/blob/49c29032e18df784f1a75123d90647bc8f74cedb/jeecg-boot/jeecg-module-system/jeecg-system-biz/pom.xml) 和 [system-start POM](https://github.com/jeecgboot/JeecgBoot/blob/49c29032e18df784f1a75123d90647bc8f74cedb/jeecg-boot/jeecg-module-system/jeecg-system-start/pom.xml)：原系统模块仍直接依赖 Online、积木报表/BI、AIRAG 等；不使用 UI 入口不等于移除依赖及攻击面。应验证剥离或禁用能力的实际代价和许可；不继承默认 pgvector、微服务、消息中间件等运行架构。Redis 为现有框架实际依赖候选，非先前默认批准的缓存组件。
- [MybatisPlusSaasConfig](https://github.com/jeecgboot/JeecgBoot/blob/49c29032e18df784f1a75123d90647bc8f74cedb/jeecg-boot/jeecg-boot-base-core/src/main/java/org/jeecg/config/mybatis/MybatisPlusSaasConfig.java)：OPEN_SYSTEM_TENANT_CONTROL=false；TENANT_TABLE 注册名单之外 ignoreTable=true；租户 ID 取线程上下文，缺失时尝试请求，再缺失设为 0。sys_role/sys_user_role 的拦截登记为注释。需要 WCP 业务表受控注册、缺租户 fail closed、明确公共标准目录的合法访问边界；不能信任 header 或仅依赖 ORM 过滤。MyBatis SQL 拦截并不覆盖原生 JDBC/所有批处理、导入导出和任务。
- [JwtFilter](https://github.com/jeecgboot/JeecgBoot/blob/49c29032e18df784f1a75123d90647bc8f74cedb/jeecg-boot/jeecg-boot-base-core/src/main/java/org/jeecg/config/shiro/filters/JwtFilter.java)：请求 header 设置 TenantContext，afterCompletion 清理；[ShiroRealm](https://github.com/jeecgboot/JeecgBoot/blob/49c29032e18df784f1a75123d90647bc8f74cedb/jeecg-boot/jeecg-boot-base-core/src/main/java/org/jeecg/config/shiro/ShiroRealm.java) 存在受开关和已关联租户列表条件控制的租户成员检查。缺上下文、无成员、切租户、令牌/权限缓存及异步清理均要 HTTP 负例验证。
- [SysPermissionMapper.xml](https://github.com/jeecgboot/JeecgBoot/blob/49c29032e18df784f1a75123d90647bc8f74cedb/jeecg-boot/jeecg-module-system/jeecg-system-biz/src/main/java/org/jeecg/modules/system/mapper/xml/SysPermissionMapper.xml#L227-L329)：queryByUserWithTenantId 中租户套餐分支按 tenantId 过滤，但系统角色及部门角色 UNION 分支未在该 SQL 显式加租户过滤。[SysPermissionServiceImpl](https://github.com/jeecgboot/JeecgBoot/blob/49c29032e18df784f1a75123d90647bc8f74cedb/jeecg-boot/jeecg-module-system/jeecg-system-biz/src/main/java/org/jeecg/modules/system/service/impl/SysPermissionServiceImpl.java#L238-L273) 缺有效租户时回退 queryByUser，并合并 test role 菜单。此为固定源代码观察，不是已验证的漏洞或完整 Shiro 权限路径；需验证真实角色分配、缓存/菜单、操作授权。官方 [多租户说明](https://help.jeecg.com/java/saas/open/) 亦区分系统角色与租户套餐；不直接等同 WCP 企业内角色及项目授权。
- 推荐复用经验证的认证、用户、企业成员、组织、通用权限/审计及必要管理能力；WCP 权限适配单独校验实际租户成员关系、操作权限、项目授权、总部显式授权，不把菜单/套餐/系统管理员身份视为数据访问许可。独立 Java 计算模块不依赖 Shiro/JEECG/MyBatis；React 通过受控 HTTP API 使用，不复用低代码业务模型。

## 2. 实验及实际结果

[实验分支](https://github.com/ripotala2024/wcp-service/tree/b8b11b1a26bb50da27660dd0d895eb8220b3d409/experiments/jeecg-backend)，[CI 47135095066](https://github.com/ripotala2024/wcp-service/actions/runs/47135095066)。隔离 Ubuntu 24.04 jobs、独立 MySQL 8.4 容器、随机临时密码，仅 loopback，合成测试数据。检出固定公开上游；未复制上游全量代码、真实工程数据或数据库至 main。试验不部署公网服务，不启用商业功能。

### 官方系统 SQL

schema job 144354921649，completed/success，读取日志。未修改的官方 jeecgboot-mysql-5.7.sql 在实际 MySQL 8.4 成功导入；information_schema 查询为 143 张表，sys_user、sys_tenant、sys_user_tenant、sys_role、sys_user_role、sys_role_permission、sys_tenant_pack、sys_permission 存在。初始化脚本通过不等于完整服务启动、Flyway 升级、业务数据迁移、真实账号认证或授权。旧 demo 数据不得作为生产种子。

### 核心拦截器

core job 144354922132，JDK 21 + 官方 base-core 源码 Maven 编译，在检出的源码树中添加独立 JUnit 试验（不改变上游配置逻辑）。试验使用实际 MybatisPlusSaasConfig 和 MyBatis session factory 对 MySQL 读写；受控设置 TenantContext；未注册表、缺失上下文、显式 tenant 插入和 JDBC 为负对照/观察，不是 HTTP 登录或完整安全验收。

首次 core job 已完成，结论 failure；Maven 到达 testCompile 后，新增 WcpTenantProbeTest.java 的第 56、58 行 assertEquals(int, 泛型返回值) 出现重载歧义及泛型推断错误。由日志确认是试验断言编译缺陷，拦截器测试未实际执行；不据此判定 JEECG 不兼容，也不宣称运行通过。已修正为显式 intValue()（[实验 commit 84e5057](https://github.com/ripotala2024/wcp-service/commit/84e5057753eca4078aa8fc249e6f8d3afb6b5b13)），[复测 CI 47135806771](https://github.com/ripotala2024/wcp-service/actions/runs/47135806771) 已完成，结果见下。该次核心拦截器试验未运行完整宿主及 HTTP 登录/授权；后续宿主结果见 §6。

### 修正复测结果（已核对原始日志）

复测 CI 47135806771：schema job 144357451556、core job 144357450624 均 completed/success。上游固定版本 v3.9.6（49c2903），JDK 21，实际 Maven BUILD SUCCESS；1 个 JUnit 测试，7 组正向断言，0 failures / 0 errors / 0 skipped。schema 重复导入 143 表。使用真实 MySQL 和原始 JEECG 拦截器，直接设置受控 TenantContext，不通过 HTTP 认证。

| 检查 | 实际结果 |
| --- | --- |
| 默认系统租户开关 | false |
| 未注册业务表负对照 | 返回 3 个不同租户的夹具 ID [10,20,30] |
| 注册表后 A/B 租户查询 | 分别只返回本租户，PASS |
| 其他租户 ID 查询与更新 | 无记录、更新 0 行，PASS |
| 自定义 SQL JOIN | 正确返回本租户记录，PASS |
| 自动填充租户 INSERT | PASS |
| 缺 TenantContext | 返回 tenant 0 夹具 [30]，非 fail closed |
| 显式指定其他租户 INSERT | 实际写入 1 行，原拦截器未拒绝 |
| 原生 JDBC 查询 | 能读另一个租户记录（试验写入后 2 行），不受该拦截器保护 |
| 切换上下文 | PASS |

正向断言通过不能消除这些刻意构造的负对照所证明的安全缺口。不得信任客户端 tenant_id 或只依赖拦截器；需服务端验证身份、实际成员关系和操作/项目权限，拒绝缺业务租户和不相符写入、规范注册和跨租户查询，独立覆盖后台任务、原生 SQL 及导出。完整系统角色与租户套餐语义仍是待验项。

## 3. 裁剪复用原则（D-039）

用户明确非必要功能禁用即可，优先最少上游改动。保留经验证的通用认证、成员/租户、组织、权限、字典、日志等；代码生成仅开发工具；不启用不需要的 Online、AI、BI/大屏、积木报表、流程等业务能力，且不默认引入其外部运行服务。逐项核对实际配置、权限、路由/接口访问控制、后台任务、外部调用及依赖/许可证；仅菜单隐藏不是禁用验收。并非已有证据证明全部模块均可用配置关闭，必要时局部隔离，避免大规模 fork。专业业务和内核仍独立。具体功能白名单、关闭机制、依赖和安全门禁由宿主验证确定。

## 4. 剩余放行门禁

AD-002/OQ-14 尚未整体通过。真实 system-start + Redis + MySQL 构建/启动、HTTP 登录以及合成夹具范围内的授权和读写已在 §6 验证，不再记为未运行；仍须覆盖实际角色配置和管理入口、同一成员在不同租户具有不同权限及缓存/撤权、全量业务读写/复制/批量/导出/任务、事务与并发隔离、迁移和升级、独立计算内核接入、真实领域持久化、第三方依赖许可、安全及可裁剪性、部署和运维。浏览器/React 联调不由 HTTP 脚本替代。既有核心拦截器负对照仍成立，不能因新适配器通过而抹去。

若框架改造及版本升级成本高于通用能力复用收益，对照原生 Spring Boot + MyBatis-Plus + 明确鉴权及轻量后台；不改变已确认数据、计算、前端方向。

## 5. 完整宿主试验与最小化部署候选（Round 29）

用户同意继续验证 D-039，不等于生产选型批准。候选部署：现有集团独立部署内，Nginx 静态 React/HTTPS/明确 API 白名单，JEECG + WCP Java 单体，独立计算内核，MySQL 8.4，Redis 仅用于所需认证状态/缓存/锁能力。没有新增微服务网关、Nacos、MQ、pgvector 或 BI 平台的需求。Redis/Nginx 的版本、配置、运维与许可仍待审。此为拟议运行结构；后续 §6 的本地 HTTP 宿主测试不包含 TLS、实际 React 或生产部署验收。

### 源码复核

- [LowCodeModeInterceptor](https://github.com/jeecgboot/JeecgBoot/blob/49c29032e18df784f1a75123d90647bc8f74cedb/jeecg-boot/jeecg-boot-base-core/src/main/java/org/jeecg/config/firewall/interceptor/LowCodeModeInterceptor.java) 与 [LowCodeUrlsEnum](https://github.com/jeecgboot/JeecgBoot/blob/49c29032e18df784f1a75123d90647bc8f74cedb/jeecg-boot/jeecg-boot-base-core/src/main/java/org/jeecg/config/firewall/interceptor/enums/LowCodeUrlsEnum.java) 表明 prod 模式拦截列举的在线开发配置路径，admin/允许开发角色有例外，并非全部 Online/AI/BI 运行接口停用。[ShiroConfig](https://github.com/jeecgboot/JeecgBoot/blob/49c29032e18df784f1a75123d90647bc8f74cedb/jeecg-boot/jeecg-boot-base-core/src/main/java/org/jeecg/config/shiro/ShiroConfig.java) 中存在公开路径。故生产模式、权限配置和入口默认拒绝应联合验证，不能只隐藏菜单或称模块已物理剥离。
- [SysBaseApiImpl](https://github.com/jeecgboot/JeecgBoot/blob/49c29032e18df784f1a75123d90647bc8f74cedb/jeecg-boot/jeecg-module-system/jeecg-system-biz/src/main/java/org/jeecg/modules/system/service/impl/SysBaseApiImpl.java#L1247-L1284) 的角色集合查询按用户 ID；getUserPermissionSet 使用 queryByUser(userId)，开租户模式还合并 test 角色权限。属于固定源码证据，不是已验证的越权运行结论。复用平台角色配置，但 WCP 服务须明确检查当前获准租户、实际成员关系、该租户操作权限和项目授权；不依赖菜单、系统角色或客户端 header 单独判权。
- [application-docker.yml](https://github.com/jeecgboot/JeecgBoot/blob/49c29032e18df784f1a75123d90647bc8f74cedb/jeecg-boot/jeecg-module-system/jeecg-system-start/src/main/resources/application-docker.yml) 提供 ai-chat.enabled、quartz.auto-startup、xxljob.enabled、lowCodeMode 等候选配置；仍须检查启动 bean/任务/外部调用及实际禁用效果。上游 FlywayConfig 捕获迁移异常而继续启动，因此生产迁移需独立强制门禁，不能用服务启动判定迁移成功。

### 实际提交及范围

[实验 commit 44f7b97](https://github.com/ripotala2024/wcp-service/commit/44f7b97cf69377184b8a72ff44d590418453ba8b)，[完整宿主 CI 47192759993](https://github.com/ripotala2024/wcp-service/actions/runs/47192759993)。固定上游源码、JDK21、真实 system-start monolith；试验启用上游编译期租户开关，增加独立合成账号/企业/项目与授权适配器，官方 SQL 导入后使用 MySQL/Redis 临时实例。使用真实 login、CAPTCHA、JWT/Shiro 流程（仅从自有临时 Redis 读取该次测试验证码），不使用真实客户凭据。入口 Nginx 默认拒绝，只放行登录、验证码及特定测试 API；验证代表性未启用模块路径。候选配置关闭 AI 聊天和任务，非必要模块仍在 classpath；未启用 pgvector 服务。后端仅绑定 loopback。没有完整外部网络出口阻断的验证，不能据此宣称所有第三方调用已禁用。该试验为局部适配验证，不代表生产角色管理 UI、原生角色隔离、全量 API 白名单及安全验收。Flyway 在宿主试验中关闭，迁移仍未验。

上一轮读取时 host job 144562463900 尚在构建。2026-12-04 续接后读取最终状态和原始日志：该 job 已 completed/failure；构建、依赖及真实宿主启动通过，HTTP 试验停在 A_READ_OWN。原始失败未覆盖，诊断和后续复测见 §6。

实验夹具不进入 main 生产代码；具体剩余门禁按 §4、§6、§7 继续，不以旧的运行中状态代替最新结论。

## 6. 会话续接：两项适配修正与真实宿主回放（2026-12-04）

### 6.1 固定版本及执行历史

实验分支仍为 `poc/jeecg-backend`。已查询 GitHub compare，确认下列两个提交顺序继承原始失败 SHA，没有改写历史。[变更对照](https://github.com/ripotala2024/wcp-service/compare/44f7b97cf69377184b8a72ff44d590418453ba8b...e4f70006bd61acf2390ee640586fa8595e07d4dc)。时间为原始 CI UTC；对应东亚本地日期为 2026-12-04。

| 版本 / 宿主 CI / job | 结果 | 已观察事实 |
| --- | --- | --- |
| `44f7b97cf69377184b8a72ff44d590418453ba8b` / 47192759993 / 144562463900 | FAIL | 构建、依赖、宿主启动成功；验证码和三个登录断言成功；20:14:58Z 首次 A_READ_OWN 失败，HTTP 200，原脚本未记录业务响应结构 |
| `22d4da6d252c5e15df2dfe7340549aee3a73647f` / [47206060547](https://github.com/ripotala2024/wcp-service/actions/runs/47206060547) / 144610421026 | FAIL | 修正租户请求头后 A/B 本企业工程读取通过；无令牌返回 401；21:26:48Z MISSING_TENANT 返回 HTTP 200 / success=false / code=500，拒绝语义不合约 |
| `e4f70006bd61acf2390ee640586fa8595e07d4dc` / [47206944146](https://github.com/ripotala2024/wcp-service/actions/runs/47206944146) / 144613614751 | PASS | 构建、真实宿主启动、HTTP 试验步骤和清理步骤成功；21:31:41Z 日志明确输出 TOTAL 31，逐项断言已读取 |

同一最终 SHA 的 backend PoC 工作流 47206944025 状态为 completed/success；本轮没有重新逐行读取该工作流日志，因此不以它增加已核对断言数。§2 的历史核心拦截器证据按原执行版本保留。

### 6.2 根因与修正边界

**适配问题一：租户请求头契约不一致。** 固定上游 [CommonConstant](https://github.com/jeecgboot/JeecgBoot/blob/49c29032e18df784f1a75123d90647bc8f74cedb/jeecg-boot/jeecg-boot-base-core/src/main/java/org/jeecg/common/constant/CommonConstant.java) 定义 `TENANT_ID = "X-Tenant-Id"`，JwtFilter 用该常量设置 TenantContext；原试验客户端和控制器却使用 `tenant-id`。这不是大小写差异，而是两个不同字段名。修正 22d4da6 将 Java 三个入口绑定上游常量、Python 使用同一名称，并保留旧字段单独提交必须拒绝的负例。首次本企业读取由 FAIL 变为 PASS，金额断言未改变。

**适配问题二：拒绝异常被通用处理器改写。** 修正请求头后的实际 MISSING_TENANT 响应显示 `WCP denied` / `FORBIDDEN`，却是 HTTP 200 / code 500。固定上游 [JeecgBootExceptionHandler](https://github.com/jeecgboot/JeecgBoot/blob/49c29032e18df784f1a75123d90647bc8f74cedb/jeecg-boot/jeecg-boot-base-core/src/main/java/org/jeecg/common/exception/JeecgBootExceptionHandler.java) 的通用 Exception 处理器会返回普通 Result.error。修正 e4f7000 只在 WCP 试验控制器增加 ResponseStatusException 的局部映射，保留原状态码，输出无内部异常详情的固定错误码。相同 Python 脚本及同一缺租户请求随后返回 HTTP 403 / code 403。它修复的是对外拒绝协议，不证明此前曾越权读取成功。

两次修正没有修改租户成员、当前租户操作权限、项目授权的判定逻辑，没有放宽金额预期或将通用 500 当成拒绝成功。诊断只输出预定字段、数值和错误标记，不输出令牌、登录响应、原始客户数据或任意异常全文。修改限于试验适配文件；并未修改上游通用异常处理器或放开未启用模块。

### 6.3 本次 31 项断言覆盖

| 场景组 | 断言数 | 实际结果及边界 |
| --- | ---: | --- |
| 真实验证码和三个合成账号登录 | 4 | PASS；使用一次性自有 Redis 取得测试验证码，不涉及真实客户账号 |
| A/B 本企业读取、授权写入及持久化读回 | 4 | PASS；金额 100.00000000、300.00000000；写入 123.456 后读回 123.45600000 |
| 无令牌、缺租户、仅旧请求头、异租户、异企业工程 ID、同企业未授权工程 | 6 | PASS；明确 401/403，不接受一般性 500 |
| 请求体租户篡改、只读用户写入及两次拒绝后值不变 | 4 | PASS；拒绝后 A/B 夹具金额分别保持 100.00000000、300.00000000 |
| HQ 获明确授权的 A/B 读取、未授权项目拒绝、只读拒绝及值不变 | 5 | PASS；HQ 夹具也是两个企业的明确成员与获授权用户，不代表系统管理员天然跨企业访问 |
| 八个未启用路径经 Nginx 入口被拒绝 | 8 | PASS；仅证明所测入口路径返回 403，不等于模块物理移除或所有内部调用禁用 |
| 合计 | 31 | 有限合成夹具验证，不是全量生产权限矩阵 |

八个路径为 `/jmreport/list`、`/online/cgform/head/list`、`/airag/app/list`、`/jimubi/view`、`/sys/user/register`、`/openapi/call/example`、`/druid/index.html`、`/actuator/env`。

`NATIVE_SHIRO_EDIT_A 200 True` 仅是观察输出，不计入 31 项断言；没有验证同账号不同租户权限差异、权限撤销及缓存失效。实验宿主构建跳过上游 JUnit；上述 31 项是其后真实运行的 Python HTTP 断言，不能写成上游全部单元测试通过。清理步骤成功且日志记录删除两个临时容器；没有另做全量残留进程审计。

### 6.4 架构含义

实测支持继续按 D-039 最小复用方向推进：认证与必要通用能力可在真实宿主中联通，WCP 业务权限和错误协议需要明确适配边界。没有证据需要为了本次两处适配而推翻 React、MySQL、自主领域模型或独立计算内核，也没有证据允许省略服务端业务授权。

生产实现仍需统一受控 TenantScope / ProjectScope 和 API 错误契约，覆盖所有服务、后台任务和导出路径；不能复制夹具中的临时账号、表及逐入口 SQL 为最终生产实现。AD-002 仍为候选，不因 CI 绿色自动变为用户批准。

## 7. Harness 交接与下一有效动作

方法基线保持 `lingmiao-marketplace@bd00c65fb1502378430804a895d3fe15a4a74034`。已重新读取 dev-blueprint、dev-debug 及诊断、不可变回执相关要求。整体仍处于 dev-blueprint；本轮针对已观察的试验失败完成有限诊断、两项最小修正和真实回放，未进入 dev-mvp 或 dev-ship。

| 检查 | 状态 | 说明 |
| --- | --- | --- |
| 原始失败、修复提交、实际宿主回放与脱敏摘录 | PASS | 本文 §6 与关联摘录记录实际版本，不覆盖历史 FAIL |
| 源码修复祖先关系 | PASS | GitHub compare 确认 44f7b97 → 22d4da6 → e4f7000；main 文档提交不是新的试验候选 SHA |
| dev-debug/v2 完整 Bug Record、回归定义摘要及原生校验 | NOT_RUN | 尚未形成完整可机械交付的 v2 回执，不宣称 dev-debug 全流程 PASS；下一次沿原历史补齐，不伪造正式工单或回执 |
| 独立代码/架构复核及生产权限、安全、迁移、许可验收 | NOT_RUN | 本轮为作者自验与局部 PoC，非独立审查或生产放行 |
| 完整 blueprint-set 清单与原生校验器 | NOT_RUN | 四份主文档已有，blueprint-set.json 尚未建立，未执行完整蓝图校验；不能直接转入 MVP 实施 |
| Plane / Agent-OS 正式状态同步、外部记忆回写 | NOT_RUN | 本轮未操作，不将局部通过标为正式缺陷关闭 |

下一有效动作：在原回执历史上补齐诊断交接，并验证同一账号在 A 企业可编辑、B 企业只读时的租户切换、撤权和权限缓存行为，明确生产 WCP 授权适配契约；随后结合裁剪清单、迁移与依赖边界评审 AD-002，完成蓝图清单和独立评审，再进入 dev-mvp。既有产品和架构方向不重开，具体未决事项仍由 open-questions.md 维护。
