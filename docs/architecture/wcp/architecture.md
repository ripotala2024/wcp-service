---
title: WCP 总体架构
version: "0.10"
status: review-draft
updatedAt: 2026-12-03
sourceRevision: 34399a340cb40c786745f879d9434b94cf562eb5
discoveryRef: discovery:wcp
---
# WCP 总体架构（Architecture）

> 本文件是渐进式架构讨论记录。AD-001、AD-003/004、AD-005/006 架构方向已确认；AD-002 JEECG 底座仍待验证；AD-007 React + TypeScript + Vite 方向已确认，VTable 为暂定首选，AG Grid Enterprise 为备选，基础浏览器 PoC 双方 16/16 通过，完整专业交互验收待完成。QLExpress 4 为已确认首选，EvalEx 为备选；生产版本、精度、安全、全量业务规则及页面验收门禁仍待完成。非完整已批准蓝图。

## 1. 架构输入与决策权威

- [产品简报 V1.0](../../product/wcp/product-brief.md)、[PRD V1.2](../../product/wcp/prd.md)、[功能地图 V0.3](../../product/wcp/feature-map.md)。
- [原型基线](../../prototypes/wcp/prototype-baseline.json)：设计承接已批准，实际浏览器状态和视觉验收 NOT_RUN。
- [发现决策](../../product/wcp/discovery-record.md) D-001–D-032；特别是 D-020 要求批判性审查历史技术方案。历史架构中的技术栈、双引擎、离线实现及旧 DDL 不是本项目的已采纳约束。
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

### AD-003 — 集团专属部署与部署内多租户

- Status: [ADOPTED]
- Binds: FEAT-01/02/03/04/05/06/14/15 及所有涉及企业归属、文件、后台任务和交付运维的能力。
- Prevents: 将全行业客户默认集中到同一实例，混淆部署实例、租户与部门/角色；为每家集团维护独立产品分支；误将集团管理权限等同于任意业务访问权限。
- Rule: 优先采用集团级专属部署、独立数据库和独立运行环境，集团内按企业租户隔离（子公司作为典型租户，具体映射按客户实际组织确认）。部门和角色不是租户。集团总部跨公司访问必须有明确授权及对应租户上下文，不允许默认越权。公共标准数据仅按获准范围在部署内版本化共享，不为每个子公司复制同一规则版本。统一代码、版本、迁移及发布体系，通过配置支持多套部署，不因客户派生长期代码分支。MVP 不建跨集团控制平面或完整 PaaS，不排除未来受控共享部署。
- Trade-off: 专属部署降低不同集团间数据与资源混用风险、支持客户运维约束；增加多环境升级、备份及监控的成本，需统一交付包和可重复迁移。不能以部署物理隔离代替部署内授权。
- Approval: 2026-12-03，用户认可优先采用集团级专属部署、集团内部多租户的交付模式（D-026）。真实客户部署环境、集团组织映射、跨企业授权细节及运维服务模式仍待确认（OQ-06/13）。

### AD-004 — MySQL 优先，单一数据库产品

- Status: [ADOPTED]（选型方向；具体兼容版本、生产性能和验收仍待验证）
- Binds: FEAT-01–16 的关系数据存储、精确金额持久化、事务、企业隔离、版本管理及升级迁移。
- Prevents: 因历史 PostgreSQL DDL 或假定的海量 C 端并发而选型；同时维护两套数据库方言；因缺乏 PostgreSQL RLS 而放松租户安全。
- Rule: MySQL 8.4 LTS + InnoDB 为首选验证及实施方向。以 DECIMAL 精确存储，按真实字段量程、精度和中间计算要求确定类型；计算舍入仍由权威内核显式定义。采用模块数据责任、事务、约束和租户/业务查询复合索引；企业归属须从可信服务端上下文判定，框架拦截器之外对自定义 SQL、批量操作、文件、异步任务和导出进行安全检查及拒绝用例验证。独立部署单个集团数据库起步，不预设分片、分库分表或同时支持 PostgreSQL。正式版本须通过 JEECG 兼容、迁移、精度、隔离、容量与恢复验证。
- Trade-off: PostgreSQL 的原生行级安全、复杂查询及约束能力有真实价值，历史资料有 PG 导出/DDL，Harness 也默认 PostgreSQL；然而 MySQL 的事务及十进制存储满足当前业务候选需求，JEECG 默认 MySQL 初始化及团队既有技术路线更有潜在复用优势。集团独立部署、现有样本规模及业务模式不证明必须选择 PostgreSQL。采用 MySQL 是对 Harness 默认数据库的显式调整，仍保留真实数据库迁移、认证租户写读、负例隔离、健康与可重复验证的基座门禁。安全和兼容失败时按证据复审，而非直接双库支持。
- Approval: 2026-12-03，用户认可将 MySQL 调整为首选；8.4 LTS 是已讨论的首选系列，不表示已验证具体补丁、驱动或 JEECG 版本。

