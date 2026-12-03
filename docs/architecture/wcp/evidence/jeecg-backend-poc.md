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

首次 core job 已完成，结论 failure；Maven 到达 testCompile 后，新增 WcpTenantProbeTest.java 的第 56、58 行 assertEquals(int, 泛型返回值) 出现重载歧义及泛型推断错误。由日志确认是试验断言编译缺陷，拦截器测试未实际执行；不据此判定 JEECG 不兼容，也不宣称运行通过。已修正为显式 intValue()（[实验 commit 84e5057](https://github.com/ripotala2024/wcp-service/commit/84e5057753eca4078aa8fc249e6f8d3afb6b5b13)），[复测 CI 47135806771](https://github.com/ripotala2024/wcp-service/actions/runs/47135806771) 已触发，当前读取为 in_progress，尚无复测结论。完整宿主启动及 HTTP 登录/授权仍未运行。

## 3. 剩余放行门禁

AD-002/OQ-14 尚未通过：完整 system-start + Redis + MySQL 真实启动与升级、浏览器/独立 React 或 HTTP 登录、两企业成员/多角色及总部显式授权、伪造/缺失租户、跨租户读写/复制/导出、项目范围、事务与任务隔离、第三方依赖许可和可裁剪性、实际应用写读、独立计算内核适配。核心拦截器结果按实际日志核对，不视为完成生产选择。若框架改造及版本升级成本高于通用能力复用收益，对照原生 Spring Boot + MyBatis-Plus + 明确鉴权及轻量后台；不改变已确认数据、计算、前端方向。
