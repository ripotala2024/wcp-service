---
discoveryRef: discovery:wcp
title: WCP 产品发现记录
contractVersion: dev-discover/v1
createdAt: 2026-12-03
inputKinds: [natural-language, existing-project, existing-prototype, research]
sourceRefs: [src-01, src-02, src-03, src-04, src-05, src-06, src-07, src-08, src-09, src-10, src-11, src-12, src-13, src-14, src-user, src-method]
sourceCommit: d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc
implementationState: greenfield
knowledgeState: partial
next: [dev-blueprint]
---
# 产品发现记录

## Goal and Problem

[confirmed · src-user] 新建 WCP 绿地项目。客户是行业规范制定者但需要外购造价软件，希望自主拥有软件并以 SaaS 形态服务行业。远期现代化替代传统软件，近期客户共创，2026 年 12 月底上线沿海客户内部试用型 MVP。

## Actors and Context

[confirmed · src-user] 一线旧软件使用者是主要对接和试用对象，使用历史真实工程在新平台试算；不懂的规则向行业专家咨询。客户组织内部试用，远期运营多企业 SaaS。未来使用企业和复核人员是候选次级角色（src-03、src-04），企业内按权限决定项目访问，MVP 采用轻量级可配置 RBAC（D-018）；同项目不同单位工程可并行编制，同一单位工程独占编辑（D-019）。

## Evidence

来源读取日期 2026-12-03。以下固定在 wcp-docs 的 d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc，发布者为仓库资料作者，文件中的日期/版本以原文为准；资料使用范围按客户确认，许可证未独立核验。文档陈述为 observed（已读内容）或 reported（资料作者对实测/结论的报告），未重新执行的试验不能标为已独立验证。

