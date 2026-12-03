---
title: WCP 功能地图
version: "0.3"
status: review-draft
updatedAt: 2026-12-03
discoveryRef: discovery:wcp
prototypeVersion: "wcp-docs@d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc:index.html#53a8ec81f9bb991b05afc16e5863c369a494d6df"
sourceRevision: 80eda0e04a4319106c2c2b8025d0ba3b4699c455
---
# 功能地图（Feature Map）

## 1. 定位与使用方式

本图依据已确认的[产品简报](product-brief.md)、[PRD V1.2](prd.md)、[发现决策 D-001–D-029](discovery-record.md#decisions-and-assumptions)及[原型基线](../../prototypes/wcp/prototype-baseline.json)。固定原型版本如元数据，设计承接 APPROVED，浏览器状态验收 NOT_RUN。领域资料固定于 wcp-docs@d2907c85；方法按 lingmiao-marketplace@bd00c65f 的 dev-blueprint。

本文为 17 个功能能力的关系索引（[PROPOSED] 划分），不等同页面菜单、服务、数据库表、DDD 聚合、Feature Spec 或任务 DAG。PRD 是需求权威；已确认的边界不重开；适用目标按沿海三阶段逐项核定，不承诺未经验证的全覆盖。技术方案须独立论证（D-020）。

## 2. 能力目录与需求映射

| FEAT ID | 能力 | 用户旅程 | 功能需求 | MVP 状态 | 交付/业务前置能力 |
| --- | --- | --- | --- | --- | --- |
| FEAT-01 | 登录与企业数据隔离 | UJ-01、UJ-08 | FR-01 | 核心 | 无单一运行前置 |
| FEAT-02 | 轻量管理员后台与角色授权 | UJ-06、UJ-08 | FR-25、FR-27 | 核心 | FEAT-01 |
| FEAT-03 | 标准数据包与版本查询管理 | UJ-01、UJ-06 | FR-20、FR-27 | 核心 | FEAT-01、FEAT-02 |
| FEAT-04 | 项目与单位工程管理 | UJ-01、UJ-09 | FR-02、FR-03、FR-04、FR-05 | 核心 | FEAT-01、FEAT-03 |
| FEAT-05 | 编辑占用、自动保存与恢复 | UJ-05、UJ-09 | FR-22、FR-26 | 核心 | FEAT-01、FEAT-04 |
| FEAT-06 | 关联单价与费率集合 | UJ-03、UJ-05、UJ-09 | FR-17 | 核心 | FEAT-03、FEAT-04、FEAT-05 |
| FEAT-07 | 定额套用与造价书编制 | UJ-01、UJ-02、UJ-09 | FR-06、FR-07 | 核心 | FEAT-03、FEAT-04、FEAT-05、FEAT-06 |
| FEAT-08 | 子目工料机与补充定额 | UJ-02 | FR-08 | 适用目标 | FEAT-03、FEAT-07 |
| FEAT-09 | 标准换算与专业调整 | UJ-02 | FR-09、FR-10 | 核心（标准换算）；适用目标（扩展调整） | FEAT-03、FEAT-07 |
| FEAT-10 | 工料机价格与预算价 | UJ-02、UJ-03 | FR-11、FR-12 | 核心（价格）；适用目标（预算价及船机） | FEAT-06、FEAT-07 |
| FEAT-11 | 施工取费与费率设置 | UJ-03 | FR-13 | 核心 | FEAT-03、FEAT-06、FEAT-07 |
| FEAT-12 | 权威核价与结果追溯 | UJ-02、UJ-03、UJ-05、UJ-07 | FR-14 | 核心 | FEAT-03、FEAT-05、FEAT-06、FEAT-07、FEAT-09、FEAT-10、FEAT-11 |
| FEAT-13 | 项目汇总与第二、三部分费用 | UJ-04、UJ-09 | FR-15、FR-16 | 核心；专项/设备按适用性 | FEAT-04、FEAT-05、FEAT-12 |
| FEAT-14 | 工程及项目报表与成果输出 | UJ-04、UJ-05、UJ-07 | FR-18、FR-19 | 核心（预览和 Excel）；尽力覆盖（PDF/打印） | FEAT-01、FEAT-03、FEAT-12、FEAT-13 |
| FEAT-15 | 工程数据交换 | UJ-05、UJ-07 | FR-21 | 适用目标；具体交换范围待核 | FEAT-01、FEAT-03、FEAT-04、FEAT-05、FEAT-06、FEAT-07 |
| FEAT-16 | 真实工程对照与回归验证 | UJ-07 | FR-23 | 核心验收；与各功能并行 | 无单一运行前置 |
| FEAT-17 | 原型继承与专业工作台体验 | UJ-01、UJ-02、UJ-03、UJ-04、UJ-05、UJ-06 | FR-24 | 核心横切；与各功能并行 | 无单一运行前置 |

前置表示建议的能力准备关系，不是实现时序或硬技术依赖。FEAT-04/06 初始化需联合完成；FEAT-07/09/10/11 的输入供 FEAT-12，FEAT-12 的结果回显在业务页面，不能据此形成双向模块依赖。FEAT-08 和 FEAT-09 的扩展调整按实际采用能力接入核价，不让非目标专业阻塞沿海首条主链。FEAT-16/17 为贯穿各能力的验证及体验约束，不排到功能完成之后。

## 3. 领域数据归属与业务接口

沿用 PRD §2 词汇（未发现另有项目级 GLOSSARY/CONTEXT 文件）。这里的“归属”表示业务写入责任和事实来源的候选，不规定表、类、服务或存储形态；接口描述业务输入/输出，不规定 API 或传输协议。角色、权限、企业隔离对所有资源生效。

| FEAT ID | 主体 | 领域对象/数据责任 | 接口与上下游边界 |
| --- | --- | --- | --- |
| FEAT-01 | 编制人员、获授权管理员 | 用户身份、企业归属、当前授权上下文（成员/角色定义由 FEAT-02） | 身份凭据及成员授权 → 可访问企业、资源和操作的判定；所有业务访问都受约束 |
| FEAT-02 | 平台/企业获授权管理员 | 企业、成员、角色、操作权限、项目范围、管理记录；模板及归属待核 | 管理员配置 → FEAT-01 权限判定；标准包管理入口联 FEAT-03 |
| FEAT-03 | 数据管理员、编制人员（只读） | 获准数据包、计价依据、定额库、工料机库、地区价格、规则、费率标准、报表适用目录及发布版本；AD-006 组合原则已确认，具体兼容契约待 OQ-17 | 授权数据包 → 校验结果与可用版本；供项目、造价书、核价和报表按版本读取 |
| FEAT-04 | 编制人员 | 项目编制记录、计价阶段、单位工程、工程专业及适用计价环境、工程树和归档/回收状态 | 企业授权 + 可用规则版本 → 项目/工程身份及计价环境；建工程所需价格/费率引用与 FEAT-06 联动初始化 |
| FEAT-05 | 编制人员及并行协作者 | 编辑资格/占用、输入修订和未确认编辑、保存确认、恢复/冲突记录；不拥有业务金额 | 授权编辑 + 基线版本 → 保存确认/拒绝及恢复；共享价格/费率与项目级费用独立冲突保护 |
| FEAT-06 | 编制人员 | 工程关联价格/费率集合、引用关系、采用版本、共享变更历史（“文件”是业务概念） | 工程计价环境 + 标准默认 → 独立或复用的版本引用；变更影响传给 FEAT-10/11/12/13 |
| FEAT-07 | 编制人员 | 造价书树、独立子目实例、来源定额键、工程量/表达式及子目取费类别 | 工程计价环境 + 可用库 + 关联集合 → 编制输入；核价结果由 FEAT-12 提供，不自行定义金额规则 |
| FEAT-08 | 编制人员 | 子目实例的原始/采用资源组成、手工资源修改与补充定额来源 | 标准来源 + 子目实例 → 工程内采用记录；交由 FEAT-09/12 解释及计算，不写公共标准 |
| FEAT-09 | 编制人员、专家（规则咨询） | 规则采用记录、参数、自定义系数、配合比/辅助/含筋量等适用调整及撤销记录 | 规则版本 + 子目/资源基线 + 采用输入 → 可重放调整选择；FEAT-12 负责权威结果 |
| FEAT-10 | 编制人员 | 工程价格采用及局部覆盖、市场价/基价、材料预算价组成和适用船机价格输入；版本引用由 FEAT-06 管理 | 子目资源 + 关联价格集合 + 修改 → 生效价格上下文；变动影响 FEAT-12 |
| FEAT-11 | 编制人员 | 工程取费类别/条件、费率采用、用户计取状态、手工率与系数；共享版本引用由 FEAT-06 管理 | 计价环境 + 费率标准 + 采用设置 → 有效费率输入；展示 FEAT-12 的费用明细 |
| FEAT-12 | 编制人员；计算服务作为系统能力 | 确定的输入与规则/价格/费率版本引用、计算运行、子目/单位工程结果与计算依据、失败诊断 | 有效编制输入 + 获准标准与采用设置 → 可复现的计算结果或明确失败；供各业务视图、汇总和报表消费 |
| FEAT-13 | 编制人员 | 项目汇总采用范围、单位工程有效结果引用、二三部分科目和金额/公式、项目计算结果 | 所选单位工程核价结果 + 项目费用输入 → 明确范围的项目结果；未支持不冒充完整总造价 |
| FEAT-14 | 编制人员及获授权查看/导出人员 | 适用模板及版本引用、报表取数/范围/结果引用、输出快照、生成工件及状态 | 有效单位/项目结果 + 适用模板 + 授权范围 → 在线预览、真实 Excel 单表和批量文件 |
| FEAT-15 | 获授权编制人员 | 中性交换包、导入映射/冲突记录、来源版本标识；不成为业务事实副本 | 获准项目数据 ↔ 中性交换包；导入后按本系统规则重新校验，不读未获准私有格式 |
| FEAT-16 | 研发/测试、一线造价人员、行业专家 | 获准测试夹具、原软件对照值、规范证据、差异与专家裁决、回归结果 | 独立参考基准 + 各业务能力输出 → 可定位差异、放行证据；不以旧软件输出为唯一规范 |
| FEAT-17 | 编制人员、获授权管理员 | 复用的设计令牌、交互约定、页面/状态/事件证据；不拥有业务数据 | 固定原型基线 → 跨能力交互约束及验收证据；不替代 PRD 或计算规则 |

### 核心业务关系

```mermaid
flowchart TD
  Admin["获授权管理员"] --> IAM["FEAT-01/02 身份、企业与授权"]
  Admin --> Standard["FEAT-03 标准数据包及版本"]
  User["造价编制人员"] --> Project["FEAT-04 项目 / 单位工程"]
  IAM -.授权约束.-> Project
  IAM -.授权约束.-> Standard
  Standard --> Project
  Project --> Edit["FEAT-05 编辑占用、保存与恢复"]
  Project --> Shared["FEAT-06 单价与费率引用"]
  Edit --> Book["FEAT-07 造价书"]
  Shared --> Price["FEAT-10/11 价格、费率设置"]
  Standard --> Book
  Book --> Adjust["FEAT-08/09 子目资源、换算调整"]
  Book --> Price
  Book --> Calc["FEAT-12 核价、结果追溯"]
  Adjust --> Calc
  Price --> Calc
  Standard --> Calc
  Calc --> Sum["FEAT-13 项目汇总与二三部分费用"]
  Sum --> Report["FEAT-14 两级报表 / Excel"]
  Calc --> Report
  User -.授权交换.-> Exchange["FEAT-15 工程数据交换"]
  Verify["FEAT-16 对照和回归验证"] -.验收.-> Calc
  Verify -.验收.-> Report
  UX["FEAT-17 原型与工作台体验"] -.交互约束.-> Book
```

箭头表示业务输入与成果依赖，虚线为横切约束或校验。数据源和事实边界：公共标准 ≠ 工程采用输入；单位工程结果 ≠ 项目汇总；用户输入保存 ≠ 计算有效 ≠ 成果生成。共享集合的版本与编辑占用分开，不能用工程独占编辑替代共享数据冲突校验。

## 4. 原型、状态与事件追溯

引用 [prototype-baseline.json](../../prototypes/wcp/prototype-baseline.json) 现有稳定 ID，不发明已批准的新页面/状态。批准仅指固定原型视觉与交互方向，以下映射是静态关系，所有实际事件、状态和响应式验收仍 NOT_RUN。

| FEAT ID | PAGE | STATE | EVENT | 证据缺口/补充界面 |
| --- | --- | --- | --- | --- |
| FEAT-01 | 无已有 ID（见缺口） | 无已有 ID（见缺口） | 无已有 ID（见缺口） | 登录、退出、无权及会话失效界面待设计 |
| FEAT-02 | 无已有 ID（见缺口） | 无已有 ID（见缺口） | 无已有 ID（见缺口） | 新增管理页面；继承现有视觉语言，页面和状态待设计 |
| FEAT-03 | PAGE-basedata | STATE-basedata-populated、STATE-basedata-rejected | EVENT-import-rules | 现有导入为固定拒绝演示；实际上传、校验、启用和失败恢复界面待设计 |
| FEAT-04 | PAGE-projects、PAGE-book | STATE-projects-empty、STATE-projects-populated、STATE-book-empty | EVENT-new-project、EVENT-open-book | 多专业未支持、无权、初始化失败等状态待补 |
| FEAT-05 | PAGE-projects、PAGE-book、PAGE-glj、PAGE-fee、PAGE-part23、PAGE-files | STATE-projects-populated、STATE-book-populated、STATE-book-confirm | EVENT-open-book | 编辑占用/只读、未保存、重连、失败、冲突、过期状态均需补；不要求断网持续编制 |
| FEAT-06 | PAGE-files、PAGE-projects、PAGE-glj、PAGE-fee | STATE-files-populated、STATE-glj-populated、STATE-fee-populated | 无已有 ID（见缺口） | 共享修改影响预览、冲突及历史引用状态待补 |
| FEAT-07 | PAGE-book | STATE-book-empty、STATE-book-populated、STATE-book-confirm | EVENT-adopt-item | 真实搜索、失败、长表性能、键盘和批量编辑待验证 |
| FEAT-08 | PAGE-book | STATE-book-populated、STATE-book-adjust | 无已有 ID（见缺口） | 具体增删换资源、补充定额、错误与恢复事件尚未逐项建模 |
| FEAT-09 | PAGE-book | STATE-book-adjust、STATE-book-populated | EVENT-adjust-item | 各适用条件、非法参数和未支持换算状态待按三阶段核定 |
| FEAT-10 | PAGE-glj、PAGE-book | STATE-glj-populated、STATE-book-adjust | EVENT-change-price | 真实调价、材料预算价、船机台班的适用计算和异常态待核；不新增独立船机入口 |
| FEAT-11 | PAGE-fee | STATE-fee-populated | EVENT-change-rate | 费率缺项、合法零、用户不计、依赖失败及乘系数实测待补 |
| FEAT-12 | PAGE-book、PAGE-glj、PAGE-fee | STATE-book-populated、STATE-book-adjust、STATE-fee-populated | EVENT-adopt-item、EVENT-adjust-item、EVENT-change-price、EVENT-change-rate | 计算中/失败/陈旧、结果来源、权威与预览区别及公式/参数/逐步追踪/来源版本查看 P0，交互待设计（D-029/OQ-15；新增界面未验收） |
| FEAT-13 | PAGE-part23、PAGE-projects、PAGE-project-report | STATE-part23-populated、STATE-project-report-invalid | EVENT-project-fees | 纳入范围、混合专业局部结果、缺失/过期和专项费用状态待核 |
| FEAT-14 | PAGE-section-report、PAGE-project-report | STATE-section-report-preview、STATE-section-report-invalid、STATE-project-report-preview、STATE-project-report-check、STATE-project-report-invalid | EVENT-preview-report、EVENT-report-check | 真实预览/导出进度、生成失败、有效结果快照与下载状态待补；现原型部分仅 toast |
| FEAT-15 | PAGE-projects | STATE-projects-populated、STATE-projects-empty | 无已有 ID（见缺口） | 授权中性格式、导入冲突、异常反馈及导出范围待设计 |
| FEAT-16 | 无已有 ID（见缺口） | 无已有 ID（见缺口） | 无已有 ID（见缺口） | 研发验证能力，老师通过业务页面诊断与反馈；不预设完整专家规则编辑或审核后台，轻量独立公式试算和对比 P1，交互待 OQ-15 |
| FEAT-17 | 原型全部 9 个 PAGE | 原型全部 17 个 STATE | 原型全部 10 个 EVENT | 原型外登录、后台、保存、权限、失败等补充界面未批准；所有浏览器状态/响应式/可访问性验收仍未运行 |

原型支持边界：PC 作为当前编制界面候选优先；mobile-web 仅有响应式设计线索，MVP 范围仍待确认；wechat-mini-program 与 dingtalk-mini-program 本轮原型不评估，不是长期永久排除。既有 overlay catalog（modal、dialog、drawer、popover、toast、confirm、alert、global-error）及原生浏览器弹窗禁用政策以原型基线为准。管理后台/登录及保存冲突等是新增交互面，沿用已批准视觉方向，不自动将原型外页面标记为 APPROVED。目标终端及新增管理界面待 OQ-12/11。

## 5. 建议的结果驱动交付顺序

这是后续架构及 dev-mvp 规划的输入，不是任务、人员、工期承诺。各阶段都应带 FEAT-16/17 的验证；优先形成最小真实纵向链路，不先铺设全量平台。

| 顺序（候选） | 可观察结果 | 功能关联与验收 |
| --- | --- | --- |
| 0 证据与规则准备（贯穿） | 获准沿海规则、样本、阶段适用性矩阵及最小对照用例 | FEAT-03/16；OQ-02/03/04；先核定普通沿海预算用例，补概算、估算样本 |
| 1 首个真实登录写读闭环 | 获授权内部用户建立项目/沿海单位工程、获得正确版本，保存后重开仍可见；授权反例通过 | FEAT-01/02/03/04/05/06 的最小可用切片；首个账户与规则包可由获准初始化方式提供，完整管理员后台仍为 MVP 必需；SM-04/05/08 |
| 2 首个沿海预算计价闭环 | 一条真实普通子目：套用、数量、资源价格、施工取费、保存重算、明确范围汇总及一份真实 Excel | FEAT-07/10/11/12/13/14 的纵向切片；包含最小适用调整验证而非先完成整个换算模块；SM-01/02/03 |
| 3 沿海业务扩展和三阶段验证 | 丰富预算代表用例，补齐概算及估算适用调整/资源/费用/报表差异；分别核价与输出 | FEAT-08/09/10/11/12/13/14；FEAT-03 启用对应数据与版本；不得以预算通过代替其他阶段 |
| 4 试用能力完备及共创 | 轻量管理后台、共享配置、并行编辑、恢复、批准范围内数据交换和真实报表批量输出；客户可独立试算 | 补齐 FEAT-02/03/05/06/14/15 与 FEAT-16/17；各安全/数据/回归门禁；PDF/打印尽力覆盖 |
| 后续 | 沿海问题收敛后，再扩展内河及疏浚 | 公共能力复用，但专业数据、规则及报表单独验收（D-014）；外部运营及完整离线/复杂审批/商业订阅等按产品边界延期 |

说明：以上顺序不意味着在最后阶段才实现权限、保存、管理或错误恢复；应在第一个闭环建最小真实保护，后续逐步补全。交付日期可行性 OQ-05 尚未评估。

## 6. 验收证据索引

以下为未来 dev-verify 的证据要求，不是已通过的测试。具体用例、字段、精度、数据样本数量及放行门槛由 PRD 及 Feature 细化确认。

| FEAT ID | 对应成功指标/拟需证据 |
| --- | --- |
| FEAT-01 | SM-05；登录/退出、跨企业列表/详情/写入/导出反例、越权拒绝；OQ-06 |
| FEAT-02 | SM-05/08；企业及成员管理、角色授权生效、禁止越权授权；OQ-06/11 |
| FEAT-03 | SM-02/05/08；成套校验、失败不改可用版本、越权拒绝、历史工程仍引用原版本；OQ-03/11 |
| FEAT-04 | SM-01/05；项目树、创建和恢复、沿海三阶段、混合项目未支持专业不误算；OQ-03/06 |
| FEAT-05 | SM-04；同工程排他、不同工程并行、断网保留已填、重连版本校验、失败不覆盖；OQ-06/07 |
| FEAT-06 | SM-02/04；共享与独立引用不串改、历史版本保留、并发拒绝、受影响结果待重算；OQ-06/07 |
| FEAT-07 | SM-01/02/06；同定额重复套用独立、层级/数量/零空错、删除与引用、密集编辑；OQ-02/03 |
| FEAT-08 | SM-01/02；增删替换、补充定额、单位及资源身份、标准数据不变；OQ-03 |
| FEAT-09 | SM-01/02；规则改参不叠加、撤销重放、次序/参数、适用性与精度；OQ-02/03/04 |
| FEAT-10 | SM-01/02/04；单项/批量刷价、恢复及作用域、基价市场价独立、专项价格逐项对照；OQ-03 |
| FEAT-11 | SM-01/02；动态维度、合法零/不计/缺失、批量乘系数、基数与费用核验；OQ-02/03/04 |
| FEAT-12 | SM-01/02/04；逐项黄金对照、合法零/缺值、输入修改重算、旧结果不覆盖；P0 页面追踪与对应计算版本一致，已知差异可定位；OQ-02/03/04/15/16 |
| FEAT-13 | SM-01/02/03；只汇总纳入范围、无重复、部分不冒充完整、二三部分费用来源明确；OQ-03/04 |
| FEAT-14 | SM-03；Excel 内容与同一核价结果一致、单表/批量、无效范围不假成功、版式独立验收；OQ-03/07 |
| FEAT-15 | SM-04/05/07；按授权范围交换、冲突不覆盖、历史版本与输入保真；OQ-06/07 |
| FEAT-16 | SM-01/02/07；沿海三阶段分别有批准用例、未解释差异不得放行；OQ-02/03/04 |
| FEAT-17 | SM-06/07；真实浏览器逐状态、操作、键盘/焦点/响应式及高密度编辑核验；OQ-07/08/11 |

跨功能规则 RULE-01–11 继续由 [PRD](prd.md#5-跨功能规则候选契约) 统一维护。对应核心作用域 FEAT-04/06/07/12/13/14，精度与追溯 FEAT-03/08–14/16，授权与冲突 FEAT-01/02/03/05/06/15，体验 FEAT-17。未核定规则及报表不得伪装为正式可用。

## 7. 当前检查与交接

- 本次关系检查：17 个唯一 FEAT ID；27/27 FR、9/9 UJ 全部有映射；原型 PAGE/STATE/EVENT 引用与固定版本 ID 核对无缺失；建议前置边按能力编号无环。仅本次静态引用自检，不是 Harness 官方校验或语义验收。
- 具体功能分组、逻辑数据责任、交付依赖与切片顺序均为本轮建议，尚未做技术模块划分或完整功能覆盖验证。
- 正式蓝图尚缺总体架构及完整 blueprint-set/v1 manifest；Harness 官方校验和原型运行均 NOT_RUN，不宣称 dev-blueprint 完成。
- [未决问题](open-questions.md) 为唯一开放问题清单；OQ-02/03/04 对专业放行仍关键，OQ-05 对交付可行性关键，OQ-06/07/11/12 由架构及后续设计细化。下一步：独立论证总体架构，审批完整蓝图后再进入 dev-mvp。