#### 容量依据与压力情景（估算，不是 MySQL 压测）

固定源 wcp-docs@d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc：
[原始全量统计](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/逆向数据/数据解析/full/index.csv)、
[工程行数统计](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/逆向数据/数据解析/projects/schema/index.csv)、
[标准规则包说明](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/发布数据/标准规则-v0/发布说明.md)；仓库树中的文件字节数也已核对。仅统计元数据，不复制原工程或数据库。

- 完整 Cost 基础库：索引统计 88 张表、402,473 行；原 SQLite 文件 45,937,664 字节；当前三专业规则包 36 个 CSV，合计 18,825,777 字节，含定额目录 8,091、工料机 9,202、标准消耗 79,450。两者范围不同，规则包不是已验证可出具版本。
- 四个旧工程样本（跨表行数）：黄河贵德 27,007 行 / 子目 537 / 工料机明细 2,720 / 8,357,888 字节；南山深水码头 18,150 / 439 / 3,596 / 5,040,128 字节；龙羊峡二期 2,071 / 52 / 233 / 373,760 字节；测试工程 999 802 / 23 / 0 / 164,864 字节。均为历史保存数据，不是 WCP 重算及容量实测。
- 初始容量模型：[ASSUMPTION] 单项目结构化数据库空间 10–25 MB（约为南山样本的 2–5 倍，假定合理保留历史与索引）。集团 10 家子公司、5 年保留、每家每年 20/50/100/200 项，对应 1,000/2,500/5,000/10,000 项及约 10–25/25–62.5/50–125/100–250 GB（十进制）。不含文件、附件、备份、事务日志及临时空间；非客户市场预测或生产容量承诺。
- 5,000 项按南山旧样本折算跨表 90,750,000 行，其中子目 2,195,000 行、工料机明细 17,980,000 行。新模型的实际索引、记录宽度及保留策略可能显著改变大小。
- 长表/全量计算历史的压力反例：500 子目 × 30 费用项 × 5 次完整结果 × 5,000 项 = 375,000,000 费用明细行（仅情景）；若采用该模型，不能再沿用上述每项目空间假设而不复测。权威结果、必要历史、可重建中间量和正式成果快照的保留策略留待数据架构决策。
- 50 活跃编辑者每 5 秒一次自动保存约 10 次逻辑保存请求/秒，非实际 SQL 吞吐。优先验证代表性工程计算、密集编辑、批量报表、标准导入、租户过滤查询和恢复。客户真实活跃人数、项目规模、保留期限与实际硬件均未知；未建库或压测，不给 QPS/容量上限承诺。

## 3. 技术选型依据与候选方案

[CONFIRMED · D-025] 团队前后端均有人员，后端以 Java 为主，做过 JEECG（Spring Boot + MyBatis-Plus）；不排斥 Python、Go、Rust、Node.js 等。用户明确选择 A 自由选型，要求客观中立，团队经验作为真实交付与维护成本而非语言硬约束。客户部署/信创、现有运维能力、团队具体规模仍未知（OQ-13）。不依据历史方案直接定栈。

### AD-002 — 后端语言、应用框架与计算内核宿主

