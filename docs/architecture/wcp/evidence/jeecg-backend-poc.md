# JEECG 后端底座局部 PoC 与边界审查

日期：2026-12-03。AD-002 仍为 [PROPOSED]，用户确认 D-038 混合费用方向及继续验证底座，不等于批准 JEECG 生产选型。候选固定到 [v3.9.6](https://github.com/jeecgboot/JeecgBoot/releases/tag/v3.9.6)（2026-11-05 发布），upstream commit 49c29032e18df784f1a75123d90647bc8f74cedb。该版发布说明称修复 67 项安全问题，不能据此认定漏洞为零。根仓库 Apache-2.0；单独组件、二进制依赖、商用部署与升级义务需单独核查。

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

首次 core job 已完成，结论 failure；Maven 到达 testCompile 后，新增 WcpTenantProbeTest.java 的第 56、58 行 assertEquals(int, 泛型返回值) 出现重载歧义及泛型推断错误。由日志确认是试验断言编译缺陷，拦截器测试未实际执行；不据此判定 JEECG 不兼容，也不宣称运行通过。已修正为显式 intValue()（[实验 commit 84e5057](https://github.com/ripotala2024/wcp-service/commit/84e5057753eca4078aa8fc249e6f8d3afb6b5b13)），[复测 CI 47135806771](https://github.com/ripotala2024/wcp-service/actions/runs/47135806771) 已完成，结果见下。完整宿主启动及 HTTP 登录/授权仍未运行。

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

AD-002/OQ-14 尚未通过：完整 system-start + Redis + MySQL 真实启动与升级、浏览器/独立 React 或 HTTP 登录、两企业成员/多角色及总部显式授权、伪造/缺失租户、跨租户读写/复制/导出、项目范围、事务与任务隔离、第三方依赖许可和可裁剪性、实际应用写读、独立计算内核适配。核心拦截器结果按实际日志核对，不视为完成生产选择。若框架改造及版本升级成本高于通用能力复用收益，对照原生 Spring Boot + MyBatis-Plus + 明确鉴权及轻量后台；不改变已确认数据、计算、前端方向。

## 5. 完整宿主试验与最小化部署候选（Round 29）

用户同意继续验证 D-039，不等于生产选型批准。候选部署：现有集团独立部署内，Nginx 静态 React/HTTPS/明确 API 白名单，JEECG + WCP Java 单体，独立计算内核，MySQL 8.4，Redis 仅用于所需认证状态/缓存/锁能力。没有新增微服务网关、Nacos、MQ、pgvector 或 BI 平台的需求。Redis/Nginx 的版本、配置、运维与许可仍待审。此为拟议运行结构，不是已通过宿主测试。

### 源码复核

- [LowCodeModeInterceptor](https://github.com/jeecgboot/JeecgBoot/blob/49c29032e18df784f1a75123d90647bc8f74cedb/jeecg-boot/jeecg-boot-base-core/src/main/java/org/jeecg/config/firewall/interceptor/LowCodeModeInterceptor.java) 与 [LowCodeUrlsEnum](https://github.com/jeecgboot/JeecgBoot/blob/49c29032e18df784f1a75123d90647bc8f74cedb/jeecg-boot/jeecg-boot-base-core/src/main/java/org/jeecg/config/firewall/interceptor/enums/LowCodeUrlsEnum.java) 表明 prod 模式拦截列举的在线开发配置路径，admin/允许开发角色有例外，并非全部 Online/AI/BI 运行接口停用。[ShiroConfig](https://github.com/jeecgboot/JeecgBoot/blob/49c29032e18df784f1a75123d90647bc8f74cedb/jeecg-boot/jeecg-boot-base-core/src/main/java/org/jeecg/config/shiro/ShiroConfig.java) 中存在公开路径。故生产模式、权限配置和入口默认拒绝应联合验证，不能只隐藏菜单或称模块已物理剥离。
- [SysBaseApiImpl](https://github.com/jeecgboot/JeecgBoot/blob/49c29032e18df784f1a75123d90647bc8f74cedb/jeecg-boot/jeecg-module-system/jeecg-system-biz/src/main/java/org/jeecg/modules/system/service/impl/SysBaseApiImpl.java#L1247-L1284) 的角色集合查询按用户 ID；getUserPermissionSet 使用 queryByUser(userId)，开租户模式还合并 test 角色权限。属于固定源码证据，不是已验证的越权运行结论。复用平台角色配置，但 WCP 服务须明确检查当前获准租户、实际成员关系、该租户操作权限和项目授权；不依赖菜单、系统角色或客户端 header 单独判权。
- [application-docker.yml](https://github.com/jeecgboot/JeecgBoot/blob/49c29032e18df784f1a75123d90647bc8f74cedb/jeecg-boot/jeecg-module-system/jeecg-system-start/src/main/resources/application-docker.yml) 提供 ai-chat.enabled、quartz.auto-startup、xxljob.enabled、lowCodeMode 等候选配置；仍须检查启动 bean/任务/外部调用及实际禁用效果。上游 FlywayConfig 捕获迁移异常而继续启动，因此生产迁移需独立强制门禁，不能用服务启动判定迁移成功。

### 实际提交及范围

[实验 commit 44f7b97](https://github.com/ripotala2024/wcp-service/commit/44f7b97cf69377184b8a72ff44d590418453ba8b)，[完整宿主 CI 47192759993](https://github.com/ripotala2024/wcp-service/actions/runs/47192759993)。固定上游源码、JDK21、真实 system-start monolith；试验启用上游编译期租户开关，增加独立合成账号/企业/项目与授权适配器，官方 SQL 导入后使用 MySQL/Redis 临时实例。使用真实 login、CAPTCHA、JWT/Shiro 流程（仅从自有临时 Redis 读取该次测试验证码），不使用真实客户凭据。入口 Nginx 默认拒绝，只放行登录、验证码及特定测试 API；验证代表性未启用模块路径。候选配置关闭 AI 聊天和任务，非必要模块仍在 classpath；未启用 pgvector 服务。后端仅绑定 loopback。没有完整外部网络出口阻断的验证，不能据此宣称所有第三方调用已禁用。该试验为局部适配验证，不代表生产角色管理 UI、原生角色隔离、全量 API 白名单及安全验收。Flyway 在宿主试验中关闭，迁移仍未验。

读取时 host job 144562463900：in_progress/未有结论，Build actual upstream monolith with fixture adapter。

剩余门禁：读取真实宿主构建、启动及 HTTP 日志，验证失败归因后再决定 AD-002；实际角色配置、多租户成员不同角色/权限缓存、总部显式授权、无权接口/任务、批量/导出、依赖与许可证、迁移、独立计算模块、完整真实应用写读仍须覆盖。实验夹具不进入 main 生产代码。
