---
title: WCP 核心逻辑关系模型与约束
version: "0.3"
status: review-draft
updatedAt: 2026-12-03
sourceRevision: d683e32dd834572a883e483fc7a465e52589c394
---
# WCP 核心逻辑关系模型与约束（讨论稿）

[总体架构 AD-012](architecture.md) 的论证附件；继承 [数据架构](data-model.md) AD-008–011、AD-003/004/005/006、PRD V1.2、D-016/019/021/027–029/033–037。目标是以沿海三阶段所需的纵向闭环为优先，能扩展内河和疏浚而不复制产品；不是已批准的完整 ERD、生产 DDL、迁移脚本或完整字段清单。D-037 已认可代理主键、核心关系型模型、数据库关键复合归属约束及按访问路径建索引；下文名称和实体拆分为逻辑候选，不表示每个对象必须独占一张表。源资料固定 wcp-docs@d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc。

## 1. 原始数据键的实际检查

本轮完整解析 5 份标准规则 v0 CSV（支持引号、双引号转义、引号内换行；去表头 BOM，按源文本精确分组，校验列数），每份列数异常记录均为 0。以下为源数据静态检验，不是所有版本、MySQL collation、生产发布或业务验收。

| 源文件 | 记录数 | 裸编号/代号重复组数 | 候选复合源键 | 重复组数 |
| --- | ---: | ---: | --- | ---: |
| [定额目录](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/发布数据/标准规则-v0/定额目录.csv) | 8091 | 322 | 库标识+定额编号 | 0 |
| [工料机](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/发布数据/标准规则-v0/工料机.csv) | 9202 | 2569 | 工料机库标识+工料机编号 | 0 |
| [定额章节](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/发布数据/标准规则-v0/定额章节.csv) | 1085 | 243 | 库标识+章节编号 | 0 |
| [费用项](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/发布数据/标准规则-v0/费用项.csv) | 79 | 26（费用代号） | 依据标识+费用标识 | 0 |
| [费率单元](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/发布数据/标准规则-v0/费率单元.csv) | 2942 | 不适用 | 费率标准标识+费率项目标识+费用代号+工程类别+工程等级或距离+所在地+其他条件 | 697（1394 行） |
| 同一费率单元 | 2942 | 不适用 | 上述复合字段+费率名称 | 0 |

费率重复示例来自疏浚 Aqsg，工程类别 01：不计=0，计=2.3，后一记录默认。这两个选项都应保留，不能按条件去重或取最大费率。沿海 [费率条件组](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/发布数据/标准规则-v0/费率条件组.csv) 存 FeeRateName（默认条件/计、不计）及 Gcszd（工程所在区域），进一步支持选项与条件的区别。源费率值的百分数转换仍须按已核规则做一次；不由此推断每项费率的取值优先级或合法零处理。费率名称是源选项线索，并非最终稳定 ID；将其映射为经核验的选项身份及类型化条件。原始源键唯一并不证明语义匹配唯一、版本间身份等价或规格未来无冲突。

另读取定额库、标准消耗、换算条件/动作、辅助定额、工料机精度、混凝土配合比、船机台班组成等文件表头及示例；没有完整复核这些文件的每一行或全量标准消耗引用。历史 schema 及关系注册表问题见 [data-model §1](data-model.md)。未修改原库。

## 2. 身份、租户和约束的通用契约（方向已确认）

### 2.1 主键与业务键

- WCP 业务领域内部主键优先使用 MySQL InnoDB BIGINT（有符号）数据库生成的代理 ID；不使用旧 ID、定额编号、行号或名称充当全局主键。集团独立部署，无跨数据库全局 ID 硬要求，不为未来微服务默认引入 Snowflake/UUID 作为所有高频明细主键。JEECG 平台身份仍由所选底座决定，经适配映射，不改造底座主键以强制统一；确有跨部署交换的文件采用包内引用键和导入映射，跨部署不依赖相同内部 ID。
- API 对大整数 ID 使用字符串；精确十进制也按明确契约传递，避免 JS Number 舍入。业务唯一键限定所属库、版本、必要变体/作用域；源代码保留前导零、大小写和原始文本，明确标准化策略而非任意 lower/trim。
- 标准数据的行身份属于确切组件版本；跨版本同码是否同一资源/定额需显式业务映射验证，不按同码自动替换。资源变体键须有确定来源；本批库+编号无重复并不排除将来新增规格。源标识和行 ID 保存在来源映射，不与新内部 ID 混同。
- 业务表按模块所有权命名 snake_case；只为稳定、可证明的关系建立数据库约束。不可变事实的引用 RESTRICT/NO ACTION 或等效约束，历史保留/授权与生命周期设计先于删除策略。禁止对已冻结成果盲目级联删除。