- Status: [PROPOSED]
- Binds: FEAT-01–16 的后端运行时、编译类型检查、数值与规则执行、框架与领域依赖边界。
- Prevents: 为追求前后端同语言或未经验证的性能收益而引入多语言生产内核、重复计算、重型低代码平台或不必要的分布式调用；不将团队偏好误为硬约束。
- Rule（候选）: Java LTS + Spring Boot + 优先评估 JEECG 后端通用底座（具体 JDK、Spring Boot、认证框架及依赖版本由所选稳定版本兼容性决定，不强制先升 Java 25 或 Boot 4.x）；计算内核为独立 Java 模块，标准库 BigDecimal，显式输入精度、运算舍入点/模式、输出版本及错误。十进制从字符串或精确十进制读取，不经二进制浮点；不将 BigDecimal 等同于自动满足旧 .NET decimal 或行业规范语义。规则解释器、计算纯度及计算流程留下一轮论证。生产权威规则只维护一套；前端局部计算不得成为另一套权威引擎。
- Alternatives / Trade-off: Java 与 C#/.NET 均有强类型及十进制能力；C# decimal 接近原软件数值环境但仍不能保证语义一致，且团队熟悉度不同。Python decimal 适合数据整理、独立对照，生产路线须加强类型及 CPU 任务治理。Go 的 apd 等、Rust 的 rust_decimal 等、Node.js/TS 的 decimal.js 都可正确实现，但各有精度语义、依赖及学习、计算调度/生态成本；无实测证据表明转换语言能降低 WCP 的总交付成本。Rust/WASM 可在实际性能瓶颈或离线产品需求变化后再评估。Java 优势是组合匹配：数值控制、模块化企业服务生态、团队已有经验及近期交付。
- Framework boundary（候选，修订）: 用户提出仅复用 JEECG 后端及成熟脚手架、自研造价前端。经前轮讨论，优先验证 JEECG 的租户、用户、组织、角色权限、日志及通用管理能力，专业业务/独立计算内核自主建设。可选择精简复用管理前端，尚未确认。原生 Spring Boot 自建作为复用收益不足或门禁不通过时的备选，若依等需按具体版本重新评估。不能假设框架的租户套餐/角色就等同于 WCP 企业内可配置 RBAC 与项目授权，也不能假设新增业务表及自定义 SQL 自动隔离。MyBatis-Plus 与框架版本适配待核。
- Verification: 未运行 benchmark、真实工程计算对照或框架兼容试验。JEECG 复用门禁：① 许可、版本、安全、升级及依赖审查；② 自研前端通过 API 登录和调用；③ 部署内子公司隔离、可配置操作权限及项目授权（含总部显式授权）、自定义 SQL/任务/导出越权负例；④ MySQL 8.4 真实迁移及 authenticated write/read；⑤ 独立 Java 计算内核无框架依赖并通过代表性十进制/舍入/规则对照。核查实际团队维护及底座改造代价；不通过则复审，不能为继承框架牺牲业务或安全边界。
- Approval: AD-002 尚为候选；D-025 确定开放选型，D-026/AD-003/004 确定交付方式及数据库首选。用户提出复用 JEECG，优先验证而非已完成底座采用。

### AD-005 — 稳定领域内核与可独立发布的受控表达式规则

