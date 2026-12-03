---
title: WCP 总体架构
version: "0.1"
status: review-draft
updatedAt: 2026-12-03
sourceRevision: 34399a340cb40c786745f879d9434b94cf562eb5
discoveryRef: discovery:wcp
---
# WCP 总体架构（Architecture）

> 本文件是渐进式架构讨论的当前记录，仅 AD-001 已获用户认可。不是完整已批准蓝图；技术栈、模块、数据库、部署及验收尚待论证。

## 1. 架构输入与决策权威

- [产品简报 V1.0](../../product/wcp/product-brief.md)、[PRD V1.0](../../product/wcp/prd.md)、[功能地图 V0.1](../../product/wcp/feature-map.md)。
- [原型基线](../../prototypes/wcp/prototype-baseline.json)：设计承接已批准，实际浏览器状态和视觉验收 NOT_RUN。
- [发现决策](../../product/wcp/discovery-record.md) D-001–D-024；特别是 D-020 要求批判性审查历史技术方案。历史架构中的技术栈、双引擎、离线实现及旧 DDL 不是本项目的已采纳约束。
- 灵妙 Harness：固定于 lingmiao-marketplace@bd00c65f，[ADR-0006 §五](https://github.com/ripotala2024/lingmiao-marketplace/blob/bd00c65fb1502378430804a895d3fe15a4a74034/docs/decisions/0006-aib-native-prototype-driven-workflow.md#L133-L160)、[dev-blueprint 架构契约](https://github.com/ripotala2024/lingmiao-marketplace/blob/bd00c65fb1502378430804a895d3fe15a4a74034/plugins/lingmiao-ai-bridge/skills/dev-blueprint/references/artifact-composition.md)、[dev-mvp](https://github.com/ripotala2024/lingmiao-marketplace/blob/bd00c65fb1502378430804a895d3fe15a4a74034/plugins/lingmiao-ai-bridge/skills/dev-mvp/SKILL.md)。

绿地项目，以客户内部沿海三阶段试用为近期交付目标，长期面向行业多企业 SaaS。优先降低业务计算错误与数据一致性风险，而非假定大规模分布式负载。目标日期不等于已证明交付可行性。

## 2. 已确认的架构决策

### AD-001 — 模块化单体、清晰领域边界与独立计算内核

- Status: [ADOPTED]
- Binds: FEAT-01–17 的总体运行形态、模块依赖、业务数据责任及计算边界。
- Prevents: 普通大单体中任意跨模块修改、金额逻辑多处实现，以及缺乏实际规模证据时过早引入分布式事务、消息系统及多套部署。
- Rule: 前后端分离；MVP 后端采用模块化单体，统一运行与部署，按业务责任划分内部边界。模块通过明确接口协作，不直接修改其他模块拥有的数据。权威计算内核独立于 HTTP、UI、ORM、数据库访问和应用框架，由应用组织完整版本化输入并处理结果。以架构检查和领域回归测试保障边界。计算/报表高消耗操作须控制并发及影响；是否独立进程或服务由实测负载决定。
- Trade-off: 普通单体启动更快但易积累耦合；微服务允许独立部署和扩容但显著增加跨服务一致性、故障与运维成本。当前主要风险是复杂规则、精度、跨业务依赖和短期交付，模块化单体更适合。接受首期部署单元共享资源，需实际验证性能与资源隔离。
- Approval: 2026-12-03，用户对上述架构范式明确表示认可。仅批准范式及原则，不扩大为具体框架、编程语言、数据库、模块数量、物理部署拓扑或性能目标。

## 3. 候选逻辑结构

```mermaid
flowchart TD
  Workbench["造价业务端"] --> Access["统一 API 接入与授权"]
  Admin["轻量管理后台"] --> Access
  subgraph Application["模块化单体"]
    Access --> Business["业务能力模块（边界待细化）"]
    Business --> Core["独立领域计算内核"]
    Business --> Persistence["模块自有持久化适配"]
  end
  Persistence --> Data["关系数据存储（待选型）"]
  Persistence --> Files["文件存储（待选型）"]
```

逻辑示意仅表达已采纳范式，具体模块划分和接口方向仍待详细论证。管理后台与业务端不因此强制使用两个独立应用。计算内核不得自行读取可变的当前数据库状态作为计算依据；输入和结果边界、具体持久化及任务机制待后续确认。

## 4. 后续决策顺序（尚未选型）

| 主题 | 核心讨论 | 状态 |
| --- | --- | --- |
| 后端与计算引擎 | 团队约束、运行时、应用框架、数值精度、规则执行、测试与计算内核复用 | [UNKNOWN] |
| 前端 | 框架、TypeScript、造价书密集表格、交互性能、状态和保存恢复 | [UNKNOWN] |
| 数据架构 | 关系数据库、ORM/SQL、领域模型、模块数据所有权、版本与迁移 | [UNKNOWN] |
| 接口与模块 | 业务模块、依赖方向、API 契约、计算与保存一致性 | [UNKNOWN] |
| SaaS 基础设施 | 认证、可配置 RBAC、企业隔离、单位工程编辑占用及共享数据并发 | [UNKNOWN] |
| 报表及文件 | Excel 优先、模板与快照、导入包和成果存储、PDF 扩展 | [UNKNOWN] |
| 工程与部署 | 构建、测试、运行环境、可观测、备份恢复、CI/CD | [UNKNOWN] |

Harness 对绿地项目默认建议单进程模块化单体、六边形边界、模块数据所有权、PostgreSQL、tenant-scoped auth、/api/v1 REST、稳定健康及错误契约，作为下一轮设计依据。除 AD-001 已明确的原则外，未将这些具体技术选项标为已采纳；若需要偏离方法论默认值，应说明原因及兼容的验收方式。

在正式选型前核对团队、既有可复用基础设施、客户部署和运维约束（OQ-13）。待确定技术时查证官方版本、支持周期、许可及兼容性；不预填未经核实的版本号。计算、数据及前端密集编辑采用真实样本或代表性用例验证。

## 5. 当前暂缓及复审条件

以下为 AD-001 配套建议，不宣称独立产品决策已经批准。按证据再引入微服务、独立 API Gateway、消息中间件、分布式事务、Kubernetes、外置缓存等，复审触发条件为明确独立扩容、可靠跨服务协作、隔离、运维或性能瓶颈。无证据时不建设分布式基础设施。仍需对高成本计算、批量报表和导入任务的资源约束进行实测。

在线优先及自动保存、断网保护输入（D-021），不以完整离线作业或双计算引擎为 MVP 约束；报表按 D-022 的优先级，管理按 D-018/023 的边界。未决事项统一见[open-questions.md](../../product/wcp/open-questions.md)。

## 6. 当前状态及交接

总体架构尚在讨论中。功能地图分组为候选，具体模块及技术栈仍需评审。未生成完整 blueprint-set/v1 manifest；Harness 官方机械校验、独立冷评审、真实运行及宿主验证尚未执行。下一步：确认技术选型的既有约束，论证后端技术及计算内核，随后逐步补全本文件；完整蓝图批准后再进入 dev-mvp。