| 来源 | 固定版本文件 | 位置 | 证据与可信边界 |
| --- | --- | --- | --- |
| src-01 | [正式开发基线](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/%E6%B0%B4%E8%BF%90%E5%B7%A5%E7%A8%8B%E9%80%A0%E4%BB%B7-%E5%86%AC%E6%9C%88/01-%E6%AD%A3%E5%BC%8F%E5%BC%80%E5%8F%91%E5%9F%BA%E7%BA%BF/01-%E5%BD%93%E5%89%8D%E6%9C%89%E6%95%88%E8%B5%84%E6%96%99%E7%B4%A2%E5%BC%95.md) | §1–2、§4、§7 | 资料范围、证据等级与旧缺口；不等于产品验收 |
| src-02 | [需求规格说明书](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/%E6%B0%B4%E8%BF%90%E5%B7%A5%E7%A8%8B%E9%80%A0%E4%BB%B7-%E5%86%AC%E6%9C%88/01-%E6%AD%A3%E5%BC%8F%E5%BC%80%E5%8F%91%E5%9F%BA%E7%BA%BF/02-%E6%AD%A3%E5%BC%8F%E5%BC%80%E5%8F%91%E6%96%87%E4%BB%B6/01-%E9%9C%80%E6%B1%82%E8%A7%84%E6%A0%BC%E8%AF%B4%E6%98%8E%E4%B9%A6.md) | §1.3 | 首期三专业三阶段的历史需求 |
| src-03 | [首版核心功能、硬性要求与技术栈](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/%E9%80%A0%E4%BB%B7%E9%A1%B9%E7%9B%AE%E6%8A%80%E6%9C%AF%E6%9E%B6%E6%9E%84%E8%AE%BE%E8%AE%A1%E6%96%87%E6%A1%A3/00-%E9%A6%96%E7%89%88%E6%A0%B8%E5%BF%83%E5%8A%9F%E8%83%BD%E3%80%81%E7%A1%AC%E6%80%A7%E8%A6%81%E6%B1%82%E4%B8%8E%E6%8A%80%E6%9C%AF%E6%A0%88.md) | §1–4 | 历史实施建议、验收门禁；不是本项目已采纳技术栈 |
| src-04 | [产品与业务说明](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/%E6%B0%B4%E8%BF%90%E5%B7%A5%E7%A8%8B%E9%80%A0%E4%BB%B7-%E5%86%AC%E6%9C%88/outputs/%E6%B0%B4%E8%BF%90%E9%80%A0%E4%BB%B7%E6%A0%B8%E7%AE%97%E7%B3%BB%E7%BB%9F%E4%BA%A7%E5%93%81%E4%B8%8E%E4%B8%9A%E5%8A%A1%E8%AF%B4%E6%98%8E.md) | §1–5、§12–14 | 造价编制旅程、独立编制记录与用户场景 |
| src-05 | [计价类型与工程模块适用规则矩阵](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/%E6%B0%B4%E8%BF%90%E5%B7%A5%E7%A8%8B%E9%80%A0%E4%BB%B7-%E5%86%AC%E6%9C%88/outputs/%E7%B3%BB%E7%BB%9F%E9%87%8D%E5%BB%BA%E6%96%B9%E6%A1%88/10-%E8%AE%A1%E4%BB%B7%E7%B1%BB%E5%9E%8B%E4%B8%8E%E5%B7%A5%E7%A8%8B%E6%A8%A1%E5%9D%97%E9%80%82%E7%94%A8%E8%A7%84%E5%88%99%E7%9F%A9%E9%98%B5.md) | §3–8 | 沿海三阶段共享候选定额、项目表及费率；运行差异未全验 |
| src-06 | [报表组成、阶段适用与功能设计](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/%E6%B0%B4%E8%BF%90%E5%B7%A5%E7%A8%8B%E9%80%A0%E4%BB%B7-%E5%86%AC%E6%9C%88/01-%E4%B8%89%E4%B8%93%E4%B8%9A%E4%B8%89%E8%AE%A1%E4%BB%B7%E9%98%B6%E6%AE%B5%E6%8A%A5%E8%A1%A8%E7%BB%84%E6%88%90%E4%B8%8E%E5%8A%9F%E8%83%BD%E8%AE%BE%E8%AE%A1.md) | §2–6 | 阶段报表差异；估算正式样式待核 |
| src-07 | [标准规则发布包 v0](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/%E5%8F%91%E5%B8%83%E6%95%B0%E6%8D%AE/%E6%A0%87%E5%87%86%E8%A7%84%E5%88%99-v0/%E5%8F%91%E5%B8%83%E8%AF%B4%E6%98%8E.md) | §1–5 | 2026-11-18 数据包校验、待核条目，不等于正式出具 |
| src-08 | [真实工程解析说明](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/%E9%80%86%E5%90%91%E6%95%B0%E6%8D%AE/%E6%95%B0%E6%8D%AE%E8%A7%A3%E6%9E%90/projects/README.md) | 内容、边界 | 已有真实工程数据及保存值；项目汇总字段可能未重算 |
| src-09 | [南山深水码头单位工程样本](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/%E9%80%86%E5%90%91%E6%95%B0%E6%8D%AE/%E6%95%B0%E6%8D%AE%E8%A7%A3%E6%9E%90/projects/samples/%E5%8D%97%E5%B1%B1%E6%B7%B1%E6%B0%B4%E7%A0%81%E5%A4%B4/PJ_ProjectSection.tsv) | CostType、PriceRule、ProjectModel | 估算项目包含沿海与疏浚；只读抽样字段已核对 |
| src-10 | [计算验收样例与黄金数据目录](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/%E4%B8%9A%E5%8A%A1%E4%B8%8E%E8%A1%A8%E5%85%B3%E7%B3%BB%E6%A2%B3%E7%90%86/19-%E8%AE%A1%E7%AE%97%E9%AA%8C%E6%94%B6%E6%A0%B7%E4%BE%8B%E4%B8%8E%E9%BB%84%E9%87%91%E6%95%B0%E6%8D%AE%E7%9B%AE%E5%BD%95.md) | §2、§8、§11 | 真实保存样例不等于端到端黄金样例，沿海预算和概算待建 |
| src-11 | [项目原有约束](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/%E6%B0%B4%E8%BF%90%E5%B7%A5%E7%A8%8B%E9%80%A0%E4%BB%B7-%E5%86%AC%E6%9C%88/CLAUDE.md) | P-1–P-5、对账精度及授权边界 | 计算正确性原则；历史授权阻塞由本轮客户确认更新，外部分发不自动获准 |
| src-12 | [历史报价范围](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/%E6%B0%B4%E8%BF%90%E5%B7%A5%E7%A8%8B%E9%80%A0%E4%BB%B7-%E5%86%AC%E6%9C%88/outputs/%E5%B7%A5%E4%BD%9C%E9%87%8F%E8%AF%84%E4%BC%B0/05-%E6%B0%B4%E8%BF%90%E9%80%A0%E4%BB%B7Web%E7%B3%BB%E7%BB%9F%E6%8A%A5%E4%BB%B7%E5%8D%95-44%E4%B8%87%E5%85%83%E4%BC%98%E6%83%A0%E7%89%88.md) | §三.2 | 三专业三阶段按依据适用范围启用；不是12月底MVP承诺 |
| src-13 | [2026-11-18 技术架构设计](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/水运工程造价-冬月/01-正式开发基线/02-正式开发文件/02-技术架构设计.md#L35-L46) | 文档转述用户确认：首期不做离线、自动保存、断网不丢已填数据；[§5.3](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/水运工程造价-冬月/01-正式开发基线/02-正式开发文件/02-技术架构设计.md#L385-L398) 给出一种实现建议 |
| src-14 | [2026-11-27 技术架构选型](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/造价项目技术架构设计文档/技术架构选型.md#L134-L138) | 后续文档称弱网续编与局部预览为硬需求；其所引原始产品需求及阻塞项确认单未找到，扩展范围尚未独立核实 |
| src-user | 本轮用户逐项确认（对话，2026-12-03） | 商业目标、SaaS、试用、范围、数据授权 | 用户确认；不等同独立法律审查或实际验收 |
| src-method | [dev-discover](https://github.com/ripotala2024/lingmiao-marketplace/blob/bd00c65fb1502378430804a895d3fe15a4a74034/plugins/lingmiao-ai-bridge/skills/dev-discover/SKILL.md)、[dev-blueprint](https://github.com/ripotala2024/lingmiao-marketplace/blob/bd00c65fb1502378430804a895d3fe15a4a74034/plugins/lingmiao-ai-bridge/skills/dev-blueprint/SKILL.md) | 发现与产品简报方法论 | 固定 commit，实际阅读 |

## Current State

[observed · src-01, src-07, src-08] wcp-docs 已有领域知识、逆向数据、规则包、HTML 原型和技术设计资料；仓库目录完成盘点，未逐一读取所有文件或完整运行原型。新应用按用户要求作为 Greenfield；历史设计不是采纳的实现决策。wcp-service 为新建私有仓库，初始化前为空。

[observed · src-05, src-06] 沿海三阶段共用候选规则数据配置，但计算差异、扩大系数、报表须单独验收。
[observed · src-09] 南山深水码头抽样数据含沿海和疏浚单位工程，CostType=3（估算）；无已执行全量复算证据。
[reported · src-07, src-10, src-11] 外键通过不能证明金额正确；部分规则与报表数据待核，库内保存字段可能只保留显示精度。
[unknown] 当前应用构建、测试、部署、原型交互验收：NOT_RUN。

## Candidate Directions

- [confirmed · src-user] 选定：以沿海客户共创为首个业务切片，覆盖三阶段，积累经验后逐步扩展。
- [inferred · src-02, src-03, src-05] 内部先验证预算主链，再补概算估算差异，有利于复用公共能力；不等于只有预算进入 MVP。
- 继续采购桌面软件：业务成熟，但不能解决自主软件与行业 SaaS 目标。
- 三专业同时铺开或首版直接正式生产替代：不符合当前已确认的内部试用目标和单专业策略。

## Constraints and Non-goals

[confirmed · src-user] 2026 年 12 月底内部试用，沿海尽可能完整，不是技术 Demo 或正式生产替代；内河、疏浚计价后置。跨专业项目结构保留。数据使用授权已由用户确认覆盖研发验证和内部试用。

[inferred · src-01, src-03, src-11] 保留 P-1 至 P-5 的可信计价约束作为评审稿原则；未核定规则不静默出错，项目汇总明确范围。完整清单、非目标专业、复杂审批和商业化运营不作为当前建设范围；详细边界在 PRD 明确。

## Decisions and Assumptions

以下保留此前累计决策编号；确认来源均为 src-user（用户明确表达或对提议明确认可），不将其他建议升级为批准。

| ID | 状态 | 决策 |
| --- | --- | --- |
| D-001 | confirmed | 全新 Greenfield 项目 |
| D-002 | confirmed | 远期现代化替代传统造价软件 |
| D-003 | confirmed | 近期真实客户交付驱动 |
| D-004 | confirmed | 行业规范制定者拥有自主软件，减少外购依赖 |
| D-005 | confirmed | 行业多企业 SaaS，远期由客户运营 |
| D-006 | confirmed | 2026 年 12 月底上线 MVP 目标 |
| D-007 | confirmed | 首个专业沿海 |
| D-008 | confirmed | 沿海覆盖预算、概算、估算三个阶段；先预算再验证其他阶段的建议得到认可 |
| D-009 | confirmed | 客户内部真实业务试用，非正式生产替代 |
| D-010 | confirmed | 核心用户为一线造价编制人员、旧软件使用者 |
| D-011 | confirmed | 疑难规则咨询行业专家 |
| D-012 | confirmed | 已有真实工程与保存结果，研发前即具备对比素材；客户试用时重新编制试算 |
| D-013 | confirmed | 客户共创、反馈优化 |
| D-014 | confirmed | 沿海尽可能覆盖适用功能；沿海完成后扩展其他专业，复用经验 |
| D-015 | confirmed | 项目允许多专业单位工程，按工程确定适用专业和计价规则；MVP 仅沿海计价及相应范围汇总 |
| D-016 | confirmed | 客户已确认现有数据的研发验证及内部试用授权，未来正式运营数据由客户确认和提供；实际权属凭证与外部发布范围未独立核验 |
| D-017 | confirmed | 以 wcp-docs 根目录固定版本 index.html（blob 53a8ec81f9bb991b05afc16e5863c369a494d6df）作为产品设计基线；继承信息架构、页面布局和核心交互，用户明确认可且说明已长期打磨。详见 [原型基线](../../prototypes/wcp/prototype-baseline.json)。设计承接批准不等于运行验收 |
| D-018 | confirmed | 用户明确表示企业内按权限决定项目访问，并认可 MVP 方案 B：轻量级可配置 RBAC（默认角色模板、自定义角色、成员/角色分配、功能操作权限和项目访问范围），企业隔离为基础；不引入复杂组织层级、部门/用户组、字段级权限及多级审批。具体角色模板、授权默认值、组合策略、认证及多人编辑方式待细化 |
| D-019 | confirmed | 用户认可单位工程级协作方案 B：同一项目不同单位工程可以由获授权人员并行编制；同一单位工程同一时间仅一人编辑，其他有权限人员可查看；共享单价、费率及项目级费用需要独立的冲突保护。不做同一单位工程实时多人共同编辑。历史参考 src-03/H2 §8.3；编辑占用释放与异常恢复方式、技术机制待细化 |
| D-020 | confirmed | 用户要求批判性使用历史资料：部分技术方案由同事与 AI 讨论形成，可能缺乏充分的项目或技术理解。不得将其直接当作本项目已定架构；必须区分业务目标、原始证据、转述的确认与技术候选，独立评估技术取舍，关键主张经证据或验证支撑后再采用。此决策不代表批准任何具体技术栈或离线范围 |
| D-021 | confirmed | 用户认可轻量网络边界：在线优先、编制自动保存、断网不丢已填写输入、恢复联网后继续工作；暂不要求断网持续编制、离线计算及完整离线作业，待真实试用证明需求后再评估。历史 src-13 为支持证据，src-14 扩大范围未采纳为硬要求。任何计算引擎、缓存、同步技术方案及保存频率均未选定 |
| D-022 | confirmed | 用户认可 MVP 报表优先级：工程及项目级报表、在线预览、真实 Excel 单表和批量输出为硬性能力；PDF 尽可能实现，打印及复杂分页按实际试用需求推进，PDF/打印不作为内部试用硬性上线门槛；不以原厂模板完全兼容为硬性技术要求。数据准确性与版式分开验收，沿海三阶段适用模板与取数仍须核定。历史 src-06、src-12（报价单第 25 项）仅参考总体交付范围，不自动转成 MVP 承诺 |
| D-023 | confirmed | 用户明确选择方案 B：当前及长期均需基本管理能力，MVP 建设轻量管理员后台；支持获授权管理员在线导入标准数据包、成套校验、版本管理和启用，保留历史版本和既有工程引用，公共标准对编制人员只读；不建设完整逐条数据维护及复杂审核发布后台。承接已确认 RBAC 与基础成员管理（D-018）。企业管理、用户管理、标准数据管理、关键操作记录是建议的首期管理功能骨架，具体页面、字段、权限及运营功能待细化；不预定独立应用或服务。历史报价单第 21 项不新增维护发布后台仅为历史范围，不覆盖本轮批准 |
| D-024 | confirmed | 用户在提出整体确认产品简报及 PRD 并进入 Feature Map 后回复「好的，请继续」。据此确认产品级需求基线，保留具体规则、覆盖矩阵、详细交互、成功指标阈值、架构及交付可行性待核，不视为完整蓝图或功能逐项验收通过 |
| D-025 | confirmed | 用户确认技术选型采用 A：开放、客观中立。团队有前端与后端人员，后端主要 Java，曾采用 JEECG（Spring Boot + MyBatis-Plus），不排斥 Python、Go、Rust、Node.js 等。团队经验计入研发/维护成本，但不成为技术硬约束。未批准具体语言、框架、数据库及版本；客户部署和运维限制仍待核实 |
| D-026 | confirmed | 用户补充 WCP 的 B 端集团交付设想并认可集团级专属部署、集团内企业多租户和 MySQL 首选方向（AD-003/004）。统一产品代码及版本体系，优先独立环境/数据库，企业间隔离、集团总部跨企业访问须明确授权。不预设跨集团 PaaS 或每集团独立分叉；JEECG 为优先验证候选，具体版本、实际客户部署及容量均未验证 |
| D-027 | confirmed | 用户明确：普通造价使用者仅采用公共行业标准，特殊价格通过已有自定义单价入口处理，不直接改标准价格/定额。2019 行业标准预计短期稳定（用户业务判断，非外部核验）。试用专家主要识别逆向数据或计算逻辑缺漏并反馈功能建议；地方城市可有独立价格规则，要求定额/价格等可组合；沿海、内河尽量复用机制，疏浚差异以专业策略扩展。未确认具体地区包、规则优先级、技术结构及首期新增覆盖范围 |
| D-028 | confirmed | 用户强调计算过程逐步追踪、公式显示与页面定位问题的价值，帮助老师及其他获授权人员减少研发介入；若表达式编辑/显示/追踪可原生复用或简单开发则优先考虑。未批准任意修改已发布标准、完整专家编辑平台或具体 MVP 交互及工期；AD-005 相关候选实现待评审 |
| D-029 | confirmed | 用户认可 QLExpress 4 + 可组合计价数据包 + 专业计算策略 + 可解释计算追踪，确认 AD-005/006 方向。P0：查看公式、采用参数、逐步计算过程、数据来源及规则版本；P1：隔离的独立公式编辑/试算和结果对比，按交付资源安排；完整可视化规则编辑平台暂缓。QLExpress 4 首选，EvalEx 备选，仍须通过全量规则、精度、安全、对拍及实际 UI 验收门禁；不冻结生产版本、不修改公共标准、不承诺所有地方数据包首期覆盖 |
| D-030 | confirmed | 用户明确团队前端 React、Vue 都可以，近期更偏爱 React。作为开放选型的团队成本/偏好证据（D-025），不等同已批准 React 具体框架组合、表格库、商业授权或版本。AD-007 候选待评审 |
| D-031 | confirmed | 用户认可 React + TypeScript + Vite 作为独立造价业务前端方向；同意使用相同场景验证 VTable 与 AG Grid，优先考虑能满足需求的开源方案。AD-007 框架方向确认，表格及辅助组件、版本、商业采购、管理后台复用方式仍待选择；非生产运行验收 |
| D-032 | confirmed | 用户同意优先满足需求的开源方案，暂定 VisActor VTable 为专业造价书表格首选，AG Grid Enterprise 作为备选；不冻结正式版本，不视为实际业务/视觉/性能验收通过，不默认采购商业许可证。AD-007/OQ-18；核心交互未满足时按实测证据复评 |
| D-033 | confirmed | 用户认可 AD-008：WCP 自主领域数据模型 + 旧数据来源映射 + 五域逻辑责任分离，不复制旧物理表或 PG DDL。引用不可变标准与必要工程采用信息、输入/运行/结果/成果边界为总体方向。未冻结物理 ER/DDL、实际表数、ID、精度、价格优先级、费用物理布局、历史保留及地区包覆盖；AD-009 具体版本与组合细化仍待确认 |
| D-034 | confirmed | 用户认可 AD-009：标准组件独立完整逻辑版本；计价配置固定相容组合；地区市场价独立经工程价格方案采用；已发布内容不可原位修改；工程明确采用版本，不自动追随最新版；首期不引入复杂逐行差分。行业标准版次与 WCP 修订分开。未冻结实际地区数据来源、覆盖优先级、授权、物理模型及历史保留；AD-010 工程实例与方案共享细化待确认 |
| D-035 | confirmed | 用户认可 AD-010：每次套额创建独立工程实例，树组织与计价对象分离，原始采用及调整输入和结果分离；价格/费率独立版本、默认独立、同项目兼容工程显式共享或复制。跨项目优先授权复制，不在 MVP 建设跨项目自动联动；共享新版经授权确认、局部覆盖和历史版本不被静默改写，独立冲突保护。具体匹配、编辑冲突、批量事务、历史保留与物理设计待核；AD-011 结果生命周期与保留细化待评审 |
| D-036 | confirmed | 用户认可 AD-011：当前输入自动保存，权威计算结果持久化，重要历史成果冻结，详细追踪按需生成；保存与计算独立，准确冻结可复现输入/依赖、保护已引用成果，旧/失败运行不覆盖当前。未冻结历史保留数量、期限、清理政策、物理布局、全量 trace 或完整事件溯源；AD-012 核心逻辑关系、身份、约束及索引候选待评审 |
| D-037 | confirmed | 用户认可 AD-012：WCP 业务内部优先 BIGINT 自增代理主键、API ID 字符串，业务键与来源身份独立；类型化关系模型、关键同租户/同工程复合归属约束与应用授权、真实访问路径驱动索引。进入实际 MySQL 验证；不冻结全部物理表、DECIMAL 精度、索引、结果布局或留存策略，不等于验收通过 |

[assumption] 公共能力划分、外部企业试点作为过渡、具体成功指标、最低必要 SaaS 能力是建议；详见 [产品简报](product-brief.md) 与 [未决问题](open-questions.md)。未经批准不视为正式范围。

## Handoff

- 产品方向的关键讨论已收敛；产品简报与 PRD V1.0 产品级基线已确认（D-024），OQ-01 已解决；各具体未决项保留。
- 已静态复核现有原型并获得设计基线承接批准（D-017）；已形成 PRD 基线及功能地图候选（docs/product/wcp/feature-map.md）；下一步总体架构独立论证，补完整 manifest。运行验收与完整蓝图批准仍待完成，再进入 dev-mvp。
- 未运行 Harness 本地研究运行器、原型验收及蓝图校验器；当前仅完成对话式方法应用与正式目录的文档初始化，不宣称完整 dev-discover/blueprint-set 机械 PASS。
- 仅引用原资料固定版本，不复制原始数据库、真实工程、定额包或对话全文到此仓库。