- Status: [ADOPTED]（架构方向；生产放行待验证）
- Binds: FEAT-03/08–14/16，规则数据、计算内核、表达式、专家维护及回归验收的接口。
- Prevents: 常用公式/条件修改必须发布程序，或反过来开放任意脚本而失去确定性、安全性及可复现性；防止业务变量同名不同义、规则无版本覆盖及同一公式多套实现。
- Rule: 稳定领域算子与专业策略用 Java 实现；数据表达适用条件、参数、公式、明确的执行依赖及规则版本。WCP 领域接口封装第三方表达式求值，不将库 API 泄露给领域对象或规则包；采用 QLExpress 4 的受控表达式子集为首选（4.1.4 为已测版本），EvalEx 备选；若精度、安全或覆盖门禁不能满足，须复审选型；不引入任意脚本执行、动态类加载、IO、随机及当前时钟。仅接受确定性白名单函数/操作符/显式变量、资源受限及可诊断的表达式。精度及舍入由领域规则明确控制；不能将公式字符串当完整费用语义。新规则在内核已有语义范围内，经校验、试算、回归、授权发布独立生效；新算子或机制才需要程序版本。已发布规则不可就地覆盖，历史工程引用明确规则/内核/输入/价格费率版本，启用新版本不自动改写历史。D-027/028 澄清公共标准只读、专家主要发现逆向规则/数据及功能缺口。优先提供面向获授权用户的计算过程查看和诊断；利用 QLExpress 节点追踪，结合 WCP 领域级输入、取值来源、规则选择、算子、舍入及版本追溯。P0 为获授权用户查看公式、采用参数、逐步计算过程、数据来源与规则版本；P1 为隔离的单条公式编辑/试算及新旧结果对比，按实际成本安排；不得直接编辑已发布标准，正式修订仍通过授权规则包校验、核定和发布。完整专家规则编辑后台不作为默认 MVP 门槛（OQ-15）。
- Trade-off: 复用成熟表达式组件降低解析、求值开发成本；纯代码规则难以支持高频校准，完全通用脚本/规则引擎则增加调试、隔离、验证和长期维护成本。复评增加长期人工维护、中文技术生态、原生表达式追踪、变量依赖分析、校验能力的权重；QLExpress 4 优先但表达式能力更广，必须限制可执行语法。若精度或安全门禁不通过，回退 EvalEx 或新增领域算子，不为未证实需求开放完整脚本平台。
- Verification: [实际双路线 PoC 与复评](evidence/expression-engine-poc.md)：EvalEx 3.7.0 与 QLExpress 4.1.3 首轮两次 34/34；复评以 EvalEx 3.8.0、QLExpress 4.1.4 双方均启用缓存，分别再次 34/34，QLExpress 追踪、变量、赋值识别、校验、默认隔离和十进制参数额外 12/12。原性能比较缓存不对等，不作为选型依据；新测试也仅为 CI 微测。QLExpress 部分原始常量返回 Double/Integer，采用显式 BigDecimal 输入；默认非整除可能提前舍入（1/3 实测 0.3333333333），不得仅依靠 precise(true) 或全局参数保证造价精度，需显式领域除法/舍入语义及全链路验证。表达式白名单、限制层、多语句拒绝、资源限制、业务黄金对拍、全量沿海覆盖及发布流程仍待验证（OQ-02/03/04/15/16）。
- Approval: 2026-12-03，用户认可 QLExpress 4 + 可组合计价数据包 + 专业计算策略 + 可解释计算追踪（D-029），同时认可 P0/P1 诊断优先级。未批准生产版本、完整业务覆盖或任意脚本。

### AD-006 — 可组合的版本化计价依据与专业策略