### 2.2 物理租户与目录授权

- 每个集团独立部署，部署内企业业务数据非空 tenant_id；项目、单位工程、节点、实例、方案、运行、报表、幂等请求均带实际归属。服务器从认证/授权上下文取 tenant_id，不能信任客户端自报 tenant；总部授权不取消租户归属校验。
- 对存在租户内父子关系的表，使用包含 tenant_id 的复合引用和被引用唯一键，例如 section 的 (tenant_id, id)、term 的 (tenant_id, section_id, id)；子节点的父引用还需要 section 一致。仅用单列 id 外键不能阻止误关联另一个租户。仅对实际被引用的组合建立索引，避免每张大明细表机械添加所有候选索引；被引用的复合列需要真实 UNIQUE 约束。防环、角色/项目权限、软删除与发布状态不能单靠 FK。
- 公共/企业私有标准资产使用独立目录作用域 catalog_scope（暂定逻辑对象），显式 scope_kind、owner_tenant_id（公共无所属企业、企业私有必须有归属）与使用授权；不把 tenant_id=0/NULL 的特殊过滤行为散布到业务表。公共目录也须按获准范围访问，能引用不等于能导出或改写。技术依赖闭包与授权同时校验，不能从共享工料机依赖推导额外分发许可。目录状态、授权及兼容性由受控服务核定；标准 FK 仅证明身份存在，不证明使用获准。
- 采用真实 MySQL 8.4/InnoDB 与目标 JEECG 版本验证复合外键、唯一约束、事务、应用租户过滤及手写 SQL/批处理/任务/导出反例，不能用 PostgreSQL RLS、全局过滤器或前端过滤替代。

## 3. 逻辑实体关系

```mermaid
erDiagram
  CATALOG_SCOPE ||--o{ DATA_COMPONENT : owns
  DATA_COMPONENT ||--o{ COMPONENT_VERSION : versions
  COMPONENT_VERSION ||--o{ COMPONENT_DEPENDENCY : depends
  PRICING_PROFILE ||--o{ PROFILE_VERSION : versions
  PROFILE_VERSION ||--o{ PROFILE_COMPONENT_REF : selects
  COMPONENT_VERSION ||--o{ PROFILE_COMPONENT_REF : pins
  COMPONENT_VERSION ||--o{ QUOTA_ITEM : owns
  COMPONENT_VERSION ||--o{ RESOURCE_ITEM : owns
  QUOTA_ITEM ||--o{ QUOTA_CONSUMPTION : contains
  RESOURCE_ITEM ||--o{ QUOTA_CONSUMPTION : references
  TENANT ||--o{ PROJECT : owns
  PROJECT ||--o{ SECTION : contains
  PROFILE_VERSION ||--o{ SECTION : adopts
  SECTION ||--o{ BOOK_NODE : contains
  BOOK_NODE ||--o| TERM_INSTANCE : prices
  QUOTA_ITEM o|--o{ TERM_INSTANCE : source
  TERM_INSTANCE ||--o{ RESOURCE_INSTANCE : contains
  TERM_INSTANCE ||--o{ ADJUSTMENT_SELECTION : adopts
  PRICE_PLAN ||--o{ PRICE_PLAN_VERSION : versions
  RATE_PLAN ||--o{ RATE_PLAN_VERSION : versions
  PRICE_PLAN_VERSION ||--o{ SECTION : adopted
  RATE_PLAN_VERSION ||--o{ SECTION : adopted
  SECTION ||--o{ INPUT_SNAPSHOT : freezes
  INPUT_SNAPSHOT ||--o{ CALC_RUN : executes
  CALC_RUN ||--o{ TERM_RESULT : produces
  TERM_RESULT ||--o{ FEE_RESULT : explains
  CALC_RUN ||--o{ RESOURCE_RESULT : produces
  PROJECT ||--o{ PROJECT_CALC_RUN : calculates
  PROJECT_CALC_RUN ||--o{ PROJECT_RUN_MEMBER : includes
  CALC_RUN ||--o{ PROJECT_RUN_MEMBER : pins
  PROJECT_CALC_RUN o|--o{ REPORT_SNAPSHOT : output
  CALC_RUN o|--o{ REPORT_SNAPSHOT : output
```

