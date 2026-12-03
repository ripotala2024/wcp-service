# WCP 水运工程造价 SaaS 系统

面向水运工程造价行业的全新（Greenfield）Web SaaS 产品。由行业规范制定者的实际需求驱动，以客户内部试用与共创为起点，逐步替代传统桌面造价软件。

## 当前里程碑

2026 年 12 月底：沿海专业 MVP，覆盖预算、概算、估算三个计价阶段，尽可能覆盖适用业务功能，面向客户内部真实工程试算。尚非正式生产替代。

## 产品文档

- [产品简报（V1.0 产品级基线）](docs/product/wcp/product-brief.md)
- [产品发现记录](docs/product/wcp/discovery-record.md)
- [未决问题](docs/product/wcp/open-questions.md)
- [原型基线（设计承接已批准）](docs/prototypes/wcp/prototype-baseline.json) · [视觉交互契约](docs/prototypes/wcp/visual-contract.md)
- [产品需求文档（PRD V1.2 产品级基线）](docs/product/wcp/prd.md)
- [功能地图（V0.3 评审稿）](docs/product/wcp/feature-map.md)
- [总体架构（V0.20 讨论稿）](docs/architecture/wcp/architecture.md)
- [数据架构与领域逻辑模型（V0.5 讨论稿）](docs/architecture/wcp/data-model.md)
- [核心逻辑关系模型与约束（V0.3 讨论稿）](docs/architecture/wcp/logical-schema.md)

产品方向及已确认决策以产品发现记录和获批的产品简报为准。根目录 index.html 已获用户批准为产品设计基线；实际浏览器及机械验收仍未运行。产品简报、PRD 产品级基线已确认；功能地图候选已形成，总体架构开始讨论，AD-001 模块化单体、AD-003 集团专属部署/内部多租户与 AD-004 MySQL 首选已确认；JEECG 后端优先验证（AD-002 候选；[局部 PoC](docs/architecture/wcp/evidence/jeecg-backend-poc.md) 官方 SQL 与核心拦截器局部复测已通过，D-039 确认裁剪使用及非必要能力禁用；完整宿主 CI 已触发，结果及禁用/授权门禁见报告）；[表达式组件 PoC](docs/architecture/wcp/evidence/expression-engine-poc.md) 两条线路实际通过；复评优先 QLExpress 4，结合可解释追踪与组合式计价配置（AD-005/006 方向已确认），精度、安全与交互门禁待验证，React + TypeScript + Vite 已确认（AD-007），专业表格暂定 VTable，[基础浏览器 PoC](docs/architecture/wcp/evidence/professional-grid-poc.md) 双方 16/16，完整交互待验收；自主领域数据模型、来源映射及五域边界已确认（AD-008），组件版本与兼容组合 AD-009 已确认；工程实例与共享方案 AD-010 已确认，计算结果与历史保留 AD-011 已确认，核心逻辑关系与完整性约束 AD-012 方向已确认，[MySQL 基础约束及费用存储对比 PoC](docs/architecture/wcp/evidence/mysql-data-model-poc.md) 已通过；AD-013 混合费用布局优先已确认，完整业务、应用隔离与生产布局待验；具体版本、完整蓝图验收及 MVP 实施规划尚未完成。

## 来源与方法

- 领域资料：[wcp-docs@d2907c85](https://github.com/ripotala2024/wcp-docs/tree/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc)
- 灵妙 Harness：[lingmiao-marketplace@bd00c65f](https://github.com/ripotala2024/lingmiao-marketplace/tree/bd00c65fb1502378430804a895d3fe15a4a74034)
- 方法：dev-discover / dev-prototype / dev-blueprint。正式文档按 Harness 目录约定存放；研究运行器、蓝图完整性校验和宿主验收尚未执行。

本仓库仅初始化产品文档，不复制原软件、逆向数据库、真实工程原始数据或定额包，技术决策与验证状态以总体架构为准。正式使用和分发数据须遵守客户确认的授权范围。