- Status: [ADOPTED]（组合及复用原则；具体契约待设计）
- Binds: FEAT-03/04/06/07/08/09/10/11/12/13/14/16；数据版本、适用性、资源及定额身份、计算上下文和专业分派。
- Prevents: 按城市、计价阶段或客户复制整套代码/定额；地方市场价覆盖部颁基价；自定义价格污染标准库；为不同专业硬套同一套计算语义；未验证组合静默取默认值。
- Rule: 将定额（主/参考/地方补充）、工料机（标准基价及属性）、地区价格（来源、适用区域/期间、税口径）、计价规则（费率、费用定义、公式、调整、精度）、项目表/报表作为逻辑上独立版本化的数据资产。物理包数/表结构待详细设计，可成套发布。以版本化 Pricing Profile（计价配置，暂定领域术语）明确专业、计价依据、阶段、适用地区、兼容数据包版本、规则/策略标识及报表适用性；不得任意混搭。单位工程固定采用已核验配置及引用版本；工程价格文件、费率文件、局部覆盖和用户自定义价格/补充子目是独立业务实例，按授权范围复用，公共库不变。市场价与基价分开；地方补充定额/规则有独立身份及适用范围；实际价格命中、冲突、缺项、优先级须核定，不采用简单全局覆盖或无证据兜底。
- Rule（复用）: 公共领域内核实现工程量、资源/金额、调整重放、表达式求值、费用依赖、精度及诊断。沿海/内河共享机制以对照证明为准，参数、公式、定额和取费规则由配置加载；疏浚如存在不同计算路径，通过专业策略及领域算子扩展，不复制整个产品或强行将专业差异塞进通用表达式。策略只接受确定版本的输入。前端共用产品能力及信息架构，按专业/阶段适用性呈现差异，未支持明确拒绝。MVP 仍仅沿海三阶段；地区数据包实际覆盖按客户试用及获准资料核定。
- Rule（修订）: 将行业标准版次、WCP 数据包修订号及内核版本分开。D-027 中用户说明标准预计相对稳定；逆向遗漏或录入错误经核定修订数据包（证据、差异、影响范围、对照验证），不宣称修改行业标准；内核逻辑缺陷或新语义由研发修复、回归及发布。已发布版本不可就地覆盖，历史工程不自动切换；老师提供业务验证和专家裁决，不预定其编辑公共公式；保留 D-023 管理后台导入、校验及启用。
- Evidence: [计价依据关联](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/发布数据/标准规则-v0/依据关联.csv)、[定额库](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/发布数据/标准规则-v0/定额库.csv)、[专业适用规则矩阵](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/水运工程造价-冬月/outputs/系统重建方案/10-计价类型与工程模块适用规则矩阵.md) §3–6：多个定额库关联同一依据、共享工料机库，重庆/浙江补充库有历史关联但本期标记不参与计算；历史程序分析沿海/内河分派 YanH_PriceRule、疏浚分派 ShuJ_PriceRule。为静态证据，非 WCP 运行验收；广州、上海仅为用户举例，非已具备地方包。
- Verification: 同一沿海策略加载两组构造地区价格，标准基价不变、市场费及相关费用正确变化；自定义价格不改公共库；版本切换和不兼容组合拒绝；真实规则适用性及黄金对照。地方价格规则、计价配置结构、组合优先级及真实地区样例待 OQ-17。后续内河/疏浚扩展时独立验证差异。
- Approval: 2026-12-03，D-027/029 确认业务事实、组合式计价及专业策略扩展方向；逻辑版本化与兼容配置原则已采用，Pricing Profile 为暂定术语，不冻结物理包、表结构、地方数据范围或优先级。

#### AD-005 配套：面向页面的计算诊断（优先级已确认，交互待设计）

- D-028 用户明确重视公式显示、逐步追踪、老师/相关人员通过页面定位差异，轻量编辑在组件原生支持或开发成本较低时考虑。区分读、独立试算与发布；不将其理解为普通用户直接修改行业标准或专家必须自行修复程序。
- 两层追踪：表达式层复用已实测的 QLExpress 节点中间值（[复评记录](evidence/expression-engine-poc.md)，构造示例管理费 52,500.00、基数 1,050,000）；领域层自主记录定额/地区/价格来源、适用条件、换算和费用依赖、运算顺序、精度/舍入、缺值及版本。统一映射为可理解的中文业务步骤；不将 QLExpress 原始追踪当作完整计价过程。
- P0 在原型造价书/施工取费相关位置提供轻量只读「计算依据/查看计算过程」入口（候选交互，尚未获得新增界面批准）。按选中子目或费用按需追踪，使用原计算的确切输入和规则/内核版本；若无法复现历史运行，明确不可用，不以新版本重算冒充历史过程。保留必要结果与依据，避免全量长期保存每次编辑的全部表达式树。错误反馈可携带计算引用、规则版本与差异位置，遵守企业/项目授权；不泄漏内部堆栈或其他租户数据。
- 可选轻量沙箱：选定单条公式，复制到隔离草稿，输入试算值，对比原式与草稿、显示追踪及校验；不写工程、公共标准或已发布规则，不影响正式结果。独立草稿试算、编辑及结果对比为 P1，按首期交付资源安排，具体交互与字段待 OQ-15；如涉及正式修订，走 D-023 授权规则包发布。复杂编辑器、完整图形规则编排及持久化全部 trace 不预建。
- 验收方向：已知输入与舍入点的逐步诊断，区分价格来源错误、公式错误、专业算子/顺序错误、缺项和未计算；能在页面定位首个差异；访问权限、追踪与对应版本一致、启用新规则不改历史结果、沙箱隔离。尚无 WCP UI 或完整领域追踪实测，QLExpress 仅底层 API 已验证。

### AD-007 — React 专业工作台与独立表格适配