图仅显示主链；report_snapshot 的工程/项目批次二选一，不能同时或都缺。项目汇总/项目科目与工程目录树独立，历史引用通过冻结数据身份，不以当前已删除节点作为历史唯一来源。标准版本在图中简化为统一版本头；实际定额、资源、费用等各使用正确类型及依赖版本。

## 4. 按业务模块的逻辑对象、键及主要约束

符号：PK=内部 ID 主键；UQ=候选唯一性；FK=稳定对象引用（是否物理实施按生命周期与真实 MySQL 验证）。租户对象的相关 UQ/FK 加 tenant_id；section 内关系加 section_id 以保证同工程。源业务键由导入验证匹配到内部 ID。对象并非冻结表数量。

### 4.1 来源、标准发布及计价配置

| 逻辑对象 | 核心字段/关系 | 关键约束 |
| --- | --- | --- |
| catalog_scope / catalog_grant | scope_kind, owner_tenant_id；允许使用的主体、组件及范围 | 所属与许可一致；不可从技术依赖自动扩权 |
| source_document / import_batch / source_mapping | 来源版次/指纹、批次状态、原表/记录 ID、字段/规则映射版本、隔离原因、目标对象身份 | 同一来源版本和原记录可重复识别；原始证据与目标对象映射可多对多，不将原 ID 当新 PK |
| data_component | scope_id, component_kind, component_code | UQ(scope, kind, code) |
| component_version | component_id, revision_code, source_edition, content_hash, publication_state, 适用范围 | UQ(component_id, revision_code)；同版本同指纹幂等、不同指纹拒绝；发布内容不可变 |
| component_dependency | from_version_id, to_version_id, dependency_role | 角色限定的准确依赖；必要依赖完整、类型兼容、禁止无效环 |
| pricing_profile / profile_version | 稳定依据身份、profile_revision、专业/阶段、策略标识及范围 | 配置发布后不可变；阶段/地区适用性明示 |
| profile_component_ref | profile_version_id, component_version_id, role, 顺序/适用条件 | 固定依赖闭包、允许多个定额库角色；不假定同角色必唯一；不得重复或冲突 |
| release_manifest / release_component_ref | 获准发布包、组件版本集合、来源、校验和验收证据 | 成套验证与启用事务；失败不破坏现有可用版本 |

标准目录与发布的关系不等于全部组件都可计算；规则 v0 仍有未参与计算及待核项。标准组件和计算策略是确定版本引用，不使用 latest。

### 4.2 定额、工料机及专业规则

| 逻辑对象 | 核心字段/关系 | 关键约束 |
| --- | --- | --- |
| quota_library_version（定额组件版本的类型化信息） | version_id, library_code, category, professional；默认资源库依赖 | PK/FK version_id；主/参考/补充区分，不复制独立资源库 |
| quota_chapter | library_version_id, chapter_code, parent_id, sort_key, name | UQ(library_version_id, chapter_code)；父章节同版本，无环 |
| quota_item | library_version_id, chapter_id, item_code, unit_raw, unit_base/quantity_mode, display/source 字段 | UQ(library_version_id, item_code)（本包支持；变体待核）；章节同库版本；数量口径未核定不能默认 |
| resource_library_version / resource_item | version_id, resource_code, variant_key, unit, resource_type, specification, standard_base_price 等 | UQ(resource_library_version_id, resource_code, 已核定变体键)；源值原样，空值与零区分 |
| quota_consumption | quota_item_id, resource_item_id, line_identity, quantity, loss/mix 参数, row_kind | 独立 PK；UQ(子目,稳定消耗行身份)；允许经核定重复资源行；精确依赖匹配；普通/基价汇总/计量/百分比区别 |
| resource_precision_rule / calculation_precision_rule | component_version_id、匹配范围、业务计算点、舍入位数/方式、显示位数 | 不用显示位数反推计算；匹配冲突、缺项和默认需核定 |
| adjustment_rule / adjustment_scope / adjustment_parameter / adjustment_action | 规则版本、类型、条件、作用域、参数及有序动作（含作用目标类型和表达式） | 条件/动作来源身份；作用域及目标必须可解析；规则/资源/操作符白名单；分段/区间与专业后处理独立核定 |
| auxiliary_quota_rule / auxiliary_segment | 主/辅助定额及版本、参数、边界、取整、互斥组与分段顺序 | 目标存在且相容，依赖环与重放顺序检查 |
| material_mix / mix_component | 主资源、适用定额库/条件、组成资源与用量 | 资源引用、单位及组成依赖校验；不将配合比等同辅助定额 |
| machine_composition / machine_composition_part | 船机资源、组成类别/费用或消耗量、价格及适用规则引用 | 费用、消耗及价格角色明确；不重复计入已含的费用；专业特例后续细化 |
| fee_definition / fee_dependency | 规则版本、费用标识、父项、费用代号、表达式、基数类型、执行顺序、变量角色及依赖边 | UQ(rule_version_id, fee_definition_key)；费用代号作用域明确，不以代号代替定义 ID；依赖拓扑、基数/费率/金额区别 |
| rate_standard_version / rate_item | 费率标准版本、项目标识/父项、关联费用定义、取费类别及累加方式 | UQ(rate_version_id, rate_item_key)；费用定义版本匹配 |
| rate_option / rate_condition / rate_cell | 费率项目、稳定选项身份（计/不计等）、适用类别/维度/区间、来源数值/单位、默认/排序 | 候选匹配维度须包括真实选项，不以姓名/默认首项确定；唯一性与适用范围重叠分开验证，选项状态、合法零、不计、缺失均明确 |
| project_item_template / report_template | 组件版本、层级/项目科目、适用专业/阶段、数据集/字段/模板文件版本 | 模板数据集取值需独立验证，不按旧字段名任意匹配 |

