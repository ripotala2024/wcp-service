# MVP-01 候选宿主（仅开发构建）

从干净检出固定的公开 JEECG 源码，不复制整套上游到 WCP。唯一应用入口仍为上游 JeecgSystemApplication；WCP 自有代码在 backend/host 中。

```sh
git clone https://github.com/jeecgboot/JeecgBoot.git /tmp/wcp-jeecg
git -C /tmp/wcp-jeecg checkout --detach 49c29032e18df784f1a75123d90647bc8f74cedb
bash backend/host/build.sh /tmp/wcp-jeecg
```

使用 JDK21、Maven；精确实际版本由 CI 记录（工具链冻结仍待闭合）。构建脚本要求干净的固定上游检出并只复制 WCP 自有适配源码；每次用新检出，不在源仓库中长期维护 fork。编译当前不含纯内核的宿主接线，不跳过 WCP 独立内核测试；上游单元测试明确跳过。

本次探针适配：内部 /jeecg-boot/health/live 为进程存活，/jeecg-boot/health/ready 在首链迁移和依赖检查未完成前固定拒绝 503，外部无版本前缀映射尚待实现。配置仅为 loopback 隔离开发环境，尚不提供可发布镜像/生产入口。上游仍有公开接口，绝不可直接对外开放。配置不等于禁用验收；不启动真实业务或生产数据，不复制 PoC 夹具账号。

下一增量：在真实 MySQL/Redis 临时环境验证启动和探针，增加模块迁移、真实登录及集中租户/项目权限，接通纯内核并按契约检查 readiness 的依赖恢复。没有完成这些门禁前不得把本宿主视为 READY。