- Status: [ADOPTED]（前端技术方向；VTable 暂定首选，组件验收/版本及采购待定）
- Binds: FEAT-04/05/07–12/14/17 的 PC Web 工作台、编辑交互、前端状态和后端接口；D-017 原型承接、D-021 自动保存/断网保护、D-029 可解释计算。
- Prevents: 为复用 JEECG 后端被迫继承其前端架构；将造价书当普通 CRUD 表格；采用通用电子表格自行重算权威金额；表格组件、局部状态及持久化协议互相绑死；只比较渲染 FPS 而忽略真实编辑质量和商用许可。
- Rule: 造价业务端采用 React + TypeScript（strict）+ Vite，采用客户端 SPA、独立对接 Java API；不默认引入 Next.js/SSR/RSC 或 Node 生产应用服务器。React Router + TanStack Query 管理路由及服务端查询；Zustand 或小型局部 store 持有选中行、展开、编辑会话/待提交输入等工作台状态（具体库及版本待核）。不复制整个服务端数据为全局状态，也不以查询缓存代替有确认的持久化。维护明确输入草稿、保存确认、权威计算结果及版本；前端十进制传输避免 Number 改写精度，不自行实现权威计价；服务器结果以输入修订匹配后局部更新。采用原型视觉令牌与通用组件（候选 Ant Design 的必要控件或轻量组件库，待设计审查）；高密度专业表格独立选型。管理后台前端是否精简复用 JEECG Vue 视复用收益、统一授权与维护成本决定，不强制两套前端。
- Alternatives / Trade-off: D-030 用户确认团队 React、Vue 均可，近期偏爱 React。两者技术上均可，不能凭框架推断表格性能。独立 Java 后端、内部专业应用不以 SEO/SSR 为核心，SPA 更少运行时和部署单元；接受自行组装路由、数据获取和交互契约。Vue 3 保留可逆备选，不再无证据反复比较。现有原型交互方向受保护。
- Grid candidates: ① 用户暂定首选 VisActor VTable + React 封装（MIT、中文文档、Canvas 渲染、树形/编辑/复制粘贴）；Canvas 需重点验证中文 IME、焦点、键盘、辅助技术、定位 DOM 编辑器、行级更新/树形移动，不能只依赖组件演示。② AG Grid Enterprise 为成熟商业备选及对照：Tree Data、区域选择及增强剪贴板为商业功能，需核实研发、SaaS/客户专属部署及再分发许可、采购成本；Community 不等于免费获得上述功能。③ TanStack Table + Virtual 为 headless 开源备选：已有树形展开及虚拟化方案，需更多自研编辑、选区/剪贴板、撤销及焦点交互，不优先全量自研。普通管理表格按需复用通用 UI，专业造价书使用同一套受控表格适配边界；不绑定完整 Excel 内核。
- Verification: 先采用合成、不含客户数据的树形造价书测试夹具，对照已批准原型，测试 500/5000 行级（历史候选量级，非生产 SLA），固定列与滚动、展开/折叠、插入删除/移动、键盘连续编辑/Tab/Enter、中文输入法、复制粘贴与只读单元格拒绝、局部更新、主表-底部明细联动、撤销及保存失败后恢复、错误/陈旧/权限态、计算追踪入口、浏览器可访问性；测帧延迟、编辑响应、内存及实际开发适配量，明确运行设备、浏览器、版本。普通数据规模与压力场景分开；先完成等功能 PoC，不以大数据宣传替代实测。生产计算仍由 AD-005/006 管理。
- Approval: 2026-12-03，用户认可 React + TypeScript + Vite 及先实测、优先开源的路线（D-031），进一步认可暂定 VTable（D-032）；不是生产依赖最终验收。如无法解决核心交互问题，再评估 AG Grid Enterprise（须核实授权与预算），不默认采购。
- PoC evidence: [专业表格验证记录](evidence/professional-grid-poc.md)。第一次可执行浏览器对比 VTable 10/16、AG Grid 16/16；VTable 失败源于测试适配代码的坐标/编辑器回调错误，已按固定版本 API 修正，复测 CI 47121894967 两个任务均 16/16 通过，原失败的编辑、粘贴、点击联动均通过。实际 IME、完整工作台交互、可访问性、真实后端保存及生产性能仍待验证；不能将基础 PoC 当作完整验收。
- Sources: [React 官方 SPA 构建指南](https://react.dev/learn/build-a-react-app-from-scratch)、[VTable MIT 与 React](https://github.com/VisActor/VTable)、[VTable 树形](https://github.com/VisActor/VTable/blob/develop/docs/assets/demo/zh/table-type/list-table-tree.md)、[复制粘贴](https://github.com/VisActor/VTable/blob/develop/docs/assets/demo/zh/interaction/copy-paste-cell-value.md)、[AG Grid 功能/许可](https://www.ag-grid.com/license-pricing/)、[TanStack Table Virtualization](https://tanstack.com/table/latest/docs/framework/react/guide/virtualization)；本次仅核查官方文档/源码，不宣称集成验证。

### 整套技术栈初始候选（非批准技术基线）

| 层次 | 候选 | 理由与待核 |
| --- | --- | --- |
| 语言 / 运行时 | Java LTS（候选） | 按 JEECG 版本、JDK 发行版支持及实际部署兼容性确定；不预定 25 |
| 后端 | JEECG 后端 + Spring Boot，优先验证 | 自研造价业务与前端；复用通用底座；具体认证组件/BOM 待核，原生 Spring Boot 为备选 |
| 计算内核 | 纯 Java + BigDecimal + 受控表达式接口（QLExpress 4 首选，EvalEx 备选） | AD-005 已确认方向；局部 PoC 已通过，完整规则/安全/对拍待验证 |
| 前端 | React + TypeScript + Vite（已确认方向） | D-030、AD-007；专业表格暂定 VTable，AG Grid Enterprise 备选，TanStack Table/Virtual 备选；框架/组件具体版本待核 |
| 数据库 | MySQL 8.4 LTS + InnoDB（已确认首选） | AD-004；JEECG 兼容、补丁版本、隔离与性能待验证；不同时支持 PostgreSQL |
| 持久化 | MyBatis / MyBatis-Plus + 显式 SQL；Flyway | 复用经验与查询可控；待和 JPA、Spring JDBC 等按数据访问特征比较；权限、租户防护不可只依赖拦截器 |
| API / 文件 | REST / OpenAPI；Apache POI 为 Excel 候选，文件存储接口 | 明确契约、版本与输出；模板、体量、许可证、存储与备份待专项确认 |
| 工程 | Maven Wrapper、pnpm、JUnit 5 或与所选 BOM 兼容的 JUnit 代际、Testcontainers、Playwright；容器化单体 + MySQL | 依赖版本、构建环境、CI 和部署位置待核；Python 可用于数据转换、验证辅助，不建设第二套在线业务服务 |
| 中间件 | Redis 按 JEECG 实际依赖评估；不预置消息队列、网关、K8s | 不为假想负载引入额外设施；计算与批量输出并发受控 |

外部依据（2026-12-03 查询；仅支持客观技术能力，不证明 WCP 性能、团队效率或完整兼容）：
- [Java BigDecimal](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/math/BigDecimal.html)、[Temurin 支持](https://adoptium.net/support/)、[Java 支持路线图](https://www.oracle.com/java/technologies/java-se-support-roadmap.html)。
- [.NET decimal](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/builtin-types/floating-point-numeric-types)、[Python decimal](https://docs.python.org/3/library/decimal.html)、[Go apd](https://github.com/cockroachdb/apd)、[Rust rust_decimal](https://docs.rs/rust_decimal/latest/rust_decimal/)、[decimal.js](https://github.com/MikeMcl/decimal.js)。
- [Spring Boot](https://spring.io/projects/spring-boot/)、[Boot 4.0 系统要求](https://docs.spring.io/spring-boot/4.0/system-requirements.html)、[Spring Modulith](https://spring.io/projects/spring-modulith/)、[Spring 支持政策](https://spring.io/support-policy)、[JEECG 平台说明](https://www.jeecg.com/lowcodeIndex)、[MyBatis-Plus](https://baomidou.com/en/getting-started/)。
- [React](https://react.dev/learn)、[Vue](https://vuejs.org/guide/introduction.html)；[PostgreSQL 数值类型](https://www.postgresql.org/docs/18/datatype-numeric.html)、[行安全](https://www.postgresql.org/docs/18/ddl-rowsecurity.html)、[版本政策](https://www.postgresql.org/support/versioning/)、[19 发布](https://www.postgresql.org/about/press/presskit19/)。

## 4. 候选逻辑结构

```mermaid
flowchart TD
  Workbench["造价业务端"] --> Access["统一 API 接入与授权"]
  Admin["轻量管理后台"] --> Access
  subgraph Application["模块化单体"]
    Access --> Business["业务能力模块（边界待细化）"]
    Business --> Core["独立领域计算内核"]
    Business --> Persistence["模块自有持久化适配"]
  end
  Persistence --> Data["MySQL（首选，兼容性待验）"]
  Persistence --> Files["文件存储（待选型）"]
```

逻辑示意仅表达已采纳范式，具体模块划分和接口方向仍待详细论证。管理后台与业务端不因此强制使用两个独立应用。计算内核不得自行读取可变的当前数据库状态作为计算依据；输入和结果边界、具体持久化及任务机制待后续确认。

## 5. 后续决策顺序（尚未冻结）

| 主题 | 核心讨论 | 状态 |
| --- | --- | --- |
| 后端与计算引擎 | 开放选型及团队背景已确认；AD-002 候选；AD-005/006 方向已确认，完整规则语义、发布、精度、安全和界面验收待完成 | [PROPOSED] |
| 前端 | AD-007：React SPA 已确认；VTable 暂定首选，核心交互及状态/保存恢复待验证 | 部分 [ADOPTED] |
| 数据架构 | MySQL 首选已确认（AD-004）；ORM/SQL、领域模型、数据所有权、版本、迁移及容量实测 | 部分 [ADOPTED] |
| 接口与模块 | 业务模块、依赖方向、API 契约、计算与保存一致性 | [UNKNOWN] |
| SaaS 基础设施 | 认证、可配置 RBAC、企业隔离、单位工程编辑占用及共享数据并发 | [UNKNOWN] |
| 报表及文件 | Excel 优先、模板与快照、导入包和成果存储、PDF 扩展 | [UNKNOWN] |
| 工程与部署 | 集团专属部署方向已确认（AD-003）；构建、测试、运行环境、可观测、备份恢复、CI/CD | 部分 [ADOPTED] |

Harness 对绿地项目默认建议单进程模块化单体、六边形边界、模块数据所有权、PostgreSQL、tenant-scoped auth、/api/v1 REST、稳定健康及错误契约，作为下一轮设计依据。AD-001/003/004 已确认方向；MySQL 对默认 PostgreSQL 的偏离及相应验收方式见 AD-004，其余具体选项仍需论证。

团队能力和开放选型已确认（D-025）；既有可复用基础设施、客户部署及运维要求尚未确认（OQ-13）。待确定技术时查证官方版本、支持周期、许可及兼容性；不预填未经核实的版本号。计算、数据及前端密集编辑采用真实样本或代表性用例验证。

## 6. 当前暂缓及复审条件

以下为 AD-001 配套建议，不宣称独立产品决策已经批准。按证据再引入微服务、独立 API Gateway、消息中间件、分布式事务、Kubernetes、外置缓存等，复审触发条件为明确独立扩容、可靠跨服务协作、隔离、运维或性能瓶颈。无证据时不建设分布式基础设施。仍需对高成本计算、批量报表和导入任务的资源约束进行实测。

在线优先及自动保存、断网保护输入（D-021），不以完整离线作业或双计算引擎为 MVP 约束；报表按 D-022 的优先级，管理按 D-018/023 的边界。未决事项统一见[open-questions.md](../../product/wcp/open-questions.md)。

## 7. 当前状态及交接

总体架构尚在讨论中。功能地图分组为候选，具体模块及技术栈仍需评审。未生成完整 blueprint-set/v1 manifest；Harness 官方机械校验、独立冷评审、完整产品运行及宿主验证尚未执行；AD-005 表达式组件局部 PoC 已实际执行。下一步：专业表格交互 PoC；保留 AD-002 底座验证计划和 AD-005/006 实施门禁，随后确认数据架构及其他技术决策；完整蓝图批准后再进入 dev-mvp。