其中定额编号及工料机编号可以是字母数字字符串，不能转整数；用户自定义资源与标准资源来源独立，优先同样的领域资源身份/角色契约而非改公共标准。非完整列字典：工程类别、配合比、船机/税费、含筋量、自定义系数、疏浚特殊换算、项目二三部分费用及全部报表取数均需后续字段映射与规则核定。

### 4.3 工程当前业务输入

| 逻辑对象 | 核心字段/关系 | 关键约束 |
| --- | --- | --- |
| project | tenant_id, name, stage, revision, status | 租户归属；项目名称不唯一；当前项目输入修订 |
| section | tenant_id, project_id, profile_version_id, professional, stage, input_revision, 状态及有效工程条件 | 复合 FK 到同企业项目；专业/阶段/配置一致；同工程独占编辑 |
| section_adoption | section_id, price_plan_version_id, rate_plan_version_id, 适用依赖及采用 revision | 明确采用版本，符合企业及配置许可；工程价率各自版本 |
| book_node | section_id, parent_id, node_kind, sort_key, display_code, title | 同工程父引用、无环；排序非身份，显示编号不当 PK |
| term_instance | section_id, book_node_id, source_quota_item_id 或自定义来源, quantity_expression, input_quantity, unit, cost_category, 采用基线 | UQ(tenant, section, book_node_id) 对需独立实例的节点；标准套用来源明确；重复套用新 ID，不以同号合并 |
| resource_instance | section_id, term_instance_id, source_resource_id 或自定义来源, source_consumption_id, original_quantity/base_price/单位必要采用信息 | 独立 ID；可重复资源/替换/新增；引用适用版本，不以源资源编号唯一 |
| adjustment_selection / adjustment_input | term_instance_id, rule_version/action reference, selected parameters, sequence, enabled, 来源与操作标识 | 按真实业务顺序可重放，取消后不把上次有效消耗当原输入；标准/手工/专业输入区分 |
| manual_resource_input / price_override | resource_instance_id 或确切作用对象, 原始手填表达式/值, scope, source, effective flag | 局部覆盖显式状态；不以值是否等于默认判定；目标与权限一致；实际执行顺序按已核规则 |
| project_cost_node / project_cost_input / project_selection | 项目科目树、二三部分费用类型/公式或手工金额、采用单位工程及范围 | 与工程造价书树分开；项目费用独立修订；未选择、不适用、未支持或缺失不能当零；来源唯一 |

### 4.4 价率独立方案

