# WCP 水运工程造价 SaaS 系统

面向水运工程造价行业的全新（Greenfield）Web SaaS 产品。由行业规范制定者的实际需求驱动，以客户内部试用与共创为起点，逐步替代传统桌面造价软件。

## 当前里程碑

2026 年 12 月底：沿海专业 MVP，覆盖预算、概算、估算三个计价阶段，尽可能覆盖适用业务功能，面向客户内部真实工程试算。尚非正式生产替代。

## 当前工作入口：功能优先（2026-12-04）

用户已明确 MVP 首要目标是把造价功能做出来，并认可调整推进顺序。当前有效的优先级见[产品简报 V1.1 §4.1](docs/product/wcp/product-brief.md)，具体首条业务链见[功能地图 V0.6 §5](docs/product/wcp/feature-map.md#5-功能优先的结果驱动交付顺序)。这项明确的次序调整覆盖早期交接中“下一步继续权限专项”的安排；既有 D-001—D-039 的产品和架构方向保留，不重新选型。

首先打通一个沿海预算单位工程：建立工程 → 采用固定标准版本 → 查定额并套用 → 输入工程量、采用价格及费率 → 计算子目和单位工程金额 → 保存重开 → 查看对应公式、参数、过程及来源。随后接标准换算、项目汇总、二三部分费用、在线预览和真实 Excel 输出，再补齐概算、估算的适用差异。先预算是开发顺序，不缩减沿海三阶段目标。

权限先满足内部试用的基本登录、数据归属和集中授权边界；同账号跨租户差异角色、撤权缓存等专项及完整权限管理体验后置，不再作为业务功能开发的串行前置。不因此关闭 OQ-06/14，也不将未运行检查改成通过。完整标准包管理后台不阻塞首条链，开发可先采用获准初始化的固定版本数据；在线导入和管理需求保留。

计算对照、持久化及 P0 过程追踪随功能一起实现。受控算术夹具可用于机制验证，但不冒充真实沿海工程或行业标准；缺失/待核规则不静默补零，保存成功与计算有效分开，历史结果不冒充当前结果。

本轮已更新产品简报、功能地图和此入口，尚未实现造价业务代码或完成真实工程闭环。下一有效工作是从既有固定来源选定首条沿海预算数据链，明确输入、独立期望及待核项，收敛必要接口和蓝图交接，并在对应 Harness 阶段形成页面—保存—计算—追踪的可运行切片，不继续扩展权限测试主线。

## 准备收尾补充（2026-12-04）

已形成[蓝图清单草稿](docs/product/wcp/blueprint-set.json)与[首条沿海预算业务链实施契约](docs/architecture/wcp/mvp-base.md)。契约含输入、接口、保存与计算状态、追踪和候选验收；配套合成算术例子只验证机制，不是行业费率或真实工程金标。

清单与实施契约的早期校验及来源见[准备收尾记录](docs/architecture/wcp/evidence/preparation-closeout-20261204.md)。该记录为 12 月 4 日历史状态；当前整套蓝图机械校验已通过，开发基线获批，详见下文 D-041。业务代码和真实数据库闭环仍未实现。

## 蓝图校验收尾（2026-12-05）

[本轮审计记录](docs/architecture/wcp/evidence/blueprint-audit-20261205.md)：[Harness PR #86](https://github.com/ripotala2024/lingmiao-marketplace/pull/86) 已合入主干，蓝图及 MVP 机械门禁固定使用 `lingmiao-marketplace@b7b1f6fb743d6cfbe3339b5046d402001e2c9663`。已执行 [CI 47465592934](https://github.com/ripotala2024/wcp-service/actions/runs/47465592934)，原生 blueprint-contract、blueprint-set（含原型）、architecture-mechanics（13 项决策）、mvp-contract 及历史四文档稳定 ID 校验全部 PASS，原生架构测试 4/4 PASS。旧固定版本失败保留为历史证据。Harness 全量 CI 仍受既有 uniqueItems 规则问题阻塞，不宣称全量工具链通过。

蓝图机械门禁已闭合；D-041 已明确批准开发基线，清单 READY，正式进入 dev-mvp。独立冷评审因执行渠道不支持仍 NOT_RUN，不能以语义自查代替。当前无 WCP 业务实现、真实数据库闭环或客户试算验收。D-040 的功能优先与复杂权限专项后置不变。

## 首链语义收敛（2026-12-05）

在不改变 D-040、已有 FR/FEAT/AD 决策的前提下完成本轮语义自查，详见[蓝图审计记录 §6](docs/architecture/wcp/evidence/blueprint-audit-20261205.md#6-语义自查与首链实施准备2026-12-05)。[MVP 实施契约 V0.2](docs/architecture/wcp/mvp-base.md) 明确首链部分覆盖与后续完整需求、补充列表/配置/定额详情读取入口及幂等、历史状态、权限负例。已在固定标准规则 v0 中定位沿海普通子目 10248（75kW 推土机场地平整）及两类普通资源，进行基价静态算术核对；仍非真实工程黄金样例，费率/市场价和适用规则需核定。本轮为自查而非独立评审；独立评审及运行验证未执行。D-041 已批准现有开发基线，蓝图 READY，进入 dev-mvp；不再扩展总体架构讨论。

## 当前正式工作入口：dev-mvp（D-041）

2026-12-05 用户在明确询问是否批准现有蓝图为 WCP 开发基线后回复「批准」。批准对象为 PR #1 的 `6cc98f61878edd36e04a6ce1b74483935273616f`，见[决策记录 D-041](docs/product/wcp/discovery-record.md)及[审计记录 §7](docs/architecture/wcp/evidence/blueprint-audit-20261205.md)。[蓝图清单](docs/product/wcp/blueprint-set.json) 已置 READY，仅表示开发准入。

按 [MVP 实施契约 V0.2](docs/architecture/wcp/mvp-base.md) 先收敛候选开发底座的实际依赖与可重复构建版本、建立最小可运行工程，再贯通沿海预算单位工程真实保存、计算及追踪；先以合成夹具和固定标准参考 10248 验证机制，不把未核定费率、市场价及真实规则输出当作已验收业务成果。JEECG 仍是候选开发底座（AD-002 PROPOSED），基本企业和项目隔离不可后置。独立冷评审 NOT_RUN、实际运行及业务验收 NOT_RUN，Harness 全量 CI 的既有 uniqueItems 问题保留，不构成已批准的全量工具链通过。

## 产品文档

- [产品简报（V1.1 产品级基线及功能优先次序）](docs/product/wcp/product-brief.md)
- [产品发现记录](docs/product/wcp/discovery-record.md)
- [未决问题](docs/product/wcp/open-questions.md)
- [原型基线（设计承接已批准）](docs/prototypes/wcp/prototype-baseline.json) · [视觉交互契约](docs/prototypes/wcp/visual-contract.md)
- [产品需求文档（PRD V1.4 产品级基线（追溯整理））](docs/product/wcp/prd.md)
- [功能地图（V0.6；首条沿海预算业务链）](docs/product/wcp/feature-map.md)
- [总体架构（V0.22 讨论稿）](docs/architecture/wcp/architecture.md)
- [数据架构与领域逻辑模型（V0.5 讨论稿）](docs/architecture/wcp/data-model.md)
- [核心逻辑关系模型与约束（V0.3 讨论稿）](docs/architecture/wcp/logical-schema.md)

产品方向及已确认决策以产品发现记录和获批的产品简报为准。wcp-docs 根目录 index.html 已获用户批准为产品设计基线；实际浏览器及机械验收仍未运行。产品简报、PRD 产品级基线已确认；功能地图候选已形成，总体架构已有讨论稿，AD-001 模块化单体、AD-003 集团专属部署/内部多租户与 AD-004 MySQL 首选已确认；JEECG 后端优先验证（AD-002 候选；[PoC 报告](docs/architecture/wcp/evidence/jeecg-backend-poc.md) 官方 SQL 与核心拦截器局部复测已通过，D-039 确认裁剪使用及非必要能力禁用；完整宿主修正及历史验证结果见下）；[表达式组件 PoC](docs/architecture/wcp/evidence/expression-engine-poc.md) 两条线路实际通过；复评优先 QLExpress 4，结合可解释追踪与组合式计价配置（AD-005/006 方向已确认），精度、安全与交互门禁待验证，React + TypeScript + Vite 已确认（AD-007），专业表格暂定 VTable，[基础浏览器 PoC](docs/architecture/wcp/evidence/professional-grid-poc.md) 双方 16/16，完整交互待验收；自主领域数据模型、来源映射及五域边界已确认（AD-008），组件版本与兼容组合 AD-009 已确认；工程实例与共享方案 AD-010 已确认，计算结果与历史保留 AD-011 已确认，核心逻辑关系与完整性约束 AD-012 方向已确认，[MySQL 基础约束及费用存储对比 PoC](docs/architecture/wcp/evidence/mysql-data-model-poc.md) 已通过；AD-013 混合费用布局优先已确认，完整业务、应用隔离与生产布局待验；具体版本、完整蓝图验收及 MVP 实施规划尚未完成。

### 2026-12-04 宿主验证历史（保留证据，不再作为工作队列）

已恢复主分支文档与实验分支状态。JEECG 原宿主试验 47192759993 已结束为 FAIL；后续诊断修正租户请求头契约与拒绝异常的 HTTP 映射，两次变更仅在 `poc/jeecg-backend`：`22d4da6`、`e4f7000`。最终宿主 CI 47206944146 已 completed/success，真实构建、启动及限定范围的 31 项 HTTP 断言全部通过；[原始失败、中间失败与成功回放摘录](docs/architecture/wcp/evidence/jeecg-host-replay-20261204.md) 已保留。

这只验证合成夹具的认证、WCP 显式授权适配、金额写读与八个入口禁用路径，不证明原生角色全量租户隔离、权限缓存/撤权、生产数据、迁移、依赖许可或完整安全。AD-002 仍为 PROPOSED，OQ-14 保持 open，详细执行证据及剩余范围以 [PoC 报告 §6—7](docs/architecture/wcp/evidence/jeecg-backend-poc.md) 为准；其中旧的“下一有效动作”按本文顶部的用户新确认次序调整。旧文档中的“宿主 CI 已触发”是历史观察，不是当前运行中状态。实验夹具未合并进 main。

当前按 D-041 结束开发蓝图收敛，进入 dev-mvp。清单 READY，原生机械校验通过；独立评审及 dev-debug/v2 完整机械回执仍未完成，不宣称所有评审或运行门禁 PASS。保留这些准确状态，但区分蓝图交接完整性、业务开发前提和生产验收：不要求先穷尽所有权限及平台专项，才推进首条业务链。

## 来源与方法

- 领域资料：[wcp-docs@d2907c85](https://github.com/ripotala2024/wcp-docs/tree/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc)
- 灵妙 Harness：文档原始形成与历史实验依据 [bd00c65f](https://github.com/ripotala2024/lingmiao-marketplace/tree/bd00c65fb1502378430804a895d3fe15a4a74034)；当前蓝图及 MVP 原生校验固定为 [b7b1f6fb](https://github.com/ripotala2024/lingmiao-marketplace/tree/b7b1f6fb743d6cfbe3339b5046d402001e2c9663)（仅采纳已合入的架构编号兼容修复；不表示全部运行规则工具可用）。
- 方法：dev-discover / dev-prototype / dev-blueprint；试验失败按 dev-debug 诊断与回放。正式文档按 Harness 目录约定存放；研究运行器及生产宿主验收尚未执行；蓝图校验的实际状态见 2026-12-05 审计记录。限定范围的实验宿主 CI 结果单独记录，不与这些门禁混同。

main 当前承载产品、架构文档及脱敏验证证据，不复制原软件、逆向数据库、真实工程原始数据或定额包，技术决策与验证状态以总体架构及对应证据报告为准。正式使用和分发数据须遵守客户确认的授权范围。