| 逻辑对象 | 核心字段/关系 | 关键约束 |
| --- | --- | --- |
| price_plan / rate_plan | tenant_id, project scope/可授权复制来源, stable ID, revision, status | 两类方案独立；MVP 默认独立，同项目显式共享，跨项目授权复制；并发修订独立 |
| price_plan_version / rate_plan_version | plan_id, revision, source_versions, compatibility, frozen state | 已采用逻辑版本不可变；工作草稿可增量更新，采用/权威计算冻结准确内容，不要求每个按键全量复制 |
| price_entry | plan_version_id, resource identity, unit/spec/tax basis, adopted price, source, choice/coverage | 精确业务匹配和来源；价格基价与市场价不同，缺价不静默兜底 |
| material_price_input / machine_price_input | 价格组成、货源、运杂、损耗、费率、组成资源引用与适用类型 | 输入与计算产生的价格分离；直接采用价与组成价按适用规则选择 |
| rate_selection | plan_version_id, rate_item_id, option_id, cost_category, 条件、采用值/手工输入、计取状态及来源 | 按费率定义、选项和适用维度确定；不以 fee_code 一键覆盖所有；比例规范化一次 |

### 4.5 权威计算、追踪及报表

| 逻辑对象 | 核心字段/关系 | 关键约束 |
| --- | --- | --- |
| input_snapshot | tenant_id, section_id, input_revision, canonical_hash, 冻结的可还原输入/依赖版本 | 不可变；仅存 hash 不足；保留所有必要输入与版本 |
| calc_run | tenant_id, section_id, snapshot_id, engine_version, generation/token, status, timestamps, error | 独立运行状态；失败可记录；成功发布前检查实际依赖/修订及运行身份 |
| section_current_result | section_id, selected_run_id, applicable_revision, result_state | 同租户同工程成功运行；事务内条件切换；陈旧结果明确标识 |
| term_result / resource_result | run_id, snapshot 内实例身份, input/effective value, amount, precision/role/状态 | UQ 依据已确认结果粒度（运行+实例+结果角色）；历史读取不依赖可变工程行仍存在 |
| fee_result | run_id, snapshot 内计价节点, fee_definition_id, value_role, base/rate/amount/状态 | 不用费用代号作为唯一全局键；定义版本与批次一致，明确每个金额事实来源 |
| calculation_diagnostic | run_id, 对象/步骤引用、来源与规则、舍入点及关键参数、错误码 | P0 必要依据持久化；按需详细 trace，不永久保存每次 AST |
| project_calc_run / project_run_member | 项目输入冻结、项目费用结果；纳入单位工程的 exact run_id | 同租户、同项目、确切范围；不混当前工程缓存与旧结果 |
| report_snapshot / report_artifact | 工程或项目运行、冻结统计范围/模板/参数/数据集、对象存储键、文件指纹及状态 | 工程/项目批次二选一；成果及依赖不可改写；预览与导出同一数据集 |
| edit_lease / command_receipt | 租户工程或共享对象、编辑资格 fencing token、期望 revision、幂等 request_id/hash | 同工程独占编辑；同请求同内容仅生效一次，冲突拒绝；失效租约不得写入 |

必要成果的留存和过期临时运行清理承接 AD-011；当前查询投影可以从权威结果构建，但不得有独立金额事实写入口。历史结果需锚定冻结实例身份，不能因当前删除或移位导致 FK 悬挂或级联清除；可采用冻结明细/快照锚点的 FK，物理方案待测试。

## 5. 候选索引：从实际查询链反推

以下是查询模式及索引顺序的初稿，不是 DDL 或索引全清单。具体列类型、选择性、复合 FK 索引复用、分页/排序与执行计划需实测，避免每列单独建索引。

| 查询或校验 | 索引方向 |
| --- | --- |
| 租户内项目/工程列表 | project(tenant_id, status, updated_at, id)；section(tenant_id, project_id, id) |
| 打开工程造价书、父子节点排序 | book_node(tenant_id, section_id, parent_id, sort_key, id) |
| 定额库版本内按编号查找 | quota_item(library_version_id, item_code) 唯一；章节筛选另按实际查询 |
| 套额取消耗及资源 | quota_consumption(quota_item_id, line_identity)；按引用的 resource ID/PK 关联 |
| 子目明细和调整重放 | resource_instance(tenant_id, section_id, term_instance_id)；adjustment_selection(tenant_id, term_instance_id, sequence, id) |
| 共享价率实际采用者 | section_adoption(tenant_id, price_plan_version_id, section_id)；同理 rate_plan_version_id |
| 价格/费率精确匹配 | 价格方案版本+资源身份/规范化规格条件；费率版本+项目/选项/类别及必要维度，区间/冲突按规则校验 |
| 当前/历史工程批次 | calc_run(tenant_id, section_id, input_revision, id)；当前指针同工程唯一；结果(tenant_id, run_id, instance_identity[,role]) |
| 专业费用逐项对账/报表 | fee_result(tenant_id, run_id, node_identity, fee_definition_id[,role])；费用维度反向查询索引按实测添加 |
| 项目汇总与成果引用 | project_run_member(tenant_id, project_run_id, section_id)；反向 run 引用按保留/清理查询核定 |
| 保存幂等、并发 | command_receipt(tenant_id, request_id 或相应作用域) 唯一；lease(tenant_id, section_id) 唯一；CAS 当前 revision |

字符串业务键以实际最大长度、字符集、排序规则和来源语义确定。费率区间匹配不能仅依赖 UNIQUE 字符串拼接；MySQL nullable 唯一语义需特别验证，规范化的“无该维度”键不得与缺数据混淆。源 CSV 唯一性检验是精确文本，不替代数据库大小写/排序规则和空值测试。按量程、比例和舍入要求选 DECIMAL，而不是统一最大精度；数值域/单位/取位/异常由黄金用例决定。尚未冻结 DECIMAL(p,s)、ID、索引长度或具体约束 SQL。[MySQL PoC](evidence/mysql-data-model-poc.md) 已验证部分复合 FK、业务键和精度反例，费用布局为独立实验。

## 6. 首轮纵切映射与验收

| 来源链 | 目标及转换重点 |
| --- | --- |
| 计价依据、依据关联、定额库/工料机库 CSV | component_version / profile_version / profile_component_ref；准确版本依赖、阶段枚举、角色/授权；首期启用不等于三阶段可出具 |
| 定额章节、定额目录、工料机、标准消耗 CSV | chapter/item/resource/consumption；复合源键→新 ID；单位数量模式、基价汇总/计量等角色，重复与缺项隔离 |
| 换算条件/作用域/动作/分段、辅助定额 CSV | 类型化条件/参数/动作/目标/分段；原顺序和来源保留，不机械把动作编码当实际资源 |
| 工料机精度/计算精度、混凝土配合比、船机台班组成 CSV | 类型化精度及组成；公式舍入点、资源组成角色与价格语义待证据核定 |
| 费用项、费率项目/单元/条件组 CSV | 费用定义/变量角色、费率项/选项/条件/单元；禁止去重抹掉计/不计 |
| 旧 PJ_Project/PJ_ProjectSection/PJ_TermRationFee/PJ_GLJFee | 项目/单位工程/造价书节点/定额和资源实例；旧树与实际工程分离；原始/人工/生效数值不混写 |
| 旧价格/费率文件、采用与调整记录 | 价率方案、局部覆盖、调整输入与来源；区分操作记录与派生结果，勿重复叠加 |
| 旧专业动态费用表、工程项目缓存及报表 | 迁移证据与回归参考，辨明重复行及层级；新权威计算结果来自核定输入，不将旧缓存直接升级为新结果 |

最先验证一个实际已核定的沿海普通子目（预算优先）；不得使用内河 1025 冒充沿海 golden。以标准导入→两次套用→独立工程输入→明确价格/率→计算→追踪→项目汇总→报表形成闭环。优先生成完整来源字段映射表，标识证据等级、缺失/不适用/未验证/不导入等状态；未核专业规则不以猜测默认补全。

MySQL PoC 计划：复合租户和工程外键拒绝错误归属、库版本和复合业务键、孤立引用/重复导入/回滚、同源子目重复套用、费率选项及缺值、旧运行晚到和幂等事务、结果历史保留、真实应用端 authenticated write/read、代表规模的索引/执行计划/读写及结果布局对照。局部试验已完成（见 [MySQL PoC](evidence/mysql-data-model-poc.md)）：两轮 SQL 约束 39/39、布局 6/6 与 7/7；不等于应用端 authenticated write/read 或真实业务和容量验收。完整 151 源表映射、数据字典、沿海黄金、生产 DDL、JEECG 实际兼容性、DECIMAL 和历史保留期限仍待核。AD-012 的身份、关系型核心、数据库约束和索引策略已确认（D-037），同意实际 MySQL 验证；未批准未验证的全部实体拆分/物理结构。


## 7. 费用结果物理布局

D-038 / AD-013 已确认混合布局优先（稳定核心字段 + 专业扩展费用明细），统一长表保留为备选。具体稳定费用身份、字段、精度、生产索引、授权和容量仍待真实沿海纵切及多专业复核，不将合成微测或 10/20 试验拆分当最终表结构。见 [实测报告](evidence/mysql-data-model-poc.md)。
