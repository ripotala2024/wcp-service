---
mvpRef: "MVP-WCP-COASTAL-BUDGET-01"
title: "WCP 首条沿海预算业务链实施契约"
contractVersion: "dev-mvp/v1"
sourceCommit: "0416bed99a453ec0aed1ecf5436ddd63941e2af2"
blueprintRefs:
  - "docs/product/wcp/blueprint-set.json"
  - "docs/product/wcp/product-brief.md"
  - "docs/product/wcp/prd.md"
  - "docs/product/wcp/feature-map.md"
  - "docs/architecture/wcp/architecture.md"
prototypeRef: "wcp-docs@d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc:index.html#53a8ec81f9bb991b05afc16e5863c369a494d6df"
runtime: "Java 模块化单体与独立计算内核；JEECG 为现有 PoC 候选，首条开发采用建议不等于 AD-002 生产选型批准；MySQL；React + TypeScript + Vite，VTable 暂定。具体可重复构建版本在实施锁定，不宣称版本已全部确定。"
moduleBoundaries:
  - "MOD-01: 标准读取适配提供不可变版本和来源映射，不接受编制人员回写公共标准。"
  - "MOD-02: 工程编制用例拥有单位工程输入、独立子目实例以及采用的价格和费率方案引用。"
  - "MOD-03: 纯计算内核接收显式数值及版本化规则，返回计算结果与可解释步骤，不依赖 HTTP、ORM 或 JEECG。"
  - "MOD-04: 计算应用层拥有运行快照、结果有效性和追踪查询；报表后续复用该结果。"
  - "MOD-05: 宿主适配负责认证、集中授权入口、持久化适配、迁移和健康探针，不把框架权限写入计算内核。"
persistence:
  - "DATA-01: 真实 MySQL 持久化；按既有逻辑模型实现首条链必要结构和可重复迁移，不复制旧全库。"
  - "DATA-02: 输入修订、工程采用版本、运行快照和结果分别记录；保存成功不等于计算成功。"
  - "DATA-03: 写入使用工程修订检查；重试按请求身份去重；重复套额与网络重复请求不同。"
auth:
  - "AUTH-01: 复用经验证的登录与服务端身份，必要授权经单一适配入口；不以完整角色后台或撤权缓存专项作为开发前置。"
tenantIsolation:
  - "TENANT-01: 数据有企业和项目归属；服务端校验当前用户与目标对象，客户端租户字段不直接决定访问权；首条链保留基本拒绝用例。"
api:
  - "API-01: 候选 /api/v1 业务接口，ID、修订和十进制业务数值用字符串传输；请求与错误结构见正文。"
  - "API-02: 保存携带 expectedRevision 和请求身份；冲突返回 409，不静默覆盖；失败不返回保存成功。"
  - "API-03: 核价绑定已保存修订及依赖版本；旧运行不能覆盖新输入的当前结果；追踪以 runId 查询。"
health:
  - "HEALTH-01: /health/live 表示进程存活，不依赖数据库。"
  - "HEALTH-02: /health/ready 在迁移与首条链必需依赖可用时就绪，否则返回 503；不强制检查未启用模块。"
firstLoop:
  - "SLICE-01: 认证用户在服务端租户上下文创建项目及沿海预算单位工程，写入真实数据库并通过公开 API 读取，得到文档化响应。"
  - "SLICE-02: 采用固定标准版本，查额并独立套用两次，输入工程量和工程内价格费率；输入持久化。"
  - "SLICE-03: 计算已保存修订，持久化结果并响应公式、采用参数和来源；修改后重算且旧运行不覆盖新输入。"
  - "SLICE-04: 关闭并重新打开页面，通过 API 读取数据库恢复输入与结果；按 runId 查看原次过程。"
deferred:
  - "DEFER-01: 复杂角色组合和跨企业撤权缓存专项后置；触发条件为对应多企业试用场景启用前需要验证，不阻塞单链功能建设。"
  - "DEFER-02: 在线标准包管理界面随后补齐；触发条件为管理员需要自行导入第二套受控版本，首链先受控初始化。"
  - "DEFER-03: 共享方案和多用户同时编制随后扩展；触发条件为多人/多工程真实试用，保留既有独占编辑与冲突保护要求。"
  - "DEFER-04: 标准换算、项目汇总、二三部分费用和报表跟随首链；触发条件为首链机制可重复运行，Excel 与预览仍是内部试用硬需求。"
  - "DEFER-05: 概算和估算差异随后接入；触发条件为预算公共机制贯通及各阶段采用规则明确，不取消三阶段目标。"
  - "DEFER-06: 独立公式编辑试算保持 P1；触发条件为 P0 过程追踪可用且试用和资源安排支持。"
verification:
  - "GATE-01: 原生契约格式校验与实际运行分开记录；整套蓝图及批准状态不由单文件校验代替。"
  - "GATE-02: 实施后从干净检出运行构建、迁移、启动和停止，保留实际命令及结果；本轮未运行。"
  - "GATE-03: 实施后用真实 MySQL 和 HTTP 验证 AC-01 至 AC-15 的适用用例，不用 mock 或页面演示代替。"
  - "GATE-04: 受控算术样例只校验机制；真实沿海数据的独立期望逐项核定并单独放行。"
  - "GATE-05: 实施后检验页面交互、保存重开、公式追踪及健康依赖故障；可回放证据与代码 SHA 绑定。"
---

# WCP 首条沿海预算业务链实施契约

**V0.2 · 已批准开发基线，实施细节待细化 · 2026-12-05。** 本文把已确认的功能优先顺序转为首条开发链的候选实现约定；不重新定义 PRD、不取代已有功能地图，不建立第二套任务台账。用户 D-041 已批准现有蓝图及首链开发边界，允许进入 dev-mvp，不据此把新增接口、字段、数值精度或技术细节标为逐项批准。原生机械校验通过，语义自查已完成，独立冷评审因渠道不支持 NOT_RUN；本文不是已完成开发或上线的证明。

## 1. 首个成果及不做什么

让一名内部造价编制人员在已批准的工作台方向上，完成：建立一个沿海预算单位工程 → 采用固定标准版本 → 查定额并套用 → 输入数量、采用/调整价格及费率 → 计算 → 保存并重新打开 → 查看对应计算过程。

成功标志是**真实页面、真实数据库和计算内核联通**，不是仅建空项目、仅完成登录，或展示前端计算的模拟金额。首链先选择不需要特殊换算的普通子目，接通后立即扩展换算与工程结果预览/Excel；不会把报表或三阶段目标删除。首条链不等待完整权限后台、所有标准包管理页面、共享方案、多地区及全部特殊规则完成。

范围映射：UJ-01/02/03/05/07；FR-01/02/03/04/05/06/07/11/13/14/17/20/22/23/24/26；FEAT-01/03/04/05/06/07/10/11/12/16/17。下表区分首链子集与后续完整 Feature，不把整个 FR 标为已实现；最小登录和数据边界随业务接入。具体需求权威仍为 PRD。

| 既有需求 | 首链必须承接 | 后续按功能或试用范围补足 |
| --- | --- | --- |
| FR-01/26 | 真实身份、企业及项目授权、版本冲突检查；单编制者验证范围受控 | 完整角色/成员管理、同工程独占编辑及异常释放在多人试用前验证；不同工程并行与共享方案冲突按适用范围 |
| FR-02/03/04/05 | 项目列表、创建和重开；仅沿海预算；从服务端取得固定有效配置、必要适用条件及精度 | 其他项目操作、阶段转换、多专业计价与完整树操作 |
| FR-06/07/11/13/17/20 | 固定标准目录/资源详情及来源；独立套额、数量、基价和市场价、费率与方案引用；公共标准不可写 | 批量能力、完整管理/在线导入、共享与复制、专业换算 |
| FR-14/22/23/24 | 真实保存/恢复、重算、当前/历史区分、对应运行追踪、现有原型页面承接；开发夹具与真实规则分别验收 | 全量 UI、真实三阶段黄金样本、P1 独立公式试算及适用报表 |

## 2. 来源、原型与适用边界

文档基线为 `wcp-service@0416bed99a453ec0aed1ecf5436ddd63941e2af2`；方法形成基线为 `lingmiao-marketplace@bd00c65fb1502378430804a895d3fe15a4a74034`；当前蓝图及 MVP 原生机械校验固定为 `lingmiao-marketplace@b7b1f6fb743d6cfbe3339b5046d402001e2c9663`。业务资料继续引用 `wcp-docs@d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc`，不复制真实工程、逆向库或定额包进新代码仓库。

权威输入是[产品简报](../../product/wcp/product-brief.md)、[PRD](../../product/wcp/prd.md)、[功能地图 §5](../../product/wcp/feature-map.md)、[总体架构](architecture.md)、[数据模型](data-model.md)、[逻辑模型](logical-schema.md)。原型版本及批准范围来自[原型基线](../../prototypes/wcp/prototype-baseline.json)，视图承接 PAGE-projects、PAGE-book、PAGE-glj、PAGE-fee；复用 EVENT-new-project、EVENT-open-book、EVENT-adopt-item、EVENT-change-price、EVENT-change-rate。保存状态和计算追踪的补充交互为待实现设计，不冒充原型中已批准的新状态。

建议首链先在 PC Web 开发验证，这是可调整的实施建议，不自行宣布移动端产品范围已获批准。蓝图清单列出四个 targetProfiles 是为了完整记录原型维度：mobile-web 尚未确认进入本期，两个小程序本轮不实施；列在清单不等于承诺交付四端。

## 3. 实施边界：保留既有架构，不再重新选型

前端采用已确认的 React + TypeScript + Vite 方向，专业表格暂用 VTable。后端是 Java 模块化单体，计价内核独立；MySQL 为已确认方向。JEECG 宿主 PoC 的固定上游版本及结论见现有证据报告，本首链建议在其受控宿主内接入 WCP，但 AD-002 尚未被最终批准，不将生产权限、迁移或依赖许可记为已验收。

模块分组仅是实施责任安排，不改写已确认的领域模型：标准适配器返回不可变标准；编制用例管理工程输入；计算应用层装配输入快照；纯内核执行规则；结果适配器保存运行、结果和追踪关联。前端、导出和持久化适配器不得分别复制费用公式。框架认证、SQL 与缓存依赖不进入纯内核。

首个实现提交必须记录实际 JDK、构建工具、后端依赖、QLExpress 4、前端依赖的精确版本和锁定文件，复用既有 PoC 已核实的组合优先。本文不编造尚未确认的生产补丁版本；也不为此发起一轮宽泛技术选型。基础依赖按首链实际需要启用，不引入微服务网关、消息平台或未使用的 AI/BI 服务。

## 4. 数据入口：固定、可追溯，未核定不伪装可用

| 入口对象 | 必要语义 | 首链处理 |
| --- | --- | --- |
| 计价配置 | 专业、阶段、定额/资源/价格/费率/计算规则的相容版本 | 初始化一套明确引用；兼容性失败不得启用 |
| 定额来源 | 来源键、编号、名称、单位、计量基数、资源组成 | 查额、展示、复制采用；公共标准保持只读 |
| 资源身份 | 人工/材料/船机类型、单位和稳定键 | 不用名称或界面行号猜测关联 |
| 工程输入 | 项目/单位工程归属、子目实例、工程量及单位 | 同定额重复套用产生不同实例；保留来源 |
| 价格与费率采用 | 基价/市场价、工程内覆盖、取费类别、计取状态、率和基数 | 首链默认独立方案，修改不影响别的工程或公共标准 |
| 计算配置 | 精度、舍入点、规则版本与适用性 | 随运行快照固定；缺项明确待核 |

数量先明确单位，再按已核实的定额计量基数换算。示例：数量为 250 m³、定额基数为 100 m³，套用倍率为 2.5；不能把标签“100 m³”直接当成单位“m³”，也不能未经核对直接按 250 倍耗量计算。

缺耗量、缺价格或缺费率与合法数值零不同；明确“不计取”也是独立状态。缺项可保存为草稿，但计算返回具体受影响子目/资源/费用项；不能补零得到看似完整的造价。未支持的阶段/专业不能落入某个默认算法。

真实沿海数据链和独立期望仍按 OQ-02/03/04/17/19 补齐。已从固定来源选定静态标准定额参考（见 §4.1），但没有完整真实沿海预算黄金工程。南山混合估算保存值不能直接冒充预算金标。机制样例见 §10，与业务验收分离。

### 4.1 首个实际标准数据候选（reference_only，非行业放行）

来源固定为 wcp-docs@d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc 的 `发布数据/标准规则-v0/`。仅记录小范围内部研发所需的来源定位和核对值，不复制全量定额包、原工程或逆向库。发布说明明确 v0 尚非可出具版本。

| 对象及来源文件 | 固定来源键/证据 | 实施用途与边界 |
| --- | --- | --- |
| 计价依据.csv、依据关联.csv | CN.19Water.Coastal.JJB；关联来源 ID 538（主定额库）、547（费率标准） | 仅取沿海预算组合。阶段/专业字典见下文，不因源关联包含清单而启用清单 |
| 定额库.csv、定额目录.csv | CN-19Water-Coastal-SGJZ-DE；定额 10248，章节 1.1.18，来源 ID 59922 | 75kW 推土机场地平整，100m²，源定额基价 59.86；适用于地面高差 ±30cm 内就地平整。候选工程场景限定在该条件内，不假定其他专业条件已核定 |
| 标准消耗.csv | 10248；来源 ID 317669、317670、317671；本次读取 32000–32600 行，候选记录与前后编号可见 | 两个普通资源和一个基价伪行，按库及资源身份关联，不把伪行再计一次 |
| 工料机.csv、工料机类型.csv | CN-19Water-Coastal-GLJK；人工 192000010001（来源 28781，类型 0），推土机 192020109020（来源 31493，类型 2），基价行 192000019999（来源 32094，类型 3） | 资源身份含库标识；类型 3 为基价汇总参考，不当普通资源；不凭编号前缀推导类别 |
| 费率标准.csv、费率单元.csv、费率条件组.csv、费用项.csv | CN-19Water-Coastal-FL（来源 467），依据 CN.19Water.Coastal.JJB | 费率条件按实际工程类别、距离、地区及计取选项核定；未确定全部条件/来源前不得核定工程费用 |
| 计算精度默认.csv、工料机精度.csv、发布说明.md | 工程量 4 位、单价 2 位、费用 2 位为该包所记默认配置；发布说明称中值远离零、逐项后再相加 | 作为候选默认精度线索，实际逐层舍入点与行业/旧软件行为另按规则核定，不固定所有中间量同一精度 |

[历史专业/阶段字典与适用矩阵](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/水运工程造价-冬月/outputs/系统重建方案/10-计价类型与工程模块适用规则矩阵.md) §2/3/5 记载 CostType=1 为预算、ProjectModel=2 为沿海，旧程序沿海/内河策略分派为 YanH_PriceRule。新系统以明确领域枚举和版本配置表达，不以数字顺序或旧表结构决定模型。

**独立算术参考（不含取费、市场价，不属于 AC-14 完整黄金用例）：**

- 每标准单位：人工 0.24×62.47=14.9928；推土机 0.08×560.88=44.8704；合计 59.8632，显示两位为 59.86，与源基价行相符。
- 受控工程量 250m²：倍率 2.5；人工总量 0.6 工日、金额 37.482；推土机总量 0.2 台班、金额 112.176；全精度和 149.658，两位为 149.66。若两项分别取两位再相加，本例亦为 149.66；若误把已舍入源基价 59.86 直接乘 2.5，则得 149.65。此差异用于检验不要以展示基价反推计算值，不能仅据本例批准行业舍入路径。
- 未确定：实际项目与工程类别、相容市场价格采用、适用费率、必选调整/专业后处理、各计算阶段舍入和独立旧系统结果。不得用示例市场价或演示费率冒充真实数据；不从受保护数据包直接发布生产 seed。

### 4.2 规则接入保护

[普通子目最小闭环输入输出契约](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/业务与表关系梳理/18-普通子目最小闭环输入输出契约.md) §4.4–4.5 明确需区分基价/市场价、基价伪行、同名费用与费率、BaseNumType 分派及重算次序。实际沿海费用项.csv 中 Lr（来源 7377，基数类型 7）和 Sj（来源 7382，基数类型 8）的表达式是基数加总，说明文字才描述乘费率；Qtzj/Qygl 又出现与费率同名的代号。不能把 CSV 表达式当可直接执行的完整金额规则，也不能在所有公式外统一再乘一次费率。

首链应在专业策略/受控表达式适配层先区分金额变量、比率变量、基数选择和计算步骤，对同名及百分数转换写明确映射；费用树父项与叶子、税前/增值税和专项费用按独立证据核定，避免重复计费。尚未核定的具体规则应拒绝对应真实核价或明确仅作不出具的预览。此项由已有 OQ-03/04/16/17 继续核定，不另建未决问题台账，也不停止合成夹具、标准只读、工程保存和追踪机制开发。

## 5. 保存、计算与追踪的状态约定

### 5.1 保存的是输入，不是“当前画面看上去有金额”

页面区分本地未确认输入、保存中、已保存、保存失败/冲突。只有服务器事务提交并返回新的 inputRevision，才显示已保存。计算失败不会撤销已确认保存的输入；刷新重开通过 API 从数据库读取，不从演示 seed 或浏览器缓存假装恢复成功。

自动保存合并连续编辑，以工程修订为冲突基线；保存频率为实现参数，不在此承诺固定延迟。未收到确认的输入按现有“断网不丢已填写内容”要求在本机保留并显示未同步；恢复联网后先验证修订再提交。初期不实现离线计算或完整断网编制。更换账号不得让旧账号的本地草稿写入新用户/企业；本地恢复数据不作为服务端事实源。

### 5.2 工程输入与结果分别有状态

| 事件 | 输入状态 | 当前结果状态 |
| --- | --- | --- |
| 新工程或尚无成功运行 | 已保存或草稿 | NOT_CALCULATED |
| 修改数量、价格、费率或采用版本 | 产生新修订 | STALE；旧金额可以标注为历史，不能当当前 |
| 发起核价 | 固定已经保存的修订与依赖快照 | RUNNING |
| 对应当前修订的运行成功 | 不改写输入 | VALID，保存权威结果 |
| 规则缺项或计算失败 | 保留输入 | FAILED；保留此前历史，不覆盖为零 |
| 较早运行晚到达 | 不改写较新输入 | 可存历史，但不得发布为当前 VALID |

以上状态词为实施候选。运行状态属于各自 runId，工程当前有效性是独立投影；结果发布必须在同一受控事务中核对 inputRevision、规则/价格/费率版本与本次运行绑定值；只比较完成时间不够。对同一输入快照的重复运行优先复用或按受控运行代次更新，较旧或已失效运行的成功/失败都不得覆盖新运行状态、较新当前指针或已保存历史。具体同快照并发调度在实现前细化，至少验证旧失败晚到达的反例。历史结果能读不等于可作为当前报表来源。

### 5.3 运行快照必须足够复现

每次运行至少关联 runId、工程及输入修订、标准和规则版本、价格/费率采用版本、明确的局部覆盖、精度配置、计算组件构建标识与结果状态。冻结机制可利用不可变版本引用和必要输入快照，不要求完整事件溯源或全量追踪常驻。

按 runId 查看过程：公式标识/文本、实际代入值、来源键、规则版本、关键中间值、舍入前后值及顺序。按需重放只能使用该次冻结依赖，不使用当前数据库里已改变的价格。详细输出没有准备好时明确报告，不将重新计算的新过程展示成历史过程。

## 6. 首链 API 草案

这些是供前后端对齐的候选接口，不声称已实现。业务 API 采用 `/api/v1`；JEECG 自带登录等宿主协议通过适配层承接，不要求先重写宿主。

| 方法与路径 | 用途 | 关键响应或约束 |
| --- | --- | --- |
| GET /api/v1/projects | 项目列表和重开入口 | 按当前授权范围查询，返回项目及可访问单位工程概要；分页/筛选不突破租户或项目范围 |
| POST /api/v1/projects | 创建项目 | commandId；项目 ID、服务端确认的归属 |
| GET /api/v1/standards/configurations | 查询可采用计价配置 | 沿海预算候选、版本、可用性和适用条件；未核定或不相容组合不成为真实可计价配置 |
| POST /api/v1/projects/{projectId}/sections | 创建单位工程并采用配置 | commandId；工程 ID、inputRevision、配置版本；服务端复验适用性 |
| GET /api/v1/sections/{sectionId} | 重开工程 | 输入、已采用的标准/价格/费率（含条件、计取状态、来源或引用）、保存修订、当前结果有效性和运行入口；不读取当前最新版冒充原采用版本 |
| GET /api/v1/standards/{configId}/quotas | 按编号/名称查额 | 分页目录及版本；按获准且相容配置过滤 |
| GET /api/v1/standards/{configId}/quotas/{quotaId} | 读取定额详情 | 定额单位、计量基数、资源组成与身份、适用条件、来源和版本；不允许回写标准库 |
| POST /api/v1/sections/{sectionId}/items | 套用定额 | expectedRevision、commandId；独立 itemId、来源键、已保存新修订 |
| PATCH /api/v1/sections/{sectionId}/inputs | 原子保存一批数量/价格/费率修改 | expectedRevision、commandId；成功返回新修订 |
| POST /api/v1/sections/{sectionId}/calculations | 核价已保存输入 | expectedRevision、commandId；runId、绑定修订、状态及结果入口 |
| GET /api/v1/calculations/{runId} | 查询运行/结果 | 版本、有效性、金额或结构化失败 |
| GET /api/v1/calculations/{runId}/trace | 查询本次过程 | 公式步骤、采用值、来源及舍入依据 |

业务数值按十进制字符串传输，内部用受控十进制运算，不经 JavaScript Number 或二进制浮点中转。ID 和修订也用字符串；金额显示精度与计算精度分别处理。采用 BigDecimal/DECIMAL 的方向不等于精度、除法和舍入规则已经核定。

保存请求示例（仅协议示意，不是真实工程数据）：

```json
{
  "commandId": "demo-command-001",
  "expectedRevision": "4",
  "changes": [
    {"type": "SET_QUANTITY", "itemId": "1001", "value": "250", "unit": "m3"}
  ]
}
```

候选成功响应：`{"data":{"sectionId":"101","inputRevision":"5","calculationState":"STALE"},"requestId":"demo-request-001"}`。

候选失败响应：`{"error":{"code":"REVISION_CONFLICT","message":"工程已更新，请重新读取后处理本地修改","details":{"expectedRevision":"4","actualRevision":"5"}},"requestId":"demo-request-001"}`。

写入命令在验证身份、企业/项目归属及当前授权后，以实际租户、命令类型、作用域（创建项目用企业作用域；创建工程用项目作用域；工程内用工程作用域）、调用者和 commandId 去重：同键同内容重放第一次结果，同键不同内容返回冲突。权限已撤销的调用者不得借重放键获得历史响应。已成功命令的重试先识别既有结果，不能仅因修订已变而误判为第二次失败。不同 commandId 的两次主动套额是两个实例，不能按定额编号去重。

建议错误语义：400 表示协议/参数格式错误，401 未认证，403 已认证但无权，404 对象不存在（对外存在性披露按集中策略统一），409 修订或重试键冲突，422 数据/规则不足以计算，503 必需依赖不可用。计算失败响应可关联 failed runId 以便诊断；不能使用 HTTP 200 加模糊 500 代替明确失败协议。错误不返回凭据或堆栈。

## 7. 最小持久化与事务边界

沿用已有自主逻辑模型，首链只实现必须的关系：标准版本与条目、项目及单位工程、子目实例和原始采用、输入与覆盖、价格/费率方案引用、计算运行、冻结依赖及结果。实际表名及拆分由对应模块迁移定义，不在这里另造一套全系统 ER 图。

创建工程的配置和默认独立方案采用必须一致提交；批量输入修改原子提交并增加修订。输入保存与计算是不同事务：保存成功后可以独立重试核价，计算失败不让已保存工程消失。计算快照需要一致读取，不能一半取旧价格一半取新费率。长耗时计算不持有页面编辑事务。

首链优先采用进程内受限计算调用，不先引入消息平台。请求断开或进程退出时，运行状态必须可辨识；下一次启动将无可验证完成结果的中断运行标记失败/需重试，不能永久显示“正在计算”。相同计算命令重试返回已知运行，不重复发布当前结果。具体超时、并发数和精度范围待首链实测后记录，不编造性能阈值。

迁移是独立启动前步骤，失败则服务未就绪；不把框架“启动成功”视作迁移成功。保持可重复初始化和备份恢复步骤，不承诺任意破坏性迁移都能自动逆转。

## 8. 基本访问与协作：够用，不扩专项

使用真实登录身份，集中检查用户、企业、工程归属，覆盖当前首链的读写。权限矩阵、撤权缓存专项、角色设计器和总部复杂组合不在本轮主线。保留接口边界，便于后续替换，不让权限规则散布到公式中。

首条开发验证可以先由一名编制者操作；工程保存仍需要修订冲突检查。多人内部试用前按已确认的单位工程独占编辑补齐占用及释放，不据此宣称目前已支持多人安全并行。不以简化试用为由开放其他企业数据。

## 9. 验收用例及证据层次

下表是未来应运行的验收，不是本轮测试结果。AC-01—AC-13 为首链功能/数据行为，AC-14 为真实业务正确性，AC-15 为运行可重复性。未核定真实样例不阻止机制代码开发，但 AC-14 不能因此记为通过。

| ID | 操作 | 可观察结果 |
| --- | --- | --- |
| AC-01 | 登录后创建空沿海预算工程，退出页面并重开 | 数据来自真实数据库，工程/配置版本和归属一致 |
| AC-02 | 同一定额主动套两次，分别输入数量 | itemId 不同，改一条数量不串改另一条 |
| AC-03 | 采用数量、基数和资源单价，执行计算 | 资源耗量、资源金额、子目及单位工程汇总逐层对应 |
| AC-04 | 修改工程量或工程内价格 | 旧结果立即失效；重算按新输入，新结果对应新修订 |
| AC-05 | 采用费率，分别设零与不计取 | 数值零与不计取语义区分，基数/结果可查 |
| AC-06 | 制造缺耗量、缺价或缺率 | 输入可以保留；核价明确定位缺项，不静默补零 |
| AC-07 | 保存后模拟计算失败，再重开 | 输入仍在，失败不覆盖上一成功历史 |
| AC-08 | 查询历史 runId 后修改当前价格 | 历史结果与过程不被新价格改写 |
| AC-09 | 相同 commandId 重试创建项目/工程、保存、套额与发起核价；再用新 commandId 主动套额 | 重试不重复创建或执行；同键不同内容冲突；新套额新增独立实例 |
| AC-10 | 携带过期 expectedRevision 保存 | 409；本地修改可恢复，不静默覆盖服务器 |
| AC-11 | 控制新旧运行先后，使旧输入的成功或失败晚到达；验证同快照重试 | 旧运行不覆盖当前有效结果或新运行状态；历史运行仍可独立读取 |
| AC-12 | 保存请求中断/断网并恢复 | 未确认输入保留；重连校验修订后继续，不假显示已保存 |
| AC-13 | 未登录、错误企业、同企业无权项目访问；分别尝试列表、创建/套额/保存、读取运行与追踪、撤权后重放命令 | 明确拒绝或从列表排除，无越权响应和读写副作用；不扩成完整权限专项 |
| AC-14 | 使用经核定的真实沿海数据和独立期望 | 工程量、耗量、价格、基数、费率、舍入与结果分别核对 |
| AC-15 | 干净检出、迁移、启动，断开/恢复必需依赖并停止 | 操作可复现；live/ready 语义准确，失败有实际记录 |

AC-01 同时验证工程列表和可用配置查询、定额详情来源可读；AC-03 增加 §4.1 实际标准参考的独立基价核对以及基价伪行不重复计费，但此项不替代 AC-14。所有新增/细化用例仍 NOT_RUN。证据绑定实际代码 SHA、标准版本、输入、预期来源、命令/操作及观察值。后端集成测试不能代替页面操作证明，前端模拟数据也不能代替数据库或算法证明。正式验证命令由实际构建脚本产生；本轮没有代码骨架，不编造已经存在的 `mvn` profile 或 `npm` script。

## 10. 受控算术样例（仅开发机制，不是沿海定额）

为使首链有独立、可手工核对的数值例子，定义 `SYNTH-ARITH-001`。所有资源及费率均为人为设定；10% 不是行业费率。此样例不属于公共标准包、不进入真实工程、不算作 AC-14。

输入：工程量 250 m³；定额基数 100 m³；每基数人工耗量 0.4、单价 100；材料耗量 2、单价 30；船机耗量 0.2、单价 200。仅为演示设置费用项 FEE-DEMO，按三项资源金额之和的 10% 计取；最终金额按两位小数、HALF_UP 展示。本例无需要猜测的中间舍入；该精度不得外推成实际规范。

独立推导：倍率 250÷100=2.5；人工 0.4×2.5×100=100；材料 2×2.5×30=150；船机 0.2×2.5×200=100；资源合计 350；演示费用 35；总额 **385.00**。在其他输入不变时材料单价改为 32：资源合计 360、演示费用 36、总额 **396.00**。以原单价重置后，数量改为 500：资源合计 700、费用 70、总额 **770.00**。费用率为零或明确不计时金额均为 350.00，但采用记录不同。

这些常量是测试期望，不从待实现计算内核生成。配套 JSON 和独立算术检查脚本用于检查文档例子自身一致性；脚本通过不能写成生产内核已通过。

## 11. 实施出口与仍未完成的事项

从已有原型与逻辑模型出发，先建立可重复启动的最小宿主及必要数据迁移；以 §6 的 API 接通 §1 的业务操作，再用 §9 的用例验证。无需先实现全部后台页面或全量标准数据管理。首链机制联通后接预览与真实 Excel，再扩换算、汇总、二三部分费用及概算/估算差异；这是开发顺序，不是承诺本次一次完成全部功能。

本轮新增的是实施草稿和蓝图清单，尚无业务代码、数据库迁移或页面运行结果。已定位首个沿海标准数据参考并补齐首链候选读取接口、状态/幂等边界及相关验收（§4.1–4.2、§6、§9）。实际组件锁定、真实工程与全部费率/市场价/规则的独立期望、独立冷评审（当前渠道不支持，NOT_RUN）及第一轮运行验收仍未完成；D-041 已批准开发交接。2026-12-05 原生 MVP 契约校验（含实际 architecture.md 与 prototype-baseline.json）PASS；原生整套蓝图及稳定 ID 检查 PASS，升级至固定主干 b7b1f6fb 后原生架构门禁 PASS（13 项）。详见[蓝图审计记录](evidence/blueprint-audit-20261205.md)。清单按 D-041 已为 READY，仅开发准入；不能据机械校验及开发批准把 dev-mvp 实施或内部试用放行写为全部完成。

## 12. 固定来源索引

- `wcp-service@0416bed`：产品简报 §4.1、功能地图 §5、PRD FR-14、架构 AD-001/004/007—013。
- 同版本 `docs/architecture/wcp/evidence/jeecg-backend-poc.md` 与 `jeecg-host-replay-20261204.md`：限定宿主试验，不外推生产验收。
- `wcp-docs@d2907c85`：`业务与表关系梳理/19-计算验收样例与黄金数据目录.md`，区分受控算术、真实保存和黄金样例。
- `lingmiao-marketplace@bd00c65f`：`plugins/lingmiao-ai-bridge/skills/dev-mvp/SKILL.md`、`references/contract-example.md`；`dev-blueprint/SKILL.md` 与 `references/validation-commands.md`。


## 13. MVP-01 工程基座实施起点（2026-12-05）

开发实施分支 `impl/mvp-01-foundation` 从 main `c3583e426b5665a5ee5bec33d7683c7d668595f3` 建立。D-041、AD-002 PROPOSED、原始 stable ID 与所有业务门禁不变。本节记录实施进度，不另建任务台账。

实际读取固定 Harness `b7b1f6fb743d6cfbe3339b5046d402001e2c9663` 的 dev-mvp/SKILL.md、foundation-execution、architecture-profile，并核对四个 PoC 的 HEAD、构建文件及 main 中历史回放报告。实验分支未整体合并。

| PoC / 固定 HEAD | 已观察的依赖与历史证据 | 本次实施边界 |
| --- | --- | --- |
| jeecg-backend e4f70006bd61acf2390ee640586fa8595e07d4dc | JEECG v3.9.6 upstream 49c29032e18df784f1a75123d90647bc8f74cedb，历史父 POM 核查 Spring Boot 4.1.0 / MyBatis-Plus 3.5.16 / Shiro 3.0.0 / Connector/J 8.0.27；实际 JDK21，Maven -Pdocker；MySQL 8.4、Redis 7.4 浮动标签。CI 47206944146 31 项合成 HTTP 断言通过 | 不复制实验账号、表及逐入口授权；候选宿主采用固定上游检出和独立 WCP 源码适配；后续核对实际依赖树、精确工具链和许可 |
| expression-engines a42599c5acb858edcd291eac0f9e93ba32a39a69 | com.alibaba:qlexpress4:4.1.4（实际 POM）；CI 47116006356 局部回放通过；精度/沙箱仍待核 | 纯 Java BigDecimal 内核先建独立编译边界；QLExpress 只在受控适配器接入时引入，不开放任意表达式 |
| mysql-data-model 1a1a60428c01bf84ddc171f22a98fcaaedc65d0f | CI 47130063107 历史 MySQL 8.4.13，39/39 约束、7/7 对比；tag mysql:8.4 非固定摘要 | MySQL 8.4.13 候选开发补丁，正式镜像摘要、迁移、实际工程授权仍未验；不复制试验全库 |
| professional-grids f5ee657e7b9ad802730cee37956d79ec87931edd | React/react-dom 19.1.1、Vite 7.1.2、TS 5.9.2、VTable/editors 1.26.8；CI 47121894967 历史双方 16/16；npm install 未提交传递 lock | 先建立无专业表格的最小入口，VTable 在实际表格接入时锁定，不引入 AG Grid Enterprise |

历史许可信息：JEECG 根仓库 Apache-2.0、QLExpress Apache-2.0、VTable MIT；AG Grid Enterprise 商业备选不引入。此为已存证据，不是对全部传递依赖、商用授权、MySQL/Redis 镜像或可分发包的本次许可批准。JEECG Online/AI/BI 等仍可能在 classpath，禁止开放非必要入口；实际裁剪、安全、外部调用及依赖树单独待验。

当前执行渠道：GitHub 连接器可读写分支；本地 OpenJDK 21.0.12.1、Node 22.16.0、npm 10.9.2 可用，未发现 Maven、Docker，registry.npmjs.org DNS 解析失败；不能声称本地完整宿主构建或生成 npm 传递锁。先提交可独立执行的纯 Java 基座边界与受控算术机制测试，宿主及前端依赖锁和 CI 验证未闭合时保留 Draft，不进入业务 feature/dev-verify 放行。主干和原批准决策不改写。

最小模块安排：`backend/calculation-core` 独立纯 Java，不引入 HTTP、ORM、JEECG 或第三方脚本执行依赖；后续 `backend/host` 按固定上游宿主适配接入；`frontend` 只在 lockfile 与精确类型检查依赖落地后标为可重复构建。工程编制与标准/计算应用模块随首条真实持久化操作建立，不先建空模块。公开接口和探针仍遵循本契约；不可用依赖必须返回 ready 503，live 不依赖 DB。不得以当前未实现的探针或空页面代替首链。

门禁：历史原生机械校验 PASS；本次计划更新后的原生校验 NOT_RUN，独立冷评审 NOT_RUN。宿主构建、数据库迁移、真实登录、租户隔离、HTTP 读写、健康故障回放、浏览器和 AC-01—AC-15 本次均 NOT_RUN，不能继承历史 PoC 的 PASS。实际提交与 CI 结果在 PR 和本节后续追加，不另造生产放行状态。


## 14. MVP-01 构建闭合及候选宿主运行回放（2026-12-05）

### 已完成的基础构建

固定实施 SHA `a2cb4828d2f0361dce596e390cc85f0a8929c001`，[CI 47472482600](https://github.com/ripotala2024/wcp-service/actions/runs/47472482600) 三个 job completed/success；本次重新读取 job 日志与状态，不将早期未完成记录当作当前结论。

- core job 145524106828：Temurin 21.0.13.1，javac --release 17，10 项合成断言 PASS，jdeps main -> java.base。非完整计价内核或 AC-14。
- host job 145524106389：Temurin 21.0.13.1，Maven 3.10.2，BUILD SUCCESS；固定上游构建并检查 WCP 控制器与配置已打包；上游单测跳过。仍非运行证据。
- frontend job 145524106589：Node 22.16.0/npm 10.9.2，真实 npm ci、tsc --noEmit、vite build、已提交 lock 校验 PASS。lock SHA-256 1fe3e28a939b1f61c7122aa378b9fd1790a65e30e8c190cf476e99230deb5d7f。React 19.1.1 / TypeScript 5.9.2 / Vite 7.1.2；实际解析锁 71 个非根包记录。
- 早期 CI 47472340635 的浅克隆 git diff 检查失败、47472365757/47472417128 的未提交 lock 门禁失败保留。修复提交 4ad5782 与 a2cb482；最终复测通过，不降低门禁。

### 本轮增量

新增 `backend/host/migrations/V001__project.sql`、`migrate-dev.sh`、`start-dev.sh`、`verify-dev-runtime.sh`。V001 仅建 MOD-02 最小项目关系及归属索引，不写真实数据，不代表完整逻辑模型。独立迁移记录 SHA-256，重复执行核对摘要和必要列；单操作者 disposable DB；MySQL DDL 部分提交事故需核查/恢复，不自动掩盖。候选开发镜像固定为历史 PoC 实际摘要：MySQL `mysql:8.4@sha256:dda33f32f0a2dce4cdbf3ffc3ea4db2a99d8f3fa4f22ad41986995f5b9fa46e5`、Redis `redis:7.4@sha256:6b645a37f49b0546582468706b32e71a8b7fbb5ba4583d0f9e27a8004716b738`。JDK/Maven 实测版本不等同所有传递依赖已冻结；许可与安全门禁保留。

探针启用 wcp-foundation profile。/jeecg-boot/health/live 不依赖 DB；ready 依次检查数据库、V001 迁移、Redis，并在尚无第一条认证业务闭环时拒绝 503 FOUNDATION_INCOMPLETE。缺迁移、数据库/Redis 不可用的诊断分别为 MIGRATION_REQUIRED、MYSQL_UNAVAILABLE、REDIS_UNAVAILABLE。外部 /health/live、/health/ready 的 context 路径映射与默认拒绝入口仍待实现。尚无真实认证/授权项目接口，不能先令 ready 返回 200。

复现命令及限制见 [候选宿主 README](../../../backend/host/README.md)，实际运行由 `.github/workflows/mvp-01-foundation.yml` 触发，首轮运行候选 SHA `0c52a4b46641a6725baec9495ba29182c53a0ccf`，[CI 47473077152](https://github.com/ripotala2024/wcp-service/actions/runs/47473077152) 发起，记录时 core/frontend PASS、宿主 runtime 尚未完成，不能提前记为 PASS。后续原始日志与复测结果按实际 SHA 追加。

未闭合：真实认证、集中租户/项目授权、幂等创建/读取、完整健康 readiness 200、默认拒绝入口、业务持久化、独立内核接线、浏览器及首链 AC-01—AC-15 整体验收；原生 MVP 契约复验和独立冷评审 NOT_RUN。AD-002 不变，不复制真实工程或受保护标准包。当前仍处于 dev-mvp，不进入 dev-verify 或 feature 放行。


### 本轮实际运行结果

SHA `0c52a4b46641a6725baec9495ba29182c53a0ccf` 的 [CI 47473077152](https://github.com/ripotala2024/wcp-service/actions/runs/47473077152) 三 job completed/success。宿主 job 145526039073 原始日志已读取：03:25:34Z Maven BUILD SUCCESS；实际 MySQL 8.4.13、Redis 7.4.12；03:26:22Z live 200 UP、ready 503 MIGRATION_REQUIRED；03:26:23Z V001 applied / already applied（SHA-256 a038a826b3409b48378a85d871253ff1b4c730d24c16e49ae90d0a97230e7448），重复迁移及空项目表检查 PASS。迁移后重新启动，ready 503 FOUNDATION_INCOMPLETE；停止 MySQL 时 live 200、ready 503 MYSQL_UNAVAILABLE，恢复后 FOUNDATION_INCOMPLETE；停止 Redis 时 live 200、ready 503 REDIS_UNAVAILABLE，恢复后 FOUNDATION_INCOMPLETE；03:27:01Z STOP_CONFIRMED PASS / LIMITED_RUNTIME_PASS。此为有限运行门禁证据，不宣称 AC-15 整体 PASS 或 readiness 200。

随后 75ed305、22d8c29 分别限制清理为本次新建容器及拒绝对无 disposable 标签容器执行 root 迁移。它们的复测 [push 47473259136](https://github.com/ripotala2024/wcp-service/actions/runs/47473259136)、[PR 47473298413](https://github.com/ripotala2024/wcp-service/actions/runs/47473298413) 在记录时 core/frontend PASS、候选宿主运行尚未结束，不能把旧 SHA 的 PASS 直接外推。Draft [PR #2](https://github.com/ripotala2024/wcp-service/pull/2) 已创建，未合并；主干仍为 c3583e4。下一步关闭复测后，推进真实身份、集中授权、MOD-02 项目端口与幂等创建/读取；不增加空脚手架。


## 15. MVP-01 首个项目写读增量（2026-12-05）

上一轮安全护栏 SHA `22d8c2908dc1baa95c7d543d6a7ea8de51462dfa` 的 [CI 47473259136](https://github.com/ripotala2024/wcp-service/actions/runs/47473259136) 三 job completed/success；原始宿主日志 03:29:41Z STOP_CONFIRMED PASS/LIMITED_RUNTIME_PASS。继承的是该固定 SHA 的运行证据，不外推新增业务。

本轮按 MOD-02 最小项目闭环实施，不是 AC-01 的完整沿海预算单位工程。V001 不改写；V002 新增显式 `wcp_project_grant` 与 `wcp_project_create_receipt`，复合外键约束企业和项目，迁移脚本顺序处理并检查两个版本。项目领域类型纯 Java，应用服务经 ProjectAccess/ProjectStore 端口，JEECG 与 JdbcTemplate 留在宿主适配。固定上游编译期租户开关按 PoC 打开，应用仍以 Shiro 已验证身份、请求租户选择、数据库有效成员、租户内角色权限、项目授权共同判定，不信任 body/query 或全局 admin。创建项目及创建者授权、幂等回执同事务；(tenant,user,commandId) 唯一键与锁定读串行化竞争请求。重试必须重新授权，同键不同规范化名称 409；当前项目仅创建不可编辑，后续增加编辑时须冻结首次响应、补齐命令完整规范化及撤权并发验证。MySQL 无原生 RLS，复合外键防误关联不是所有读写的授权替代。

API 候选细化（本阶段不变更上级批准契约）：

- `POST /api/v1/projects` body 严格仅 `{"commandId":"demo-1","name":"合成项目"}`，commandId 为 1–80 ASCII 字母数字下划线/短横线；名称非空且最多 200 Unicode 码点、拒绝控制字符、去首尾空白。成功 HTTP 200，data 为 id、tenantId、name、stage=BUDGET、revision="0"、status=DRAFT 的字符串对象，requestId 为 UUID。重试返回同项目。创建项目本身不采用实际计价配置或建立工程。
- `GET /api/v1/projects` 无查询参数，返回当前已授权项目 data 数组，初期最多 100 条、按更新时间及 ID 排序。分页/筛选及工程概要随后补充。两接口要求 X-Access-Token、X-Tenant-Id；后者仅是待验证选择，不是租户授权。前置 Shiro 拒绝暂保留宿主 401 协议，WCP 控制器拒绝为 400/401/403/409/503 + error.code/requestId；完整错误消息及上游统一 envelope 待细化。
- `backend/host/test/nginx.conf` 提供 loopback 验证入口映射 /health/live、/health/ready、/api/v1/projects 和验证码/登录；默认拒绝其它路径。未提供生产 TLS 或全量安全验收。
- `frontend` 最小登录、CAPTCHA、项目列表、创建/重试 UI 和开发代理，令牌仅驻内存；无原型视觉验收、持久会话或离线草稿。按真实 API 联调，不用模拟列表代替数据库。

测试入口 `backend/host/verify-dev-runtime.sh` 在一次性 DB 中运行 V001/V002、以从实际宿主 JAR 提取的类路径编译独立 `test/SeedProjects.java`，合成账号仅在临时库生成，fixture 不打包；通过真实登录和边缘入口运行 `test/project-smoke.py`，覆盖无/坏 token、缺失/错误租户、body/query 篡改、只读角色、同企业未授权项目、创建/重复/冲突及并发同命令、两个企业相同命令键隔离、持久化数量与未开放路径。测试用 CAPTCHA 从专用临时 Redis 读取，不用于真实环境。当前 readiness 仍 fail-closed 503 FOUNDATION_INCOMPLETE，必须在受控首链写读及运行复测获得实际通过证据后才调整，不能用新代码存在替代验收。

实现候选代码 SHA `d662ef484a6e58ddd832bb9ad430705be2e62a15`，[push 47473927035](https://github.com/ripotala2024/wcp-service/actions/runs/47473927035) / [PR 47473928549](https://github.com/ripotala2024/wcp-service/actions/runs/47473928549) 已触发，记录时未结束，所有本轮新增运行断言 NOT_RUN/待结果。旧 CI 仍保留，工作流新增同 ref 并发取消避免重复构建过时提交。AD-002、D-041 不变；未引入真实工程/定额包、未采购商业组件。未完成：本轮实测、浏览器操作、登录过期/撤权和生产信任、全链健康 readiness 200、单位工程/标准配置/计算/历史追踪、完整 AC-01—15、原生契约复验、独立冷评审与许可生产门禁。Draft PR #2 不合并。


## 16. 项目写读实测闭合与扩展验收（2026-12-05）

已实际读取 `d662ef484a6e58ddd832bb9ad430705be2e62a15` 的 [push CI 47473927035](https://github.com/ripotala2024/wcp-service/actions/runs/47473927035) / job 145528848510，以及 `4fff631b8c83e50d657d46ff7d6f7fd9677c9639` 的 [PR CI 47474017473](https://github.com/ripotala2024/wcp-service/actions/runs/47474017473) / job 145529160012，均为三个 job completed/success；两轮宿主原始日志各明确输出 WCP-PROJECT TOTAL 38 assertions、PERSISTED_COUNTS_AND_DENIED_NO_SIDE_EFFECT PASS 和 STOP_CONFIRMED PASS。旧的 cancelled PR run 47473928549 不作为证据。真实 MySQL 8.4.13；V002 SHA-256 9c960e5f704cb6db1265df28847402d939110e834820a0d47816957a4b5e3d59；V001/V002 首次与重复执行通过。

实际观察：
- 4 个合成账号验证码及真实 JEECG 登录通过；无/坏 token HTTP 401，缺租户 403、异租户 401、query/body 篡改 400、只读创建 403、无效名称 400。
- 企业 A/B 各自创建 200；相同命令及并发命令同一项目，同键异内容 409，企业 B 使用相同键创建另一项目；两个企业只读取有权项目，同企业无显式项目授权及只读未授权成员列表为空。
- 四个未开放入口 403；项目/授权/创建回执真实数据库数量均为 3；MySQL 与 Redis 中断恢复、live 独立及正常停止通过。ready 正常依赖下仍 503 FOUNDATION_INCOMPLETE。
- 两轮 Maven BUILD SUCCESS，但日志有 xkcoding-nexus 证书过期、jvnet-nexus-releases 证书链异常的元数据下载 WARNING；不禁用 TLS 校验，不把本次可构建视为供应链完全冻结。后续审计依赖仓库、完整许可和版本。

本轮在已通过的项目 API 上补充撤销项目 grant、角色 create 权限、租户成员后重放拒绝，以及移除真实 JEECG token 的服务端 Redis 会话键后访问拒绝。后者验证服务端会话失效，不是完整 JWT 时钟到期或撤权缓存专项。测试只改变一次性合成数据，恢复授权后继续；不得用于真实系统。新增真实 Chromium 脚本 `backend/host/test/browser-smoke.mjs`，覆盖真实页面验证码及登录、实际列表、创建、重新加载后重新登录并读取项目、浏览器存储无持久会话、同企业未授权/异企业项目不可见，最后验证真实数据库项目/授权/回执数量各 4。浏览器测试工具 Playwright 1.56.1 单独临时安装，不进入应用依赖锁；测试工具自身传递锁尚未固定，不宣称全供应链可重复。测试通过 Vite dev 与本地受限入口，非生产构建部署或原型视觉验收。

新增测试代码 SHA `0f0a8670c24da06f080029b5533b151b05f899e6`，[push CI 47474461778](https://github.com/ripotala2024/wcp-service/actions/runs/47474461778)、[PR CI 47474466569](https://github.com/ripotala2024/wcp-service/actions/runs/47474466569) 已发起；此时尚未取得最终结果，新增撤权、失效及浏览器断言不可继承旧 38 项 PASS。保留 Draft PR #2。未开始单位工程及计价配置实现，以不在新增验收未闭合时进一步扩功能。下一有效动作：核验新增运行，必要时按 dev-debug 修复；随后沿 MOD-01/02 契约建立真实沿海预算单位工程与明确的 synthetic/reference_only 计价配置，不能将未核定规则启用为实际可计价。AC-01—15 完整验收、ready 200、真实行业规则、原生契约复验、独立冷评审及生产许可仍未放行。


## 17. 扩展验收首次失败与最小修复（2026-12-05）

[PR CI 47474569643](https://github.com/ripotala2024/wcp-service/actions/runs/47474569643) / job 145530893101，固定 SHA `3d472c388574e65196cff4cc5f672bc1926710c3`：core、frontend success，候选宿主 BUILD SUCCESS，Chromium 141.0.7390.37 / Playwright build v1194 安装成功；runtime failure。03:43:10Z 日志明确出现 MySQL ERROR 2002 socket 不可用、WCP-RUNTIME MYSQL 为空，随后 SQL 初始化失败；未进入新增 HTTP、撤权、浏览器断言。先前 38 项通过证据仍有效，不外推本轮。

根因判断：旧 wait_mysql 使用容器内部默认 Unix socket 的 root SELECT 1，可能在官方 MySQL 镜像的临时初始化服务阶段提前成功，随后该服务停止并切换正式 TCP 实例。日志与该启动竞态一致；不是已证明的数据库业务逻辑故障。最小修复 `37839b77e086d7e8d0046e661c9d690be43ec711`：以真实应用账号、目标数据库、TCP 127.0.0.1 及显式连接超时进行等待，只有成功且值为 1 才返回；实际版本查询失败直接终止，固定断言 8.4.13。未改产品或业务断言，不放宽 CI。下一步重跑同一 HTTP/浏览器脚本，按真实结果记录。尚未形成完整 dev-debug/v2 原生机械回执；不宣称所有 Harness 诊断门禁已通过。

## 18. 扩展运行复测与 Bash 语法门禁（2026-12-05）

实际读取 [push CI 47475053577](https://github.com/ripotala2024/wcp-service/actions/runs/47475053577) job 145532404218 与 [PR CI 47475323823](https://github.com/ripotala2024/wcp-service/actions/runs/47475323823) job 145533307284（HEAD `4173820353564b3b01cbdb67a71c22cd127867c4`）。两次候选宿主构建成功，MySQL 8.4.13、V001/V002 首次及重复迁移、45 项真实 HTTP（含项目 grant、角色 create 权限、企业成员撤销和服务端会话失效）、项目/授权/回执计数各 3、10 项真实 Chromium 浏览器断言均通过。随后两次均在 verify-dev-runtime.sh 第 142 行 Bash 语法错误（unexpected token '('，exit 2）停止；不得声称浏览器最终数据库计数标记、后续依赖中断恢复或正常停止门禁已通过。旧 PR CI 47475081541 的 core 在十项合成断言通过后失败，宿主取消；最新 HEAD core/frontend 已通过。MySQL 初始化竞态在两次实际复测未再出现，不外推所有启动场景。

本次修复针对明确的单行语法错误，采用 quick 诊断（非业务、权限或数据库行为变更）。本地最小复现：把原第 142 行原样送入 bash -n，实际 exit 2、unexpected token '('；假设 H-01 为命令替换内部错误使用反斜线转义双引号，使 SQL 括号暴露为 shell 语法。仅去除 SQL 两侧反斜线后同一 bash -n exit 0；通过本地临时 shell mysql 函数验证收到恰好三个参数、第三个为完整原 SQL 且返回 1，断言 exit 0（仅参数边界探针，不是 DB 证据）。保留原查询、期望值和所有后续运行断言。CI core 增加 bash -n backend/host/verify-dev-runtime.sh 前置语法回归门禁，防止昂贵宿主构建后才暴露同类错误；不改依赖、业务逻辑、验收期望或已批准决策。全脚本及真实运行候选复测由新提交 CI 执行，当前 NOT_RUN；完整 dev-debug/v2 机械回执、原生 MVP 契约复验、独立冷评审仍未完成。Draft PR #2 保留；ready 仍 503 FOUNDATION_INCOMPLETE；本轮不先开始单位工程、计价配置或标准计算功能，待扩展运行门禁实际通过再继续同一 MVP 首链。

## 19. 扩展运行通过及沿海预算单位工程增量（2026-12-05）

固定候选 `c726afc82ede283ee5b95f9c71f84f2cd8f5500f` 的 [push CI 47481457010](https://github.com/ripotala2024/wcp-service/actions/runs/47481457010) / job 145553162915 与 [PR CI 47481460588](https://github.com/ripotala2024/wcp-service/actions/runs/47481460588) / job 145553174557 均三个 job completed/success。实际读取原始宿主日志：MySQL 8.4.13、V001/V002 初次及重复迁移、45 项 HTTP、10 项 Chromium、WCP-BROWSER DATABASE_COUNT PASS、MySQL/Redis 停止与恢复、STOP_CONFIRMED PASS、LIMITED_RUNTIME_PASS（05:04:53Z / 05:05:02Z）。扩展运行门禁闭合；完整首链、readiness 200、生产放行仍未通过。

本轮实施 SLICE-01 的 MOD-01/02 增量：V003 仅增加受控开发配置版本、单位工程、独立价格/费率初始空版本及创建回执。配置目录仅在 wcp-foundation 开发 profile 下对经认证且有项目读取权限的成员开放，两个固定研发候选均不可实际核价；SYNTH-COASTAL-BUDGET-01 可采用为草稿，REF-COASTAL-BUDGET-01 仅定位 §4.1 固定来源、不允许采用或计算。合成配置的 quota/resource/rule 版本字符串仅是后续合成数据接入的固定标识，不宣称实际定额或计算组件已装载。未写入真实工程、市场价或行业费率。目录只读，无发布管理、企业私有标准授权或生产发布能力。

API 候选细化：GET /api/v1/standards/configurations；POST /api/v1/projects/{projectId}/sections 严格 body commandId/name/configurationId；GET 同路径列出授权项目单位工程（最多 100）；GET /api/v1/sections/{sectionId} 重开。所有租户来源经既有 ProjectAccess，读/写分别复用既有项目 read/create 权限，再检查项目 grant；无授权/不存在统一 403，配置不可采用 422，同作用域同命令异内容 409。项目行与 grant 锁定后读取回执，以项目为作用域串行化创建；工程、空价率版本、回执同事务，重放返回初始结果；复合 FK 约束同租户项目及工程。初始 price/rate 版本固定 revision=1 且 EMPTY，不是合法零；后续输入保存前必须增加显式当前采用指针和实际价率数据，不以最新版本隐式替代。工程初始 inputRevision="0"、DRAFT、NOT_CALCULATED。健康检查增加 V003，仍 503 FOUNDATION_INCOMPLETE。

测试：原 45 项 HTTP 与浏览器保持；新增真实 API 断言覆盖配置目录只读、reference_only/未知拒绝、工程创建/重开、同键重放/冲突/并发、独立空版本、同/跨企业拒绝、撤权重放拒绝以及数据库真实行数。新候选尚未构建或运行，全部新增断言 NOT_RUN。原有通过仅归属 c726afc。项目列表内工程概要、浏览器单位工程交互、标准定额与资源实际读取、套额、输入保存及 BigDecimal 核价仍待实现；无 AC-01 整体 PASS，不启用 readiness 200。保持 Draft、D-041/AD-002 不变。完整 dev-debug/v2 回执、MVP 原生契约复验、独立冷评审及生产许可仍未通过。

## 20. 单位工程实测及合成标准/独立套额增量（2026-12-05）

固定候选 `994c6f4cc0151611736532b14d66a36b05e7a179` 的 [push CI 47482399186](https://github.com/ripotala2024/wcp-service/actions/runs/47482399186) job 145556152256 与 [PR CI 47482403334](https://github.com/ripotala2024/wcp-service/actions/runs/47482403334) job 145556165840 均三个 job success；原始日志各确认 V003 首次/重复迁移（SHA-256 2782ebe1ba601d775514fce0871b4608db813073e6e8e6caf27172b7e91b6d84），45 项项目 HTTP、33 项单位工程 HTTP、工程持久化及拒绝无副作用、10 项原项目 Chromium、浏览器 DB 计数、STOP_CONFIRMED 和 LIMITED_RUNTIME_PASS。仅后端单位工程验收，AC-01 页面部分未完成。

本轮 V004 按 §10 SYNTH-ARITH-001 新增合成定额、三条资源、消耗关联及独立工程子目、套额命令回执。保留 V001—V003；不复制真实定额、价格或费率。资源类型和单位 day/unit/shift 是合成夹具显示标签，不是行业核定。定额、资源通过确切 profile_version_id 组合外键关联；当前单一合成配置的固定 quota/resource 版本为研发子集，并非完整标准包发布系统。reference_only 仍不可采用或查取未装载标准，calculationAllowed 仍 false。公共读取无写接口，仅在开发 profile 及现有项目读取权限下开放。

API：GET /api/v1/standards/{configId}/quotas（可选 q 字面包含搜索，最多 100）；GET /api/v1/standards/{configId}/quotas/{quotaId} 返回标准基数、单位、资源耗量/基价、版本和来源；GET /api/v1/sections/{sectionId}/items（最多 100）；POST 同路径严格 commandId/expectedRevision/quotaId。工程及 grant 锁定、回执优先、修订 CAS、独立 UUID item、写入与回执同事务；同键同请求即使修订前进仍返回原响应，同键异请求 409，旧修订的新命令 409。仅采用原始不可变标准引用，未填写 quantity 为 NULL，不预填零或自动计算；资源实例身份、数量/价率覆盖及当前方案指针随下一次输入保存接入。工程读取现阶段通过独立 items 列表组合，不宣称完整造价书页面已实现。复用 ProjectAccess 与 grant，拒绝跨企业、同企业无授权、撤权重放；边缘白名单新增精确路径。健康检查 V004，ready 保持 503 FOUNDATION_INCOMPLETE。

新增真实 HTTP 断言：合成标准查询/版本/资源值、参考配置拒绝、重复主动套额不同实例、同命令并发与历史重放、修订冲突、空数量、授权、撤权及数据库数量。原项目、工程、浏览器断言保留；工程初始数量断言调整为一条未修改 A 工程及一条 revision=3 工程，反映真实套额写入。新候选 CI 未运行完成，新增断言 NOT_RUN；不宣称 AC-02/03/09/13 整体通过。下一步验证新增候选，接入数量/价格/费率原子保存及纯 BigDecimal 核价，后续补浏览器首链和历史追踪。D-041、AD-002、Draft 状态不变；完整原生机械回执、冷评审、生产许可未放行。

## 21. 标准套额实测及工程输入原子保存增量（2026-12-05）

固定候选 `000be668eaeeaf0f4004cbf138588c224fe7f17d` [push CI 47484907987](https://github.com/ripotala2024/wcp-service/actions/runs/47484907987) job 145564197022、[PR CI 47484913383](https://github.com/ripotala2024/wcp-service/actions/runs/47484913383) job 145564213762 均三个 job success；原始日志各确认 V004 首次/重复迁移（SHA-256 c87cfed7d0f67bcca0ef835245391cc5626f53e7ec1eac01a146c888158b2da0），45 项项目 HTTP、33 项单位工程 HTTP、35 项定额/套额 HTTP、10 项原项目 Chromium、真实持久化和拒绝无副作用、STOP_CONFIRMED 与 LIMITED_RUNTIME_PASS。完整首链未完成。

本轮 V005 不改旧迁移。新增独立资源实例（按同工程、同子目、标准消耗行引用，既有子目回填；新套额同事务创建）、显式价率采用指针、不可变工程价格与费率版本输入、原子保存回执。初始空版本不等于标准基价；价格由用户显式采用/覆盖，未采用为 NULL，标准基价只读。费率仅支持合成 FEE-DEMO，ENABLED 以 0—1 十进制比例输入，DISABLED 无数值，MISSING 无记录，合法零单独保留。输入保存不启用行业核价。价格修改复制旧版本快照到新版本，费率修改产生独立新版本，数量单独保存到子目；当前指针同事务更新。历史创建回执仍返回初始价率版本。当前数据量小，复制价率快照为可逆研发实现，未验证大规模工程性能。

新增 GET /api/v1/sections/{sectionId}/inputs，返回当前修订、精确价率版本、资源实例及其标准/采用价格和费率状态；PATCH 同路径严格 commandId/expectedRevision/changes，支持 SET_QUANTITY（itemId/unit/value）、SET_PRICE（resourceInstanceId/value）、SET_RATE（feeCode/state/value）；数量/价格可显式 null 清除，最多 100 项互异目标，十进制字符串最多 16 位整数、8 位小数，禁止浮点数、负数、超精度和单位错配。此精度仅研发存储界限，不是行业舍入规范。批次规范化排序及十进制标准化后 SHA-256 幂等指纹；先锁工程与授权、先检查回执再检查修订、校验所有目标后原子保存，成功增加一次修订；当前未计算状态保持 NOT_CALCULATED，否则 STALE。跨工程目标无有效引用而拒绝，跨租户/无授权/撤权拒绝读取或重放。未实现浏览器断网草稿、独占编辑、多费率规则或通用管理界面。

新增真实 HTTP 与 DB 断言：独立资源、缺值与零、批量保存、非法目标原子拒绝、版本指针及历史回执、价率复制、并发重放、权限。保留前轮 HTTP/浏览器断言，调整最终持久化数量预期与本轮真实写入一致。新候选未实测，新增断言 NOT_RUN；仍 503 FOUNDATION_INCOMPLETE。下一步核验 CI 后接入纯 BigDecimal 合成核价、运行冻结与追踪，再完成真实浏览器首链；不把合成结果当 AC-14 行业金标。D-041、AD-002、Draft、Harness 固定版本不变；原生机械复验、完整 dev-debug/v2 回执、独立冷评审、生产信任/许可未闭合。

## 22. 输入保存实测及合成核价/历史追踪增量（2026-12-05）

固定候选 `0b5adc8eef321408c39a6681d4eb91f25f7df96f` 的 [push CI 47486162140](https://github.com/ripotala2024/wcp-service/actions/runs/47486162140) job 145568185527、[PR CI 47486167817](https://github.com/ripotala2024/wcp-service/actions/runs/47486167817) job 145568203472 均三个 job success；原始日志各确认 V005 首次/重复迁移（SHA-256 58f16c3e9eccac692a448ecbc68473c1450fd00b37ce3f49f2238f743519f1f5）、45 项项目、33 项工程、35 项套额、41 项输入 HTTP、10 项原项目 Chromium、DB 数量、STOP_CONFIRMED 和 LIMITED_RUNTIME_PASS。仅该固定候选有效。

本轮 V006 新增 MOD-04 运行、冻结子目/资源、诊断和当前成功结果指针。纯 Java SyntheticCalculator 复用 ExactDecimal，计算因子、实际消耗、采用价金额、直接费及 FEE-DEMO，精确中间量、最终两位 HALF_UP；只允许固定 SYNTH-COASTAL-BUDGET-01 和 SYNTH-RULE-1/QUOTA-1/RESOURCE-1 研发机制，真实配置 calculationAllowed 仍 false，不冒充行业核价。所有资源（包括零数量子目）必须显式采用价格，缺值、未知规则或不完整资源集拒绝；合法零与不计分别冻结。新增独立内核测试，宿主构建复制同一 core 源文件并生成实际 Git HEAD 的 BuildIdentity，非重复算法。禁止实际工程或受保护标准数据。

POST /api/v1/sections/{sectionId}/calculations 严格 commandId/expectedRevision，GET /api/v1/calculations/{runId} 返回运行及当前有效性，GET 同路径 /trace 返回冻结输入、来源、因子、数量、价格、金额、公式、舍入规则及诊断；失败 422 CALCULATION_FAILED 含 runId，运行/输入保留。同租户项目授权锁内先查回执再比较修订；同键不同修订 409，历史重放不发布旧结果。计算采用 READ_COMMITTED + 同一工程锁的受限同步事务（最多 100 子目、300 资源），读取、计算、冻结与发布同事务；发布复验修订、配置和两价率版本，失败不覆盖先前成功指针，当前状态 FAILED；修改后 STALE。同步串行化不产生独立持久 RUNNING 行，进程/事务中断由 DB 回滚，重试同命令；不宣称异步调度、长运行或实际 AC-11 晚到并发已验证。超限拒绝而非静默截断。冻结金额用十进制字符串保存以避免超精度截断，查询不重算。公式文本仅该固定引擎版本；后续新增版本须按运行引擎版本映射，不能覆盖历史公式。

新增独立 17 项机制测试及真实 HTTP/DB 回放：失败缺值、补全后 385.00、改价 396.00、改量 770.00、零率/不计 700.00（500 数量）、缺率失败、历史快照不变、并发同命令及撤权。保留 V005 全部真实断言，新增计算阶段在其数据库断言之后运行。新候选构建/运行尚未取得证据；所有新增验证 NOT_RUN，不宣称 AC-14 或完整首链 PASS。ready 仍 503 FOUNDATION_INCOMPLETE；下一步核验 CI、补当前运行入口和完整真实浏览器工作台、断网与冲突恢复、原生契约/独立冷评审及许可。D-041/AD-002/Draft 不变。

## 23. 首链造价工作台候选增量（2026-12-05）

以上一轮计算候选 `787e25297c8e521118c515a8cfb61ea26829332e` 为直接父版本；原计算 CI 47488508667 / 47488512884 均三个 job success，读取原始运行日志：2026-12-05T06:24:52.3262647Z WCP-MIGRATION V006 applied 6d3996d868a6dee703fe3682a537afe564ca666326935da21cec7331c60bb9b0；2026-12-05T06:24:53.1824238Z WCP-MIGRATION V006 already applied 6d3996d868a6dee703fe3682a537afe564ca666326935da21cec7331c60bb9b0；2026-12-05T06:25:37.5883171Z WCP-CALC TOTAL 65 assertions；2026-12-05T06:25:37.9438691Z WCP-CALC PERSISTED_COUNTS_AND_DENIED_NO_SIDE_EFFECT PASS；2026-12-05T06:25:59.3784835Z WCP-RUNTIME LIMITED_RUNTIME_PASS (first loop remains incomplete; no readiness 200)；2026-12-05T06:24:38.9790644Z WCP-MIGRATION V006 applied 6d3996d868a6dee703fe3682a537afe564ca666326935da21cec7331c60bb9b0；2026-12-05T06:24:39.6015977Z WCP-MIGRATION V006 already applied 6d3996d868a6dee703fe3682a537afe564ca666326935da21cec7331c60bb9b0；2026-12-05T06:25:14.3222544Z WCP-CALC TOTAL 65 assertions；2026-12-05T06:25:14.5718474Z WCP-CALC PERSISTED_COUNTS_AND_DENIED_NO_SIDE_EFFECT PASS；2026-12-05T06:25:35.3532304Z WCP-RUNTIME LIMITED_RUNTIME_PASS (first loop remains incomplete; no readiness 200)。仅固定父候选通过，不外推新增工作台。

按固定原型 PAGE-projects/book/glj/fee 及 EVENT-open-book/adopt-item/change-price/change-rate，增加真实项目入口、单位工程创建与重开、固定配置读取、定额查询和套用、造价书数量、工料机采用价、施工取费、保存与计算、结果状态和历史追踪。候选为基础 HTML 表格的高密度工作台，尚未接入 VTable、换算、完整树、全部原型页面和报表，不宣称视觉验收。新增 GET /api/v1/sections/{sectionId}/calculations，按真实授权读取最多 100 条运行，当前有效结果优先；无权与不存在统一拒绝。查询只读、旧 runId 仍可直接查询。

页面金额来自真实 API，不在浏览器复制计算算法；未保存输入明确标记，核价及套额在有未保存变更时禁用；明确拒绝可修正，网络/5xx 不确定命令保存原请求、同 commandId 重试，切换/退出有草稿确认。当前只在内存保留草稿与令牌，尚未实现跨刷新持久草稿、自动保存、完善冲突合并、正式独占编辑或生产信任。并行读取检查工程与输入修订，非完整一致性快照 API。新增实际 Chromium 工作台回放：创建单位工程、套额、保存、385.00、改价、STALE、396.00、历史 385.00、重开恢复数量/结果/历史及真实 DB 行数；保留旧测试。新增候选尚未运行，NOT_RUN；ready 保持 503。D-041、AD-002、Draft、行业金标与 Harness 最终门禁不变。

## 24. 造价工作台首轮浏览器复测失败及定位器修复（2026-12-05）

固定候选 `e81d77ba02310e34a20cc27649d8d03e62aab3f4` 的 [push CI 47489064660](https://github.com/ripotala2024/wcp-service/actions/runs/47489064660) / job 145577391648 与 [PR CI 47489069735](https://github.com/ripotala2024/wcp-service/actions/runs/47489069735) / job 145577407150 均 core/frontend success、candidate-host-runtime failure。原始日志实际确认候选宿主真实启动、65 项计算 HTTP 及持久化检查、原 10 项 Chromium 与数据库检查通过。新增工作台两次均按顺序通过登录、创建工程、套额、输入保存、385.00、改价使结果失效、396.00、历史 385.00、重新登录，共 9 项；随后分别于 06:32:34Z / 06:33:26Z 出现 TimeoutError，exit 1，未取得 REOPEN_RESULT_FROM_DB、REOPEN_INPUT_FROM_DB、REOPEN_HISTORY_FROM_DB、NO_PERSISTED_SESSION、工作台最终 DB 数量及后续恢复/停止的完整证据。不得标为全链 PASS。

定位：按超时场景保留候选来源及三项可证伪假设：H1 重开时精确 label 定位器因原生 select 内嵌 option 文本不匹配；H2 项目或单位工程目录在重开时未返回；H3 已持久化结果未被重新读取为当前。实际最小浏览器复现（本地 Python Playwright 1.57.0，Chromium 144.0.7559.96，无真实数据、非 CI 锁定 Playwright 1.56.1）：以 Workbench 中同构 label/select/option 结构，选项 role 计数 1，原 getByLabel('单位工程', exact=True) 计数 0，select_option 在 1000ms TimeoutError（RED）；保持 DOM/选项不变，仅改 getByRole('combobox', name='单位工程', exact=True)，计数 1、select_option 返回 ['123'] 且实际选中值 '123'（GREEN）。本地因果探针确认 H1 的定位器缺陷，实际原 CI 超时行未记录，故 H2/H3 仍须完整原路径复测，不把局部探针当作业务恢复证明。

本次最小修复仅改 workbench-smoke.mjs 的定位器，保留原选择目标及 396.00、工程量、历史、会话与真实 DB 断言；增加不含用户输入、凭据或响应正文的 REOPEN_PROJECT/REOPEN_SECTION_OPTION/REOPEN_SECTION_SELECT/REOPEN_RESULT 步骤标记，避免再次只看到笼统超时。没有修改业务代码、数据库、算法、依赖或测试期望，没有扩大超时。新候选待实际 CI 复测，完整 dev-debug/v2 机械回执、原生契约复验、独立冷评审仍未完成。草稿持久化与冲突恢复不在本次修复中叠加，待首条浏览器链门禁通过再接入。D-041/AD-002 不变；Draft 未合并，readiness 503，真实行业 AC-14 未通过。

## 25. 工作台真实恢复通过及本地保存恢复候选（2026-12-05）

固定 `6117b1b64625ff414eb44098f60e38cca6f5235f` [push CI 47489769064](https://github.com/ripotala2024/wcp-service/actions/runs/47489769064) / job 145579591091 与 [PR CI 47489772750](https://github.com/ripotala2024/wcp-service/actions/runs/47489772750) / job 145579602094 均三 job success；两份原始日志各确认 REOPEN_RESULT_FROM_DB、REOPEN_INPUT_FROM_DB、REOPEN_HISTORY_FROM_DB、WCP-WORKBENCH TOTAL 13 assertions、DATABASE_COUNT PASS、STOP_CONFIRMED PASS 和 LIMITED_RUNTIME_PASS。完整原浏览器重开门禁通过，保留 §24 原失败。

本轮新增经 ProjectAccess 读取的 GET /api/v1/session，返回服务端 userId/tenantId；浏览器草稿按确切用户、企业、项目和单位工程隔离。打开工程须先经真实授权读取并核对作用域；localStorage 只保存增量、源修订及待确认保存 commandId，不保存 token、密码、整份服务器快照或真实行业数据。研发本地明文存储非 OS 用户间保密边界；不宣称生产级加密或多标签页协作。显式编辑同步持久化，存储失败警告，不能可靠保存待确认命令则不发送。刷新后重登同账号并打开工程恢复；不自动发送。先持久化保存命令再发请求；响应丢失按原修订、原命令和原规范化变更重放，服务端回执优先于修订冲突。服务器修订不一致时阻止自动覆盖，展示本地与服务器值，待确认命令优先重放；已确认修订冲突则保留差异、显式核对再重新应用为未保存编辑或放弃。读取失败保留草稿；修改、未确认或冲突状态不显示有效当前结果。暂不支持断网创建项目/套额/核价、跨设备草稿、自动提交、独占编辑或全量冲突合并。

新增真实 Chromium 回放，离线保存失败、重新登录恢复同 commandId、同浏览器同授权工程不同账号隔离、联网重试、真实服务已提交但响应被截断、旧命令重放、两独立浏览器修订冲突、显式重应用与最终数据库数量。原 HTTP 和工作台断言不变，新增候选待运行。AC-12 与最终 readiness、实际行业 AC-14、AC-11 专项、生产信任/许可、原生契约复验及独立冷评审仍未闭合；D-041/AD-002/Draft 不变。未扩建通用后台。

## 26. 断网恢复实测、首链验收盘点与研发就绪候选（2026-12-05）

固定候选 `dfb987c22264b7d2d9bef22b92e8855b6a28a012` 的 [push CI 47490478732](https://github.com/ripotala2024/wcp-service/actions/runs/47490478732) / job 145581837922 与 [PR CI 47490482826](https://github.com/ripotala2024/wcp-service/actions/runs/47490482826) / job 145581850936 均三个 job success。实际原始日志各确认 45 项项目、33 项单位工程、35 项定额/套额、41 项输入、65 项计算 HTTP 断言，10 项项目、13 项工作台、12 项草稿 Chromium 断言（合计 254 项，不包含独立 core 和 DB/探针断言）；工作台最终 DB、OFFLINE_SAVE_JOURNAL、OTHER_ACCOUNT_DRAFT_ISOLATION、REOPEN_PENDING_DRAFT、RETRY_SAVED、LOST_RESPONSE_EXACT_REPLAY、REVISION_CONFLICT_NO_OVERWRITE、EXPLICIT_REAPPLY、DRAFT DATABASE_COUNT_AND_REPLAY、STOP_CONFIRMED 与 LIMITED_RUNTIME_PASS。此前 503 为预设保护，本次只将该固定版本的实测记为历史通过。

### AC-01—AC-15 证据盘点

范围：固定研发合成配置、普通定额 SYNTH-ARITH-001、隔离 MySQL/Redis、真实登录和浏览器；PASS 只针对下述首链机制，不代表整个 FR、全部原型或行业正确性。新增候选仍未跑完。

| ID | 固定候选证据状态 | 证据与尚缺 |
| --- | --- | --- |
| AC-01 | PASS（合成首链） | 工程创建、配置/标准详情、真实重开及 DB 核对 |
| AC-02 | PASS（合成首链） | 不同 itemId、独立资源、250/0/NULL 数量分别保存 |
| AC-03 | PARTIAL | 385/396/770、倍率及资源金额通过；§4.1 reference_only 算术新增独立检查待运行，真实来源行/基价伪行导入映射未接入 |
| AC-04 | PASS（合成首链） | HTTP/浏览器改价或数量后失效、重算与修订对应 |
| AC-05 | PASS（合成首链） | 零率与 DISABLED 均保留独立状态、冻结依据与金额 |
| AC-06 | PARTIAL | 缺数量/价格/费率的失败诊断与输入保留通过；缺消耗量纯内核反例新增待运行，标准导入缺项诊断尚未接入 |
| AC-07 | PASS（后端合成） | 失败 runId、输入重新读取、保留历史成功结果；专门的失败后页面重开尚未单独回放 |
| AC-08 | PASS（合成首链） | 改价后原 runId/trace 完整相同，浏览器重开仍显示 385.00 |
| AC-09 | PASS（合成首链） | 项目、工程、套额、保存、核价同键重放及冲突；并发回执和 DB 数量 |
| AC-10 | PASS（合成首链） | 409、双浏览器显示差异、人工重新应用，未自动覆盖 |
| AC-11 | PARTIAL | 当前同步锁串行，已有旧成功重放、修订冲突及历史；本轮新增旧失败/成功重放不得覆盖新状态、运行列表当前指针与晚到旧修订新命令拒绝。真正异步独立运行晚到发布未实施/未测，不能声明全 AC-11 PASS |
| AC-12 | PASS（合成首链） | 断网、丢响应、重登、同账号原命令、不同账号隔离、真实 DB 不重复 |
| AC-13 | PASS（基本授权范围） | 未登录、同/跨租户、撤权及读写/历史拒绝；新增 session/history 列表专项待跑，生产信任、全量撤权缓存与 JWT 时钟专项未通过 |
| AC-14 | BLOCKED | 无经核定的实际沿海预算独立黄金工程和完整适用价率/规则证据，不以合成结果替代 |
| AC-15 | PARTIAL | 干净构建、迁移/启动、依赖故障恢复、停止已通过；旧正常依赖仍 503，本轮真实研发 readiness 200 与配置缺失回放待验证 |

### 研发 readiness 与补充测试

wcp-foundation 仅隔离研发：/health/ready 在 MySQL 连通、V001—V006 回执和必要表结构、Redis PONG 及固定合成配置/定额/三条资源依赖完整时返回 HTTP 200 status=UP、mode=SYNTHETIC_DEVELOPMENT。缺迁移、配置或依赖明确 503；live 保持独立。不要求已有用户、项目或成功计算历史，不以全量行业数据作为探针。实际行业 calculationAllowed 仍为 false，REFERENCE_ONLY 不可采用或核价，AD-002 仍 PROPOSED；200 不代表生产或行业放行。新增在真实 disposable DB 上临时关闭合成配置、恢复配置并检查 live、ready；正常启动、边缘无前缀路径及 MySQL/Redis 恢复须取得 200，保留缺迁移及依赖中断 503。最终脚本标记 SYNTHETIC_FIRST_LOOP_PASS，非 AC-14 或生产发布。

补充独立 ReferenceArithmeticTest 10 项（仅 §4.1 已记录的算术，不复制定额包或实际工程；不把展示基价反推金额，不声明正式舍入政策）、缺消耗量纯内核反例；真实 HTTP 增加旧成功/失败回执晚重放、旧修订新命令拒绝、当前指针不被旧回执覆盖、失败状态保留、历史列表及会话作用域授权。保留既有项目/工作台/断网及 DB 计数测试。新增测试、readiness 和整体候选均 NOT_RUN，实际日志为准。

原生契约：实际重新读取固定 Harness validator 及当前 frontmatter、architecture.md、prototype-baseline.json、blueprint-set.json；补充静态核对 9 个原型 PAGE/EVENT 引用均可解析，蓝图仍 READY，未改 frontmatter/stable ID。当前连接器不能直接运行另一私有仓库的原生 Node CLI，新增可复现命令 `bash backend/host/verify-mvp-contract.sh /path/to/pinned-lingmiao-marketplace`，要求实际干净固定检出，执行其原生只读校验；本轮机械原生复验 NOT_RUN，不能用静态核对代替。独立冷评审、完整 dev-debug/v2 原生回执、生产信任/依赖许可、真实行业金标仍未闭合；保留 Draft 与 D-041，不变更批准契约，不提前进入 dev-ship。下一步根据新候选真实证据收口研发首链，再按既有 Harness 进入 dev-verify 的适用门禁。


## 27. 真实标准来源受控映射首个增量（2026-12-05）

固定父候选 `c9683ac62069579b45385fc1f2f4c67c00b673dc`，历史 push 47491212970 / PR 47491216440 均 completed/success；既有验收矩阵仍以该候选为准。本轮新增 `backend/host/tools/reference-import.mjs`，仅面向 §4.1 已批准研发参考范围：固定 wcp-docs commit、五个源 blob、沿海主定额库 10248 及三个确切来源消耗 ID。独立 Node 标准库 CLI 从有权本地原始文件读取，核对 Git blob SHA，解析 BOM/引号/多行 CSV，按库+编号+来源 ID 对应普通工料机与类型；基价伪行独立记录、不作为计价资源。缺失消耗量/单价、来源行、重复身份、来源不匹配等 fail closed，保留来源定位；零值不当作缺项。不写 DB、不提供公共接口、不允许采用或核价、不提交真实数据包。调用：`node backend/host/tools/reference-import.mjs /path/to/authorized/发布数据/标准规则-v0`；输出含受保护参考数据，应留在受控目录，不上传公共日志/仓库。

本轮实际从固定 GitHub 源读取定额目录、资源、类型、库与消耗 32000–32600 行中的目标记录，在 V8 内存执行与提交源码相同的映射函数：两条普通资源和一条基价伪行分类正确、耗量与基价符合 §4.1；对实际参考记录仅在内存清空人工耗量后明确定位 317669/消耗量。此证据仅覆盖有界源行映射逻辑，不代表完整原始文件哈希验证、原生 CLI、持久化、真实服务标准详情、正式舍入/费率或 AC-14。新增原生 Node 合成测试及 CI 门禁待运行；授权完整源文件的 CLI、正式来源导入及 API 持久化仍待验证，AC-03/06 保持 PARTIAL。AC-07/11/14、专业表格/视觉、原生 Harness 和独立评审仍未闭合；D-041、AD-002 PROPOSED、Draft PR 不变。


## 28. 失败后重开与晚到真实响应候选（2026-12-05）

基于 `065668b2df050459961290e25a4ef350b28b1b9d` 的真实来源映射增量。保留所有原 HTTP、Chromium、数据库计数及健康断言，不改变既有引擎、事务或修订契约。新增 `backend/host/test/failed-reopen-late-smoke.mjs`，在既有 draft 测试完成后的真实 disposable 工程上继续：修订 7 成功→修订 8 缺采用价失败→销毁浏览器 context→独立登录与重开→保留已保存输入/失败诊断及先前成功历史→修订 9 恢复价格。随后两次实际拦截浏览器 POST 计算响应：服务端真正完成并返回 200/422 后才延迟响应投递；独立浏览器登录、编辑并发布修订 10/12 的新成功结果；最后释放旧成功/失败响应，断言旧 trace 仍可读、当前造价与状态取自新修订。最终真实 MySQL 验证失败记录、缺价诊断及当前指针。前端对历史迟到回复明确提示当前状态已重新读取，不以旧响应状态描述新修订。

本场景是同步事务模型下真实双浏览器晚到 HTTP 响应，不模拟服务端异步独立计算；服务端锁竞争专项仍需实际验证。上述新浏览器与 DB 断言、前端构建及回归均 NOT_RUN，待新候选 CI；不提前标记 AC-07/11 PASS。无新依赖、数据库迁移、真实行业数据写入或权限开放。CI core 增加新浏览器脚本 Node 语法检查。AC-03/06 正式标准持久化、AC-14、原生 Harness 与独立评审仍待完成。D-041、AD-002 PROPOSED 和 Draft PR 保持不变。


## 29. 真实标准参考版本的受控持久化候选（2026-12-05）

父候选 `15709e1574e8f72bac6962a8d55500d6bf3383dc` 两轮完整 CI 47493889283 / 47493892650 三 job success；原始 host 日志确认各 240 HTTP、49 Chromium（新增 14 项失败重开与晚到响应）、最终 MySQL 当前指针、STOP_CONFIRMED、SYNTHETIC_FIRST_LOOP_PASS。AC-07 合成范围 PASS，AC-11 客户端真实晚到成功/失败 PASS，服务端锁竞争仍待验证。

V007 新增独立 `wcp_reference_snapshot`，以企业、参考配置、定额编号为键，保存不可变参考 JSON 及摘要；不向 wcp_quota/resource/consumption 或工程表写入真实参考数据。无真实 seed，无网络写入口。离线 `node backend/host/tools/reference-store.mjs <disposable-container> <authorized-tenant-id> <authorized-source-directory>` 仅在操作者持有研发迁移凭据、合法原文件和企业数据授权时运行；验证五个固定 blob 后事务写入，同摘要重放无变更、异摘要拒绝。开发 root 工具不代表生产导入许可/审计/最小权限。参考数据按企业限定读取，其他企业即便有读权限也不可见；现有标准 list/detail GET 按参考配置分流，通过已有 ProjectAccess 身份、企业成员及读取角色校验。仅允许固定参考定额 10248 和独立 SYNTHETIC_TEST 夹具；保留源 ID、源版本、摘要、普通资源及独立排除的基价伪行。参考配置不可创建工程或套额/核价，保持旧合成路径及 readiness 语义（V007 表结构必需、真实参考数据非研发 readiness 条件）。

本轮新增 CI disposable 合成存储/重放/冲突与无效企业反例，以及真实 HTTP 读取、搜索、来源、租户隔离、拒绝写入及套额、DB 数量验证。合成测试使用独立 TEST-REF-001，不含实际行业值，不伪称真实原文件导入；新候选原生运行 NOT_RUN。完整授权真实源文件的 native CLI 与实际真实数据持久化仍需执行；AC-03/06 保持 PARTIAL、AC-14 BLOCKED、原生 Harness 与独立评审未闭合。D-041、AD-002 PROPOSED、Draft PR 不变。


## 30. V007 首次真实迁移失败与最小修复候选（2026-12-05）

固定失败候选 `b93db620750aba30dac547e29efe30d4c52c941e`；[push 47495117612](https://github.com/ripotala2024/wcp-service/actions/runs/47495117612) job 145596374619 / [PR 47495121080](https://github.com/ripotala2024/wcp-service/actions/runs/47495121080) job 145596386347。两轮 core/frontend success，宿主编译成功，真实 MySQL 8.4.13、Redis 7.4.12、V001–V006 applied，V007 CREATE TABLE 分别于 07:43:41Z / 07:43:30Z 失败（ERROR 3812: An expression of non-boolean type specified to a check constraint 'ck_wcp_reference_payload'），runtime exit 1。未进入参考存储、HTTP、浏览器及后续健康实测。此前通过的 15709e1 证据只绑定旧候选。V007 未成功创建或登记；仅修复尚未成功实施的研发迁移，不改 V001–V006，不操作真实数据库。

按 quick 诊断：H-01 为外层 COALESCE 返回数值表达式而非 MySQL CHECK 所需显式布尔谓词。最小候选只将 CHECK 的外层改为 COALESCE(...,0)=1，原全部 JSON 条件保留，NULL 仍拒绝。预测同一原生 MySQL 8.4.13 迁移通过。另在实际 disposable DB 添加四项绕过 mapper 的负例：缺采用标志、启用核价、普通资源伪行类型、缺排除行，须由原约束 3819 明确拒绝且最终无额外行。保留原失败与全部回归，不放宽门禁。因当前渠道无本地 MySQL 原生实例，独立最小原生探针尚未执行，H-01 与修复仍待同一 CI 实证，不能签发 dev-debug/v2 正式回执或 PASS。AC-11 行锁竞争测试已准备但未推进到分支，待 V007 复测闭合后单独提交。D-041、AD-002 PROPOSED、Draft PR 保持不变。

## 31. V007 实测闭合与 AC-11 服务端行锁竞争候选（2026-12-05）

固定父候选 `5b79c50a4a0b5a130df4b9d3aec54ac2b346ce9a`：[push 47495714013](https://github.com/ripotala2024/wcp-service/actions/runs/47495714013) host job 145598237478 原始日志确认 MySQL 8.4.13 V007 applied / already applied（SHA-256 2f3092cc55430621eea652ea56893695a3eed564e6fce9555365f7850d21d81f）、IMMUTABLE_REPLAY_AND_CONFLICT PASS、DB_CHECK_NEGATIVES PASS（四项）、REFERENCE TOTAL 25、DATABASE_ISOLATION_AND_NO_ADOPTION PASS、240 原 HTTP、49 Chromium、STOP_CONFIRMED、SYNTHETIC_FIRST_LOOP_PASS。H-01 的显式布尔 CHECK 最小修复取得真实原生回归证据；无真实行业数据导入或行业金标证明。两轮 workflow 总体 failure：core job 145598237179 / 145598247007 的 Node 5、Java 38、java.base 均通过，但 git diff --check 以 exit 2 报 reference-storage-smoke.mjs:38 new blank line at EOF；[PR 47495717173](https://github.com/ripotala2024/wcp-service/actions/runs/47495717173) host job 145598247017 在 Maven jeecg-boot-base-core 依赖解析阶段因 maven.jeecg.com:443 connect timed out 失败，未进入运行。保留失败证据，去除脚本 EOF 多余空行，不放宽 git diff 门禁，不改变 Maven 依赖版本/来源或跳过构建。

基于已实测通过的父候选宿主，单独追加 AC-11 `backend/host/test/calculation-lock-race.py`：仅在 runner 自有 disposable MySQL/真实 HTTP 宿主上运行，使用独立 DB 会话暂持单行锁，通过 performance_schema.data_lock_waits/data_locks/threads 实际观测等待链。计算先取工程锁且等待发布指针、保存等待计算事务，释放后旧结果冻结且新修订失效；保存先取工程锁且等待子目行、旧计算等待保存事务，释放后明确 409 并无运行记录；重新计算并重放旧命令不得改写最新指针。增加 DB 总数、指针和拒绝无副作用断言及 Python 语法检查。不修改应用事务/引擎，不引入异步设施，不扩大业务范围。新候选未取得 CI 结果；锁竞争实测 NOT_RUN，不提前关闭 AC-11 或正式 dev-verify。完整真实标准原文件原生导入仍 NOT_RUN，AC-03/06 PARTIAL，AC-14 BLOCKED，独立评审未闭合。D-041、AD-002 PROPOSED、Draft PR 保持不变。

## 32. AC-11 实测通过与专业工作台首轮视觉联动候选（2026-12-05）

固定父候选 `fe559cc5004e032d9022313435d5ea21f566f1df` 的 [push 47496670751](https://github.com/ripotala2024/wcp-service/actions/runs/47496670751) / [PR 47496673695](https://github.com/ripotala2024/wcp-service/actions/runs/47496673695) 第 1/2 次启动失败无步骤、日志 BlobNotFound，保留失败；第 3 次均三个 job completed/success。实际读取 host job 145609000993 / 145609006549 原始日志，各 240 原 HTTP、25 参考 HTTP、36 锁竞争专项（301 HTTP/集成）、49 Chromium，REFERENCE_STORAGE/DB_CHECK_NEGATIVES/ISOLATION_AND_NO_ADOPTION、真实锁等待链、旧修订 409、历史冻结及最新指针、LOCK-RACE DATABASE_AND_CURRENT_POINTER、SYNTHETIC_FIRST_LOOP_PASS。AC-11 在已支持同步行锁及客户端晚到响应范围 PASS，不外推异步独立运行或独占编辑；AC-03/06 真实完整源原生导入仍未完成。

本轮依据固定原型 index.html L10–40、L5486–5559、L7383–7441 及 visual-contract.md，保留原型高密度造价书、右侧库、底部明细三栏；新增实际子目身份选择/键盘入口及工料机联动、标准库搜索结果与已采用元数据分离、工程量变更标识、当前有效直接费/取费摘要（仅服务端值，不做前端算术）。未接入换算或调整流水的面板明确标记未实现，不虚构字段或业务规则。现有 native table 仍保留，暂未声称 VTable 已接入。基于已批准 D-032/AD-007 及固定 PoC f5ee657（VTable/editors 1.26.8），CI 在临时目录生成候选 package.json/lock，保留原应用锁及 npm ci 门禁，提供摘要与候选锁工件，随后审查并提交真实锁再接组件。未引入 AG Grid 商业依赖、不更换技术选型。

新增真实 Chromium 断言：键盘选中与三条资源详情、搜索无结果不破坏已套用子目元数据、无未捕获页面错误；仅合成账号/项目，1440×960 下记录造价书、工料机、施工取费工作台截图至 CI 工件。截图尚未运行或与实际原型比较，不能视为视觉通过。新候选 CI NOT_RUN；AC-14、真实导入、原生 Harness 与独立 dev-review 仍阻塞。D-041、AD-002 PROPOSED、Draft PR 保持不变。

## 33. VTable 固定依赖锁及专业表格实际接入候选（2026-12-05）

固定父候选 `6263742547ce72b70ce4071f2a11b76e42887efb` 的两轮 frontend job 145615409746 / 145615424901 均 success；从实际日志重组并逐字节比对两份 npm 10.9.2 生成的候选 package.json 与 package-lock.json，内容完全一致，原日志 SHA-256 分别 96e0a21ccc5570c9539282fa38c129039a5eae17f6f2a244ecb8e4ad5125d2fd / ab533ec4552eec7055d1fbe235092ba3685dfaa2e50b922fd6fbe113ea531939。锁有 166 个 packages 项（含根），VTable/editors 1.26.8、无 AG Grid。提交真实解析锁，取消临时候选锁生成步骤，应用仍以 npm ci、tsc、vite build 及 git lock 检查为准。不宣称全部传递依赖许可已完成。

新增 ProfessionalBookGrid 真实 VTable ListTable canvas 适配，采用稳定子目 id、冻结前两列、28px 行高、只读记录副本、点击选中、销毁释放及原有工料机明细联动。首轮提供“可访问表格/专业表格”显式切换（默认保留既有可访问表格），专业模式的原生子目选择和工程量编辑共用现有草稿、修订、幂等命令与结果失效机制，不在组件内计算或直接保存。暂不启用 canvas 双击编辑、多格粘贴、树操作、换算或调整；未验证新组件真实键盘/IME/批量编辑及专业负载性能，不将 PoC 通过当作产品验收。新增实际 Chromium canvas、选中明细、跨表格草稿共享与恢复当前金额断言及专业表格截图。待新候选 CI 实测，不提前标为 PASS。D-041、AD-002 PROPOSED、Draft PR 不变；真实导入、AC-14、原生 Harness 和独立评审仍未闭合。

## 34. VTable 真实运行通过与第三方声明兼容门禁候选（2026-12-05）

固定候选 `0f41062f61277814f4a2bc6217f8a3554e484c7f` 的 [push 47501722600](https://github.com/ripotala2024/wcp-service/actions/runs/47501722600) / [PR 47501727364](https://github.com/ripotala2024/wcp-service/actions/runs/47501727364) 各 core 与 candidate-host-runtime success、frontend failure。原始 host job 145617040264 / 145617054474 各 301 HTTP/集成、54 Chromium（新增真实 VTable canvas/明细及共享草稿与可访问回退）、数据库最终指针、SYNTHETIC_FIRST_LOOP_PASS，四张截图工件上传成功（15924739014 / 15924982532）。未进行实际截图内容/原型比对。原始 frontend job 145617040318 / 145617054713 均在 tsc --noEmit exit 2，152 个错误头完全一致、均位于 @visactor 第三方 .d.ts（六个包），无应用源文件诊断；未执行生产 vite build。不能把 dev server 浏览器 PASS 当作正式构建通过。

本次选择不更换 D-032 固定版本、不全局打开 skipLibCheck、不改 vendor 包或伪造类型。新增 tools/typecheck.mjs 与 vendor-declarations.json，先执行原 strict tsc 全量检查；若失败，仅在 TypeScript 5.9.2、原锁 SHA-256 ab533ec4552eec7055d1fbe235092ba3685dfaa2e50b922fd6fbe113ea531939、exit 2、152 条精确错误头全部一致且全部属于 @visactor 声明文件时，才执行第二次 tsc --noEmit --skipLibCheck 并要求 exit 0；任何额外诊断、应用错误、版本或锁变化均拒绝例外。编译配置 strict/noEmit/isolatedModules 不变。例外明确记录于代码和日志，是暂时的锁绑定声明兼容处理而非完整第三方声明通过或正式放行；独立评审需检查该取舍，依赖升级须重新核对。新候选验证待 CI，不提前宣称生产构建 PASS。暂不叠加 canvas 编辑业务改动，待此候选回归闭合后推进。D-041、AD-002 PROPOSED、Draft PR 保持不变。

## 35. VTable 构建闭合与工程量单格直接编辑候选（2026-12-05）

固定父候选 `d8725e021e0bb15284a531b46ee4d86d3bf9d5e6` 的 [push 47502700675](https://github.com/ripotala2024/wcp-service/actions/runs/47502700675) / [PR 47502705512](https://github.com/ripotala2024/wcp-service/actions/runs/47502705512) 三 job 均 success；frontend job 145620064099 / 145620079185 实际日志确认 152 条固定声明诊断匹配、应用 strict typecheck、vite 正式 build、锁不变，未宣称完整 vendor 声明通过。原始 host job 145620063794 / 145620079126 各 301 HTTP/集成、54 Chromium、VTable 真实 canvas/草稿联动、SYNTHETIC_FIRST_LOOP_PASS、四张截图工件上传；未进行原型视觉比对。§34 的兼容例外保留供独立评审。

本轮在 VTable 工程量列实际双击触发，以单元格相对矩形定位 React 控制的原生输入覆盖层；不使用 canvas 数值转换、不新建保存逻辑、每次编辑经现有 draft/journal 即时记录。Enter/失焦关闭覆盖层，Escape 恢复本次编辑前的精确字符串；零与空值保留，非法输入明确标识但与原原生编辑一致由服务端校验拒绝，不声称本地非法值不会进入草稿。待确认命令/冲突/忙碌时拒绝打开或修改，滚动/列宽/容器变化关闭覆盖层并保留草稿，不在编辑期间重置 canvas 记录。多格粘贴、列树变更、价格 canvas 编辑、换算与 IME 完整专项仍未开放/未验。新增 Chromium 真实双击、精确草稿、Escape、Enter、保存前 journal 及沿原 API 回放 385/396 的断言；保持既有 DB 计数及所有回归。新候选待实际 CI，不提前标记 PASS。D-041、AD-002 PROPOSED、Draft 保持；真实行业完整导入、AC-14、原生 Harness 与独立 review 未闭合。

## 36. 工程量编辑实测闭合与工料机单价专业表格候选（2026-12-05）

固定父候选 `7f05ff53081bbe16eec982454d87cf39af847957` 的 [push 47503292021](https://github.com/ripotala2024/wcp-service/actions/runs/47503292021) / [PR 47503295937](https://github.com/ripotala2024/wcp-service/actions/runs/47503295937) 三 job 均 success；原始 host job 145621893897 / 145621906214 各 301 HTTP/集成、57 Chromium，实际工程量双击、journal、Enter、Escape、两表格共享、385/396 真实保存与回归、SYNTHETIC_FIRST_LOOP_PASS。截图工件 15925148458 / 15926220499 上传；尚未实际视觉比对。

本轮将已验证的 VTable 单格输入覆盖层抽成共用 DecimalGrid，新增工料机单价专业模式及原可访问价格表回退，按真实资源实例 ID 而非资源名称或类型更新同一草稿，保留标准耗量/基价只读、采用价单格双击和键盘确认/撤销。增加采用价格列单列纵向多行剪贴板粘贴：按当前资源顺序与起始实例定位，保留十进制字符串及空缺/零值，拒绝多列、非法数值、越界、超过100条或合并后超服务端100条变更，整批先验证并成功写本地 journal 后再应用，不直接保存或核价；原有手动保存、修订及权限保护不变。暂不聚合不同实例为统一价格、不支持多列范围/树/换算/批量撤销或完整 IME。新增真实 Chromium 单格价格改32并执行既有保存/396核价、真实系统剪贴板非法批量拒绝、精确字符串批量草稿及恢复回退，避免额外数据库写入；新增专业价格表截图。新候选待 CI，不提前签发 PASS。D-041、AD-002 PROPOSED、Draft 保持不变；真实行业完整导入、AC-14、原生 Harness、独立评审与视觉仍未闭合。

## 37. 工料机批量粘贴实测与造价书树表、施工取费候选（2026-12-05）

父候选 `d56c0832151afcfe34385b7399068bf335ad9d19` [push 47506071627](https://github.com/ripotala2024/wcp-service/actions/runs/47506071627) 三 job success；host 145630520365 实际日志 301 HTTP/集成、61 Chromium，价格单格真实保存、非法粘贴整批拒绝、真实剪贴板资源实例 ID/精确值及恢复、385/396 回归、数据库与 SYNTHETIC_FIRST_LOOP_PASS。截图工件 15926628564 上传。原 [PR 47506075861](https://github.com/ripotala2024/wcp-service/actions/runs/47506075861) core/frontend success、host 145630533905 因 Maven Central HTTP 429 插件解析失败，未进入运行；已申请同 SHA 失败任务重跑，不换依赖、不跳过验收。

本轮接入 VTable 只读工程树表（单位工程真实名称/ID → 固定展示分组“第一部分 工程费用” → 实际定额子目 UUID 与草稿量），保留平面编辑及可访问模式。支持展开折叠与选中明细；不新增持久化分部/移动/树结构编辑、不推算组级金额。施工取费专业表格复用 DecimalGrid，现有 FEE-DEMO 单项，计取状态仍由原生下拉控制，计取时方可编辑费率，精确字符串/0至1比例标识、共享 journal 与原 save/计算路径，当前有效费用仅服务端结果；未开放批量费率、系数或新行业规则。新增实际 Chromium 树表、费率双击输入、撤销/零及禁用保护、原385/396计算保存回归、两张截图；新候选待 CI，不提前声明 PASS，未完成原型视觉比对、完整键盘/IME 或真实行业业务验收。D-041、AD-002 PROPOSED、Draft 不变。真实源文件导入、AC-14、原生 Harness 和独立评审仍未闭合。

## 38. 树表取费双轮通过与视觉键盘细节候选（2026-12-05）

固定父候选 `4a6cc98605dc8c98c6e25a7f31696f0573fbaaf8` [push 47509636782](https://github.com/ripotala2024/wcp-service/actions/runs/47509636782) attempt 1 / [PR 47509641447](https://github.com/ripotala2024/wcp-service/actions/runs/47509641447) attempt 2 三 job 均 success。PR attempt 1 Maven 插件解析失败证据保留；host 145641756949 / 145642320864 原始日志各 301 HTTP/集成、64 Chromium，VTABLE_TREE_SCOPE_AND_DETAIL、VTABLE_FEE_RATE_DIRECT_EDIT_JOURNAL、VTABLE_FEE_ZERO_ESCAPE_DISABLED_GUARD、原价格/数量/草稿/数据库指针及 SYNTHETIC_FIRST_LOOP_PASS。七张截图工件 15928446728 / 15928975169 已上传。先前实际截图初审见 PR 评论 7436515950；未声称完整原型运行对比通过。

本轮按已记录视觉缺口将专业表格首列从50扩至72px、数值列右对齐及活动页签 hover 对比修正；树表数值对齐、计算过程独立有界滚动并支持关闭/从历史重新打开，不更改金额或持久化。专业平面表格增加可聚焦键盘入口，上下键按真实行 ID 选择、F2/Enter 打开现有单格编辑器、Enter/Escape 返回表格焦点；保留禁用/草稿及原剪贴板边界，不承诺任意单元格方向导航、完整键盘/IME、树编辑或跨浏览器。真实 Chromium 增加键盘焦点/资源导航/活动页签计算样式/历史关闭重开断言，保留原真实双击及全部回归。新候选尚待 CI 及截图内容复核，不能提前声明 PASS。D-041、AD-002 PROPOSED、Draft 不变；AC-03/06 实际完整源导入、AC-14、原生 Harness、独立评审与完整视觉验收仍未闭合。

## 39. 单位工程合成报表预览及真实 XLSX 候选（2026-12-05）

父候选 `94b2d79ba47fcd39ac27871a917c6fcd2f141389` [PR 47510833518](https://github.com/ripotala2024/wcp-service/actions/runs/47510833518) 三 job success，host 145645477558 原始日志 301 HTTP/集成、68 Chromium（键盘 F2/Escape、资源导航、hover 对比、历史关闭重开）及 SYNTHETIC_FIRST_LOOP_PASS；[push 47510830283](https://github.com/ripotala2024/wcp-service/actions/runs/47510830283) attempt 1 core/frontend success、host 145645467647 Maven Central HTTP 429 未进入运行，已申请同 SHA 重跑，不放宽门禁。截图工件 15928798013 已上传，视觉复核仍未完成。

依据 §12 首链后预览与真实 Excel 优先、FR-18/19 与 D-022，本轮先实现单一合成单位工程计算明细（非正式行业模板）。新增 GET /calculations/{runId}/report 及 report.xlsx，沿现有 tenant/project grant 读权限，REPEATABLE_READ 事务中检查当前有效成功运行及唯一合成配置，拒绝失败/历史/过期、越权及篡改 query。导出时点冻结快照，不保证未来有效；不写库、不计算、不引入行业规则。JDK ZIP/OOXML 生成真实单工作表 XLSX，含合成不可出具标识、运行与规则/方案/构建版本、冻结汇总、子目及资源来源明细；精确十进制文本而非 Excel 自动浮点或公式（暂不承诺 Excel 数值汇总和正式模板）。页面独立单位工程报表页，预览及导出仅本地无未同步修改且当前有效，导出再次服务端校验。新增浏览器预览/真实下载/本地草稿阻断，HTTP 权限/状态及 Python ZIP XML 解析、精确汇总/冻结明细/无公式断言，保持原 DB 基线。尚未验证真实 Office 客户端兼容、批量输出、项目报表及行业模板，不声称 FR-18/19 完成。换算按 FR-09/10 和 OQ-03/04/16 等逐项放行，未核定规则不实现或启用。新候选尚待 CI；AC-03/06、AC-14、原生 Harness、完整视觉与独立评审未闭合；D-041、AD-002 PROPOSED、Draft 不变。

## 40. 报表边缘路由遗漏修复候选（2026-12-05）

父候选 `da797fc8c04be432301f608e7a14add4421a6f16` 的 [push 47513429209](https://github.com/ripotala2024/wcp-service/actions/runs/47513429209) / [PR 47513434759](https://github.com/ripotala2024/wcp-service/actions/runs/47513434759) 均 core/frontend success、host failure。原始宿主 job 145653612674 / 145653631252 日志显示旧 240 HTTP、基础浏览器10项及 workbench 前28项通过，最后 VTABLE_FEE_ZERO_ESCAPE_DISABLED_GUARD 后出现 TimeoutError，未到 REPORT_PREVIEW_FROZEN_CURRENT、下载、后续草稿/参考导入/并发及 report-smoke。根因静态检查：backend/host/test/nginx.conf 的默认拒绝路由仅允许计算运行与 /trace，新 /report 和 /report.xlsx 未列入允许集合，Vite 代理本身覆盖 /api/v1/calculations。缺陷明确存在，原失败日志未记录实际 HTTP 状态，故仍需复测证明修复闭环。

本轮最小修复仅扩展精确计算运行 GET 路由允许集合（/report、/report[.]xlsx），不开放任意后缀、写方法、直连宿主或额外上游接口；原服务端租户/项目授权、当前有效快照检查、冻结结果、XLSX 数据和原断言不变。新增浏览器报表步骤及响应状态日志、HTTP 200 断言，不输出凭据或响应体；report-smoke 新增同租户无项目授权、POST、未知后缀拒绝，不降低既有门禁。新候选尚待实际 CI；报表及行业验收不提前标记通过。D-041、AD-002 PROPOSED、Draft 保持，实际来源导入、AC-14、原生 Harness、独立 review、完整视觉与 Office 客户端兼容仍待核。

## 41. 报表双轮实测闭合、完整固定来源核验与原生回读门禁（2026-12-05）

最新固定父候选 `8c303afba853928acd51ee9603231ff45d2eee5c` [push 47516027081](https://github.com/ripotala2024/wcp-service/actions/runs/47516027081) / [PR 47516030934](https://github.com/ripotala2024/wcp-service/actions/runs/47516030934) 均三 job completed/success；实际读取 host 145661656409 / 145663169156 原始日志，均原 240 HTTP + 25 参考 + 36 行锁 + 31 报表（332 HTTP/集成），71 Chromium（10+35+12+14），REPORT PREVIEW_HTTP_STATUS 200、XLSX_HTTP_STATUS 200、STOP_CONFIRMED、SYNTHETIC_FIRST_LOOP_PASS，截图工件 15931331621 / 15931062633 上传。§40 失败保留、边缘路由修复实测闭合；合成报表不替代正式行业模板及真实 Office 客户端验收。

本轮通过授权 GitHub connector 从固定 wcp-docs@d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc 五个 blob 读取**完整** UTF-8 内容，在隔离 V8 内存重新编码并计算 Git blob SHA-1（先用 SHA-1 abc 已知向量自检）；所有长度及哈希均与固定源清单一致：

| 原始文件 | 实际字节 | 实际 Git blob SHA-1 |
| --- | ---: | --- |
| 定额库.csv | 1043 | 55d32f0b29eadedeccb6dd8d3ea26025f7706e6f |
| 定额目录.csv | 2052853 | 01652a0e03d7ed6f37f4b27b7dcc20a7fe8febee |
| 工料机.csv | 1425380 | 98733c4ff0feb249d6692dc25a6ab01424275d8e |
| 工料机类型.csv | 1636 | 057bfea0859eee4aeb388cd416cc8e6779ea9a46 |
| 标准消耗.csv | 8294537 | 37ba1796c460115a8cc8b588636381791d1788df |

直接执行固定候选 reference-import.mjs 中原样提取的 parseCsv/mapReference 函数，完整五文件解析与有界 10248 映射 PASS：两条普通资源、一条基价伪行排除、100m²，adoptionAllowed/calculationAllowed 均 false。仅内存修改目标消耗行 317669 的消耗量为空，再执行相同映射，实际拒绝 MISSING_DECIMAL / 消耗量 / 317669。没有输出原始文件、资源明细、或将真实数据写入服务仓库；未改变源仓库。不同于 §27 的局部行探针，本次完整文件哈希及映射通过；不冒充 Node 原生 CLI、真实 MySQL 写入及授权 HTTP 回读证据，不等于全库导入或 AC-14。

新增 reference-roundtrip-smoke.mjs，默认 CI 使用同一独立合成 fixture，按真实 API 核对映射来源字段、完整资源与排除行、payload SHA-256、重复存储、搜索、授权 viewer、跨租户/写拒绝及禁止采用/修订不变。原始 source 路径只有显式设置 WCP_VERIFY_PINNED_REFERENCE=1 与 WCP_AUTHORIZED_REFERENCE_DIR 指向有权原始文件目录时，才在 disposable MySQL 中经 importPinned/storePinned 做同一验证，默认记录 NOT_RUN，绝不自动从私库取数据。实际源只进入临时 DB，未增加生产入口或放宽参考配置，日志仅固定阶段和结果，不输出断言值、原始数据、路径或凭据。真实源原生完整运行仍需已授权本地检出、独立临时环境与显式执行；本轮未运行。新增普通 CI 候选未取得运行结果。AC-03/06 真实来源哈希与映射证据已补充、原生回读仍 PARTIAL；AC-14 真实行业金标、规则核定、原生 Harness/独立 review/完整视觉仍未闭合。D-041、AD-002 PROPOSED、Draft PR 保持，不生产放行。

## 42. 合成来源回读双轮通过与固定 Harness 原生机械校验候选（2026-12-05）

固定父候选 `9225db65b72a4dd242ccc9129c9bff45525402d9` [push 47518247408](https://github.com/ripotala2024/wcp-service/actions/runs/47518247408) / [PR 47518252508](https://github.com/ripotala2024/wcp-service/actions/runs/47518252508) 均三个 job completed/success。实际 host 145668528474 / 145668545586 原始日志各 339 HTTP/集成（332+7 roundtrip），71 Chromium，EXACT_SOURCE_TO_API_FIELDS、IMMUTABLE_STORE_REPLAY、SEARCH_REOPEN_VIEWER、TENANT_AND_WRITE_DENIALS、NO_ADOPTION_OR_REVISION_CHANGE、ROUNDTRIP_NO_ADOPTION、STOP_CONFIRMED、SYNTHETIC_FIRST_LOOP_PASS。真实来源原生持久化/HTTP 明确 NOT_RUN，未偷换为 PASS。

新增[固定父候选 evidence index](evidence/verification-9225db6.json)，按 dev-verify/v1 记录两轮 CI 完整三 job 清单、真实宿主/浏览器、必须项的未运行或阻塞、具体责任及后续条件。CI 必需项按当时 workflow 定义，未读取真实 branch-protection policy；该索引绑定 9225db6，不把历史证据移植到新 HEAD，也不是验收/发版批准。完整 evidence CLI 暂未运行，required 非 PASS 门禁保持，不提交原始日志/受保护数据。仅记录已观察事实，保留 AC-03/06、AC-14、视觉、分支保护及完整 Harness 阻塞。

固定 Harness 源仓库仍不可直接完整检出。本轮选择在研发测试工具中保留**仅原版 validate-mvp-contract.mjs 与唯一 contract-json.mjs 依赖**的逐字节上游快照（固定 commit `b7b1f6fb743d6cfbe3339b5046d402001e2c9663`），不复制整个 Harness 或自行实现校验规则。manifest 固定来源路径、Git blob SHA-1、长度；Node 启动原生 CLI 前先验证两文件普通文件属性/长度/哈希。新增 --pinned-validator 路径，保留原有完整干净固定 checkout 模式。core CI 调用原生 MVP validator，检查实际 mvp-base/architecture/prototype-baseline，失败即失败，不修改批准契约/frontmatter；原生输出 validationScope=mvp-contract-mechanics、hostVerification=NOT_RUN 为原工具语义，不能代替宿主实测或全量 dev-verify。新快照和 native CLI 尚待本候选 CI 实测，未宣称 PASS。完整 Harness 授权检出、原生 evidence handoff、独立 dev-review、真实原文件原生回读、行业金标及完整视觉仍未闭合。D-041、AD-002 PROPOSED、Draft 不变。

## 43. 原生 MVP 机械校验实测与 evidence 原生门禁回归候选（2026-12-05）

固定父候选 `07ace623e0ee88dc558c0761e61e2a1fece556fc` [push 47518836235](https://github.com/ripotala2024/wcp-service/actions/runs/47518836235) / [PR 47518840797](https://github.com/ripotala2024/wcp-service/actions/runs/47518840797) 的 core job 145670371376 / 145670385920 实际通过两文件 Git blob 完整性与原版 Node MVP validator（status PASS、errors []、validationScope=mvp-contract-mechanics、hostVerification=NOT_RUN），前端 job 均 success。原 PR host 145670385829 因 Maven Central 429 maven-resources-plugin 3.3.1 未能解析，未进入业务运行，不能宣称该次全绿；push host 在本记录准备时仍运行。保留原失败及候选身份，不更换依赖、不放宽业务验证。

本轮沿 §42 已选择的最小固定上游快照方式扩充原版 evidence validator 的静态/动态 import 与 schema 依赖闭包，合计 16 个固定 blob（含原 MVP validator），来源仍 `b7b1f6fb743d6cfbe3339b5046d402001e2c9663`，不复制整个 Harness 或修改上游规则。新 Git tree 中逐文件比对与上游 blob 身份；运行前逐字节验 hash/size。新增 check-pinned-evidence.mjs，使用历史索引 verification-9225db6.json 与其原候选 9225db6：先要求原生 validateEvidenceIndex 的记录有效性无错误，再真实调用原版 CLI，要求 exit 1、BLOCKED 且唯一原因 required verification evidence is not PASS；同时用另一实际候选 SHA 验证旧证据明确拒绝。此回归 test PASS 只证明原生阻断行为，不是全量 dev-verify 通过，不构造或过滤“绿灯”证据，不修改旧索引、不关闭未完成必需项。CI 新增原生回归步骤，待实际执行；完整 Harness 授权 checkout 仍可用于正式交付校验。review validator 是 evidence 的原版依赖，未执行独立 dev-review。真实原生来源持久化、AC-14、完整视觉/IME/辅助技术、分支保护策略及正式 review 仍未闭合。D-041、AD-002 PROPOSED、Draft 不变。

## 44. 冻结候选双轮验证、审查发现与 RV-01/02 修复候选（2026-12-05）

固定父候选 `925566c59ad35d2990d796d9cdb90c4019fbfc65` 的 [push 47519778767](https://github.com/ripotala2024/wcp-service/actions/runs/47519778767) / [PR 47519782786](https://github.com/ripotala2024/wcp-service/actions/runs/47519782786) 三 job 均 success。host 145673291458 / 145673304294 原始日志各 339 HTTP/集成、71 Chromium、STOP_CONFIRMED、SYNTHETIC_FIRST_LOOP_PASS；core 145673291614 / 145673304523 原版16 blob、MVP validator、历史 evidence 记录合法性、必须未 PASS 时 handoff BLOCKED、旧证据拒绝均通过。保留 §43 父 PR attempt 2 Maven Central 429 历史失败；不把原生阻断测试通过等同于 dev-verify 通过。

冻结审查范围 c3583e426b5665a5ee5bec33d7683c7d668595f3..925566c59ad35d2990d796d9cdb90c4019fbfc65，完整 Git tree 差异 105 个新增/变更文件，无删除。初步 host 风险审查 [PR comment 7438154497](https://github.com/ripotala2024/wcp-service/pull/2#issuecomment-7438154497) 发现 RV-01（high，确认写入后读取失败旧结果仍有效，实际 V8 局部控制流探针 RED）、RV-02（high，101 子目可写入但列表限100、计算拒绝，静态证据，未跑旧真实边界）、RV-03（medium，原生确认弹窗违反固定视觉契约）。未满足全范围独立审查和正式 Verify envelope，不签发 Review PASS/WAIVED。

本轮按已授权修复范围处理 RV-01/02。RV-01 套额/计算确认后先置 needsRefresh、清除旧报表并结束待确认命令，再读取真实数据；回读失败明确区分服务端已确认/读取失败，旧当前金额隐藏，编辑/套额/核价/预览/导出阻断，仅重新读取成功才恢复。旧修订的明确 409 也要求刷新。保持保存命令原持久化重放策略，未叠加自动保存或新 API。新增实际 Chromium 在原有报表/锁竞争回归之后，拦截真实 POST 已提交 200 后的 GET 并使其失败，验证计算/套额两条路径的失效/禁用/重新读取恢复及实际 MySQL 修订15、12次运行、2子目（原修订14/11运行检查仍保留），不重复提交。

RV-02 统一 ItemStore.MAX_ITEMS=100，在既有授权工程行锁及回执/修订检查之后、任何写入之前，以当前 locking read 检查子目上限，避免 REPEATABLE_READ 的早期授权快照；超限 422 CALCULATION_LIMIT，普通列表对历史超限明确失败而非静默截断，计算仍拒绝超过上限。新增真实100/101边界：独立合成工程99条→并发两请求争最后一席→200/409→新修订下超限422→新/旧回执重放→100条全部可读、300资源、修订100、100回执及数据库无副作用。仅研发既有容量限制，不代表正式工程规模或 SLA。RV-03 及 D-021 自动保存待后续修复；本候选新增真实测试尚未执行，不能提前关闭 RV-01/02。真实原生来源回读、AC-14、完整视觉与正式独立 review 仍阻塞；D-041、AD-002 PROPOSED、Draft 不变。

## 45. RV-01/02 新增回归首次失败及异步工程选择同步点修复候选（2026-12-05）

固定父候选 `05c2e2fb9ac62cf69ef0553c61857d42896021e8` 的 [push 47521392326](https://github.com/ripotala2024/wcp-service/actions/runs/47521392326) / [PR 47521396403](https://github.com/ripotala2024/wcp-service/actions/runs/47521396403) 两轮 core/frontend success、candidate-host-runtime failure。原始 host 145678326564 / 145678338856 均先完成旧 339 HTTP/集成、71 Chromium、参考回读与报表；新增 readback-failure-smoke 在 LOGIN PASS 后约100ms 报 AssertionError、count=1，未取得任何新增回读断言、容量专项、最终停止证据。原日志无失败行或断言值；不能声称 RV-01/02 已通过或已精确复现该 CI 失败。

依据固定源码 readback-failure-smoke.mjs L95–99 与 Workbench.tsx 受控 select/onChange 异步 load：测试原先 selectOption 后立即读取 select.inputValue，而 section 仅在多次 GET 成功后才 setSection；React 可在 busy 状态重渲染时暂时恢复空选项。最强假设为 L98 UUID 断言过早（时间与仅登录计数相符）；原日志不足以唯一确认，保留后续真实复测。最小改动先取 selectOption 实际返回的选项 UUID，再等待真实 VALID / 1425.60 / 工程量输入加载，复核 select 值及计算按钮已启用。保留所有 POST 真实成功、GET 中断、当前金额/报表/编辑禁用、重新读取、数据库无重复及容量断言。新增固定阶段和源码行日志（不打印响应/原始断言值/凭据/完整异常），便于下一轮定位。未修改业务代码、上限、数据库、依赖或扩大超时；RV-03 不在本次失败修复中叠加。新候选待真实 CI；RV-01/02 未关闭，AC-03/06、AC-14、完整视觉、正式独立 review 仍未闭合，D-041、AD-002 PROPOSED、Draft 不变。

## 46. RV-03 应用内确认弹窗预备修复（2026-12-05）

固定父候选 `ed099b6c2a30dbf0cc052745b084b8a35a7485a7` [push 47522784808](https://github.com/ripotala2024/wcp-service/actions/runs/47522784808) / [PR 47522789915](https://github.com/ripotala2024/wcp-service/actions/runs/47522789915) 在本轮预备时 core/frontend 均 success，push host 145682587951 正在执行，PR host 145682602876 依赖下载 HTTP 429、未进入运行。保持 §45 原失败与新复测边界，不提前关闭 RV-01/02。

本候选仅修 RV-03：按固定 visual-contract.md 的应用内弹层约定，新增可访问 HTML dialog/React 确认组件（非 window.confirm/alert/prompt），明确标题及描述，默认取消焦点，Escape 取消，关闭时恢复原触发器焦点（仍存在且可用时），单一待确认动作，不点击确认则不执行。工作台离开、冲突重新应用/放弃及清除本地会话使用同一组件；主页面通过工作台句柄请求退出，工作台请求进行中不得直接退出；有仅内存草稿/非保存待确认命令则明确提示可能丢失，已持久化增量和保存回执仍按账号隔离保留。保留浏览器 beforeunload 的系统离页保护（仅存储失败等原条件），不把它当作应用内确认弹层。无新业务模块、无自动保存变更、无服务器/API/数据库改动。

扩展原 draft-smoke 真实 Chromium：仅测试注入 localStorage 写失败，关闭/退出取消保留内存值并恢复焦点；待确认保存 journal 在取消退出及确认退出时保持；原冲突流程分别取消放弃、重新应用后核对原 journal 与服务器值，再通过应用弹窗明确确认重新应用；禁止出现原生 confirm/alert/prompt；保留原断网、丢响应、跨账号、冲突及数据库最终计数。新测试尚未运行，RV-03 未关闭；完整视觉/辅助技术、自动保存、真实原生来源/AC-14、独立 review 仍待闭合。D-041、AD-002 PROPOSED、Draft 不变。预备候选在父 CI 仍活动时不快进实施分支，以免取消父验收。

## 47. RV-01/02 双轮回归闭合与 RV-03 登录测试同步候选（2026-12-05）

固定 `ed099b6c2a30dbf0cc052745b084b8a35a7485a7` [push 47522784808](https://github.com/ripotala2024/wcp-service/actions/runs/47522784808) attempt 1 / [PR 47522789915](https://github.com/ripotala2024/wcp-service/actions/runs/47522789915) attempt 2 均三 job success，PR attempt 1 Maven 429 保留。原始 host 145682587951 / 145683676016 各351 HTTP/集成（339+12容量）、76 Chromium（71+5回读）、计算/套额确认后回读失败保护与恢复、实际100/101边界及并发、原回执重放、数据库无重复/超限、STOP_CONFIRMED、SYNTHETIC_FIRST_LOOP_PASS。RV-01/02 专项修复已实测通过，待正式独立复审，不表示行业/交付放行。

固定 RV-03 候选 `6cdefaf5d7891492844e98f8610c6a6df8e2dded` [push 47524076164](https://github.com/ripotala2024/wcp-service/actions/runs/47524076164) / [PR 47524080362](https://github.com/ripotala2024/wcp-service/actions/runs/47524080362) core/frontend success、host failure。原始 host 145686538220 / 145686550364 均完成旧240 HTTP、基础10与工作台35 Chromium；draft-smoke 实际通过 LOGIN、VOLATILE_DRAFT_CANCEL_AND_FOCUS、OFFLINE_SAVE_JOURNAL、SESSION_EXIT_PRESERVES_PENDING_JOURNAL，随后约20s TimeoutError、count=4。未取得其他账号重登、冲突确认及后续全部回归证据。原失败仅 e.name，无法唯一定位；不将部分通过标为整个 RV-03 PASS。

静态定位最强假设：新退出场景 clear() 会主动 refreshCaptcha()，原 signIn 随即 page.goto 并监听任意 randomImage 响应，旧页面请求可能与新页面 challenge/image 不一致；现有日志不足以确定具体超时点。最小修改限 draft-smoke 登录辅助：退出已到登录表单时不额外导航；其他场景先完成导航及初始验证码呈现，再显式刷新一次，等待该真实 GET 响应、返回图片与 DOM 完全一致并加载，随后原 Redis 测试专用验证码与真实登录/授权流程；增加登录 HTTP/业务成功断言、固定阶段及失败源码行（不输出验证码、图像、响应正文、令牌或原异常）。不改应用、登录接口、会话机制、业务预期或超时，不减少原草稿与焦点验证。新候选待 CI 实测；RV-03 尚未关闭；D-021 自动保存不在失败修复中叠加。真实来源原生回读、AC-14、完整视觉与独立 review 仍未闭合，D-041、AD-002 PROPOSED、Draft 不变。

## 48. D-021 自动保存受控候选（2026-12-05）

父候选 `935b838ad6f03055f44364deaccd082610cc3972` [push 47525104239](https://github.com/ripotala2024/wcp-service/actions/runs/47525104239) / [PR 47525107734](https://github.com/ripotala2024/wcp-service/actions/runs/47525107734) 在本候选准备时 core/frontend success、push host 正在执行、PR attempt 1 Maven Central 429 未进入运行，已申请同 SHA 一次失败任务重试；未关闭 RV-03。父 CI 活动时不快进本候选，避免取消验收。

依据 D-021、§8.2、AC-10/12 和原 localDraft/幂等保存路径，增加工作台默认开启自动保存、可明确切换手动；有效增量停止变化约1500ms 后合并原 PATCH 命令，先核对本地 journal 的修订/内容/未确认状态，再持久化 commandId，沿原服务端授权/回执优先/CAS/事务/回读机制提交。自动保存期间同一工作台原 busy 锁继续禁用编辑，新增同步 running ref 防止定时和手动并发启动；对 VTable 未结束覆盖层编辑及输入法组合期间延迟，避免 Escape 撤销之前已提交。空缺/零仍按原语义；语法不合法、超过现有100条变更限制、存储失败、冲突、回读未完成或确认弹窗打开时不自动提交，提示暂停。离线保留无 commandId 增量；真实 online 转换允许一次原 pending 命令精确重试，不为丢响应生成新命令，不在网络错误后无限循环；旧修订明确冲突后保留原值并要求核对。重开会话恢复既有 journal 不立即自动发送（明确编辑/重新启用自动模式或手动保存，已待确认命令可手动原样重试；之后实际重连按原命令）。冲突重新应用后仍须显式保存，与已批准确认文字一致。默认开启并可切换手动是本次实现选择，1500ms 为研发参数，不承诺正式 SLA；不支持超100条原子批次拆分、跨标签页共享本地 journal 的并发协调、后台关闭页保存、离线核价或自动计算。已有手动保存、VTable、断网和并发回放显式选择手动模式，保留原断言及计数。

新增独立 Chromium autosave-smoke 在原100子目容量测试结束后运行，验证默认开启、三次修改合并一条真实 PATCH、离线不发请求、重连 CAS、真实已提交响应中断与下一次 online 原命令重放、非法草稿不提交、独立浏览器推进修订引发真实409/冲突保留且不重试循环、确认重新应用后仍需手动保存；最终真实 MySQL 修订105、5条保存回执及两子目数量。普通合成研发范围，不改变服务端行业配置或引擎、原数据/报表/容量检查顺序。新候选尚未运行；自动保存、IME专项及其他边界不得提前标 PASS。真实来源原生回读、AC-14、完整视觉与正式独立 review 仍未闭合，D-041、AD-002 PROPOSED、Draft 不变。

## 49. 自动保存与证据原生校验闭合、RV-05 回归及 RV-04 本地互斥候选（2026-12-05）

固定 `ff4ebc3040003786be4b861d1b1de76f029ce721` [push 47525834339](https://github.com/ripotala2024/wcp-service/actions/runs/47525834339) / [PR 47525840238](https://github.com/ripotala2024/wcp-service/actions/runs/47525840238) 三 job 均 success，原始 host 145692056435 / 145692073595 各 351 HTTP/集成、88 Chromium（含16草稿及8自动保存）、实际 DB 修订回执、STOP_CONFIRMED、SYNTHETIC_FIRST_LOOP_PASS。RV-03/D-021 合成范围实测闭合。新增固定候选 [verification-ff4ebc3.json](evidence/verification-ff4ebc3.json)，保留原历史索引和五项必需非 PASS；文档提交 a0ab4df9e9ee64af380896c5b9c571034c251e94 的 PR 47526771217 三 job success，host 145694940586 同样 351/88，push 受旧路径过滤未触发。

固定 `f55ff90cfb9ccd9f70dc9a2f95d61fff7ebfc7ba` [push 47527373965](https://github.com/ripotala2024/wcp-service/actions/runs/47527373965) / [PR 47527379409](https://github.com/ripotala2024/wcp-service/actions/runs/47527379409) 各三 job success。原始 core 145696807054 / 145696823348 确认16固定 blob、新旧证据记录原生合法性、必需项缺失 BLOCKED、过期证据拒绝；路径过滤补入 evidence 目录。原始 host 145696807079 / 145696823639 各351 HTTP/集成、89 Chromium，CONFIRMED_REPLAY_PRESERVES_REPLACEMENT_JOURNAL、DATABASE_REVISIONS_AND_RECEIPTS、STOP_CONFIRMED、SYNTHETIC_FIRST_LOOP_PASS。RV-05 同源替换 journal 在真实保存回执重放中保留，不把比较后删除视为原子互斥。

RV-04 本轮候选增加同源 Web Locks 协作式编辑权，按用户/企业/项目/单位工程草稿键独立，真实授权回读后申请；未取得锁或浏览器不支持时只读，禁止本地 journal 写、保存/自动保存、套额/核价，明确重新读取尝试接管。切换、卸载、关闭标签释放锁，保留原草稿、服务端 CAS/授权/回执。新增同一 browser context 双标签测试：持锁标签草稿保留，第二标签只读且不能提交，关闭持锁标签后重新读取恢复原草稿，无新增 DB 写。此机制只协调采用本实现的同源同浏览器标签；不提供跨浏览器/设备/用户或非协作写入的安全边界，不能替代服务端独占编辑，不宣称多人试用门禁完成。新候选未运行，不提前关闭 RV-04；RV-06 多接口一致性检查仍待加强。原生真实来源持久化/HTTP 明确 NOT_RUN，AC-14、完整视觉/IME/辅助技术、仓库策略及正式独立 review 仍未闭合。D-041、AD-002 PROPOSED、Draft 不变，不生产放行。

## 50. RV-04 双轮实测与 RV-06 并发回读候选（2026-12-05）

固定父候选 `91902cdb1395f8726105d9ebf974540068e789de` [push 47528185904](https://github.com/ripotala2024/wcp-service/actions/runs/47528185904) / [PR 47528190470](https://github.com/ripotala2024/wcp-service/actions/runs/47528190470) 均三 job success。原始 host 145699297449 / 145699309886 各确认351 HTTP/集成、92 Chromium（10+35+16+14+5+12），SIBLING_TAB_READ_ONLY_JOURNAL_UNCHANGED、TAB_CLOSE_RELEASE_AND_EXPLICIT_DRAFT_RECOVERY、DATABASE_REVISIONS_AND_RECEIPTS、STOP_CONFIRMED、SYNTHETIC_FIRST_LOOP_PASS。RV-04 在同源同浏览器协作式互斥范围实测闭合，不代表跨设备服务端独占编辑。

RV-06 候选先读工程身份、修订与方案版本，再读取依赖的子目、输入和历史，复核工程与输入快照标识、资源归属，并再次比较有界历史中的运行身份及 current 标志；VALID 必须对应唯一同修订、同配置/方案的 SUCCESS，非 VALID 不得有 current。当前工程重新读取失败时隐藏旧有效结果并阻断写入、计算和报表，成功回读方可恢复。新增真实 Chromium 在历史 GET 返回前由独立 context 发布同修订 SUCCESS，要求混合历史拒绝、重新读取恢复；真实数据库同修订两次成功、唯一当前指针、后续运行数精确核对。未改服务端事务或计价算法。该多接口检查并非数据库事务级原子快照，不宣称任意时点零延迟一致。新候选 NOT_RUN；真实来源持久化/HTTP、AC-14、完整视觉、服务端独占编辑、正式独立 review 及交付门禁仍未闭合，D-041、AD-002 PROPOSED、Draft 不变。

## 51. RV-06 双轮实测与 D-019 服务端租约存储预备候选（2026-12-05）

固定候选 `c15cc1ad9d0ae97ded93bdfd4901c84c8cf1273f` [push 47528850746](https://github.com/ripotala2024/wcp-service/actions/runs/47528850746) / [PR 47528856309](https://github.com/ripotala2024/wcp-service/actions/runs/47528856309) 各三 job success，原始 host 145701335222 / 145701352761 各351 HTTP/集成、94 Chromium（10+35+16+16+5+12），SAME_REVISION_MIXED_HISTORY_FAIL_CLOSED、SAME_REVISION_HISTORY_REFRESH_RECOVERS、DATABASE_REVISIONS_AND_RECEIPTS、STOP_CONFIRMED、SYNTHETIC_FIRST_LOOP_PASS。RV-06 在专项覆盖范围闭合，不宣称多接口读取具有数据库原子快照语义。

依据已确认 D-019、PRD RULE-10、data-model §10.3、logical-schema 的 fencing 要求，预备分支增加 V008 单位工程租约表及内部事务型 JDBC store。沿既有授权工程行锁先串行化，再读取租约；DB UTC 时间、120秒有效期为待验证研发参数；同用户同客户端重复申请可恢复响应，不同客户端不可接管有效租约。释放不删除持久化递增 fence，过期重新申请新 leaseId 与 fence；续期、释放、requireCurrent 校验服务端身份与准确 proof。V008 接入 disposable migration、ready 和重复迁移检查。现阶段无公开租约 API，无业务写入口租约强制检查，无前端续期；因此不具备服务端独占编辑能力。后续同一候选完整接入授权申请/续期/释放、全部套额/保存/核价的事务内 fencing 验证、旧命令幂等重放、失联恢复及真实双客户端反例；不允许保留未携带租约的新写入绕行入口。跨工程共享价率冲突保护仍独立。预备候选编译、V008 原生迁移、JDBC 方法及专项 HTTP 均 NOT_RUN。不得将存储代码提交视为多人试用放行。真实来源持久化/HTTP、AC-14、完整视觉、正式独立 review 与交付门禁仍未闭合。D-041、AD-002 PROPOSED、Draft 不变。

## 52. D-019 租约 API 与业务事务 fencing 接入候选（2026-12-05）

在独立预备分支新增 SectionEditLeaseService、三个显式 POST 租约申请/续期/释放端点、默认拒绝边缘路由的精准允许项。使用服务器身份和项目授权，不接受客户端指定 owner，响应不缓存；有效期冲突 409 EDIT_LEASE_OCCUPIED、失效 409 EDIT_LEASE_LOST。套额、保存、计算全部新命令在既有授权 section 行锁和原回执查找后、实际变更前调用 requireCurrent，proof 使用 X-WCP-Lease-Id / X-WCP-Lease-Fence，保留业务指纹与 CAS；已提交命令的原身份原内容精确重放只读返回原回执，即使没有旧租约也不产生新写入。不存在故意保留的旧无租约新写入口。新增 section-lease-smoke.py，包含真实认证、缺 proof 拒绝、同客户端申请重放、不同客户端及不同用户争用、不同工程并行、跨租户/未授权/只读角色拒绝、续期、disposable DB 强制过期、旧 proof 拒绝三类新写入、旧回执重放、释放不重置 fence、两客户端并发申请及 DB 无拒绝副作用；接入 syntax 检查与运行脚本。专项脚本及 API NOT_RUN。

本候选尚未接入前端申请/续期/释放与断网恢复，也尚未将原 HTTP/Chromium 回归全部适配新 proof 要求。原跨 context 竞态须显式交接租约或模拟失效，保留已有断言而非绕过写入保护。预备分支不快进正式实施分支，不启用未完成协议；正式 HEAD 仍为双轮已测 c15cc1a，下一步完成客户端及全部测试适配后再运行完整 CI。未关闭 D-019、OQ-06；真实行业来源/金标、完整视觉及正式独立 review 仍未闭合。D-041、AD-002 PROPOSED、Draft 不变。

## 53. D-019 服务端独占编辑全链候选与历史测试适配（2026-12-05）

在 §51/52 预备候选基础上完成前端 serverEditLease 管理器及工作台接入。每个内存工作台独立 clientId，不持久化 token、leaseId、fence；先确认真实工程授权并取得同源本地 journal 锁，再申请/续期服务器租约，随后读取并复核工程和历史。续期周期30秒、120秒服务端 TTL、客户端保守110秒单调时钟预算为研发参数；未取得编辑权仅可读取。主动关闭、切换、退出释放，pagehide 尽力释放，异常关闭由服务端过期接管；BFCache 恢复要求重新登录，不复活旧证明。断网仍可保留既有持权工作台的本地输入与原保存命令，不进行离线核价或新服务端写入；联网先续期，失效时暂停自动提交，显式重新读取/申请后复核修订，不静默覆盖；待确认命令仍可按原业务指纹精确重放，未提交且旧 revision 拒绝。租约 proof 只作为请求头，与幂等 body 分离；同源本地锁和服务端租约分别生效。只读客户端可查看回读时点的有效结果，报表仍经服务端当前指针检查。

原 Python HTTP 正反例通过显式真实租约适配；未删既有业务、CAS、幂等、容量、DB 行锁及授权断言。正常跨页面重开和客户端交接显式关闭/释放，异常断开及响应晚到专项只在 disposable DB 内按确切合成 section 将 expires_at 调至过去，保留真实 HTTP、fence、CAS 和运行数量。新增独立浏览器占用只读、失效重连自动保存暂停、持久化旧命令重新申请后 CAS 冲突；原同浏览器 journal、回执重放、晚到成功/失败及同修订混合历史仍保留。真实来源/参考拒绝测试持有有效租约，以保证验证的确是禁止采用，而非提前被租约拒绝。新增 V008 真实迁移、健康检查和完整 section-lease-smoke，所有新代码及适配后的全量 CI 尚 NOT_RUN。真实行业数据、AC-14、完整视觉、正式独立 review、共享方案的独立冲突及生产放行仍未闭合。D-041、AD-002 PROPOSED、Draft 不变。

## 54. D-019 双轮实测闭合与后台续期体验、失效结果保护候选（2026-12-05）

固定父候选 `ec84427359398e71b4a9a422c708e0fcdaed9a84` [push 47531278780](https://github.com/ripotala2024/wcp-service/actions/runs/47531278780) / [PR 47531282668](https://github.com/ripotala2024/wcp-service/actions/runs/47531282668) 均三 job success。原始 host 145708805400 / 145708816875 确认 V008 applied / already applied，SHA-256 58f93d16fc37223ec6fe41e7a88d037c35366338bba991f8c3582f67c103e4b7；各407 HTTP/集成（原351+服务端租约56）、96 Chromium（原94+跨浏览器只读/失效自动暂停2），不同工程并行、不同用户争用、fence递增、过期旧 proof 拒绝三类新写、无副作用、原回执只读重放、真实并发申请单胜者、原 CAS/行锁/历史/报表/自动保存全部保留、STOP_CONFIRMED、SYNTHETIC_FIRST_LOOP_PASS。D-019 单位工程服务端独占编辑在上述合成研发范围实测闭合；不是共享方案或多人真实试用全面放行。新增绑定该固定候选的 [verification-ec84427.json](evidence/verification-ec84427.json)，保留五项必需非 PASS，并将其加入原版 Harness 证据记录合法性/阻断/过期拒绝回归。

静态复核发现普通周期续期会暂时发布 checking，VTable disabled 可能关闭活动编辑器；另清洁状态失去已持有服务端租约后应隐藏先前当前结果直至回读。本轮修复普通续期在上个保守 proof 仍有效时保持编辑，不放宽 reconnect/过期/未知证明时的 fail-closed；实际续期失败仍进入只读，已持权后的 lost/unavailable 清除报表、暂停自动提交并要求重新读取。新增真实30秒周期续期 HTTP 持有响应期间 VTable 编辑器值、启用及焦点保持断言，以及 clean 工程断网失效隐藏金额、重新读取恢复验证；不修改 server TTL、fencing、CAS、命令或 DB 业务计数。新候选 NOT_RUN；真实来源持久化/HTTP、AC-14、完整视觉、共享价率冲突、正式独立 review 和发布仍未闭合。D-041、AD-002 PROPOSED、Draft 不变。

## 55. 续期优化双轮实测、编辑可访问性与授权参考验证清理门禁候选（2026-12-05）

固定父候选 `661a8d35be445ebf1630337a1fa936929591bd1d` [push 47531941038](https://github.com/ripotala2024/wcp-service/actions/runs/47531941038) / [PR 47531944790](https://github.com/ripotala2024/wcp-service/actions/runs/47531944790) 各三 job success。PR attempt 1 host 145710872366 Maven Central HTTP 429，未进入业务运行；同 SHA 重试成功，原失败保留。原始 host 145710861069 / 145712161086 各407 HTTP/集成（含56租约）、98 Chromium（10+37+16+16+5+14），BACKGROUND_LEASE_RENEW_PRESERVES_ACTIVE_EDITOR、LEASE_LOSS_INVALIDATES_CLEAN_CURRENT_RESULT、旧命令与 DB 计数、STOP_CONFIRMED、SYNTHETIC_FIRST_LOOP_PASS。归档 [verification-661a8d3.json](evidence/verification-661a8d3.json)，加入原生证据阻断回归，未将历史结果绑定新 HEAD。

新候选补组合输入生命周期保护：记录实际编辑节点，组合期间禁止手动/自动提交；正常结束恢复原防抖，失焦/节点异常消失保留本地增量并暂停自动提交，避免半成品误保存或永久卡住。新增 Chromium CDP 组合输入和显式中断事件注入测试，不宣称操作系统 IME 全量兼容。专业表格增加命名区域、操作说明、选中行播报；只读工程树增加原生子目选择入口，保持实际 UUID 与底部资源明细联动；补1440、1280、900px 桌面布局结构及截图检查，保留原视觉与业务断言，不宣称完整原型像素对照或读屏实测。

真实参考验证前补环境保护：原脚本 docker rm -f 可能遗留匿名数据卷；现在仅对本次创建且带 disposable 标签的确切容器 ID 执行 rm -fv，检查这些卷不存在，清理失败非零退出。普通本地运行不打印临时秘密，真实参考模式限制宿主诊断输出，显式源参数不完整在资源启动前拒绝。新增受控本地原生回读说明及退出/清理判据，不增加 CI 跨库凭据，不执行全局 prune，不声称物理数据擦除。新候选均 NOT_RUN。

本轮重新读取固定 wcp-docs 的 [18 号普通子目契约](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/业务与表关系梳理/18-普通子目最小闭环输入输出契约.md) 与 [19 号黄金样例目录](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/业务与表关系梳理/19-计算验收样例与黄金数据目录.md)。G-05 沿海预算普通子目/区域距离费率/报表明确尚未建立；既有内河算术、估算保存值与旧报表不合并成虚构金标。AC-14 仍需一个实际沿海预算固定工程及明确来源指纹，标准单位/工程量/基价与市场价、工程类别/区域/距离/费率及计取标志、逐费用基数/金额/舍入顺序、独立旧系统或专家核定输出、保存重开及报表同版本逐项对账。仅在这些条件明确后实施相应真实规则放行。原始文件持久化回读仍 NOT_RUN，完整视觉/辅助技术、正式独立 review、共享方案及发布门禁未闭合。D-041、AD-002 PROPOSED、Draft 不变。

## 56. 输入法、布局与清理实测闭合；项目第一部分工程费显式范围预览候选（2026-12-05）

固定父候选 `b8f6858e777df5ff8ae041d80171880e6883e95b` [push 47533253977](https://github.com/ripotala2024/wcp-service/actions/runs/47533253977) / [PR 47533257791](https://github.com/ripotala2024/wcp-service/actions/runs/47533257791) 均三 job success。原始 host 145714938704 / 145714951169 各407 HTTP/集成、102 Chromium（10+39+16+16+5+16）；AUTO_REAL_CHROMIUM_COMPOSITION_HOLDS_SUBMISSION、AUTO_INTERRUPTED_COMPOSITION_PRESERVES_DRAFT_AND_RECOVERS、WORKBENCH_DESKTOP_LAYOUT_AND_NARROW_FALLBACK、TREE_NATIVE_SELECTION_ACCESSIBLE_DETAIL、STOP_CONFIRMED、DISPOSABLE_STORAGE_REMOVED 与原业务回归通过。实际真实参考源仍 NOT_RUN，完整原型视觉及操作系统 IME/辅助技术仍未闭合。归档 [verification-b8f6858.json](evidence/verification-b8f6858.json)，加入原版证据合法性、阻断及过期回归。

依据已批准 FR-15、RULE-06、UJ-04、§1/12 和 data-model §10.3，开始项目第一部分工程费的明确选择预览。新增 GET/POST /api/v1/projects/{projectId}/summary-preview：在同一只读 REPEATABLE_READ 事务中验证服务端身份与项目授权，最多100单位工程（超限显式拒绝），读取当前输入修订、标准及价率版本、当前运行指针；仅固定合成配置同版本 SUCCESS 可纳入，未计算/失效/失败/不支持/不一致状态不显示有效金额。POST 要求非空互异 sectionId+runId 列表，逐项核对同企业同项目及确切当前运行；旧指针返回409，非有效结果返回422，越权403，不返回局部伪完整总额。精确 BigDecimal 只加已存两位合成单位工程总额，非行业项目舍入规则；无默认纳入，不实现方案互斥、二三部分费用、A/B/C/N/I/Total、冻结项目运行或项目报表出具。仅本次读取时点的只读预览，无 DB 写入，无新增迁移。页面为独立项目入口，全部未选，显式选择/范围变化隐藏旧预览、重新读取清空选择，列出已选成员及运行身份、未纳入数量、不可出具边界。已编写实际 MySQL/HTTP 与 Chromium 专项：独立合成两工程385.00/770.00、合计1155.00、未计算工程不纳入、旧运行与陈旧拒绝、跨项目/企业/用户拒绝、获授权 viewer、无写入副作用、选区变化和真实截图。新候选 NOT_RUN，不提前标记 FR-15/18/19 完成。D-041、AD-002 PROPOSED、Draft 保持，真实行业 G-05、项目正式汇总与报告冻结、完整独立 review 及发布门禁仍未闭合。

## 57. 项目汇总预览单轮实测、双轮不一致与边缘诊断候选（2026-12-05）

固定候选 `1bb874c3d9e6faa8d2ed9c4d3fb024d999c1f751` [push 47533998690](https://github.com/ripotala2024/wcp-service/actions/runs/47533998690) 三 job success，原始 host [145717246535](https://github.com/ripotala2024/wcp-service/actions/runs/47533998690/job/145717246535) 466 HTTP/集成、108 Chromium（新增59+6），SUMMARY_TOO_MANY_REJECTED 400、显式选择1155.00、授权/失效/旧指针、DB精确计数、STOP_CONFIRMED、SYNTHETIC_FIRST_LOOP_PASS 与 DISPOSABLE_STORAGE_REMOVED PASS。[PR 47534001993](https://github.com/ripotala2024/wcp-service/actions/runs/47534001993) core/frontend success，但 host [145717257055](https://github.com/ripotala2024/wcp-service/actions/runs/47534001993/job/145717257055) 在 SUMMARY_TOO_MANY_REJECTED 预期400实际500退出1，临时卷清理通过，后续汇总断言未执行。同 SHA 双轮不一致，汇总预览验收仍 BLOCKED，不能以成功轮覆盖失败轮。保留原版断言与 [verification-1bb874c.json](evidence/verification-1bb874c.json)。

静态复核 ProjectSummaryService 的 100 项上限抛 INVALID_INPUT 与空/重复范围使用相同异常路径；失败的 101 元素 JSON 超过 8 KiB。候选修复 CI-only Nginx 的请求体/响应临时目录及日志、PID 均绑定独立 -p 目录，显式8 KiB缓冲让大请求经过实际溢写路径；仅输出失败时的 method/status/upstream_status/request_length 有界元数据和固定临时目录权限错误标识，不记录请求内容或身份。此为根据不一致现象提出的环境加固与诊断，不宣称已证实原500根因。保留原失败用例，并加入100 distinct范围进入权限校验403、101 distinct范围400、重复超限400三项实际请求。新增候选尚待双轮实测；不改项目汇总业务规则，不降低验收门禁，不修改 Harness pin。待通过后再接入冻结批次与同批次报表。D-041、AD-002 PROPOSED、Draft 不变，行业及正式独立审查仍未闭合。

边缘诊断首次候选 `a3bb3462a212e1e62f9d8a92e425711513b01b81` 的 push [47534981862](https://github.com/ripotala2024/wcp-service/actions/runs/47534981862) / PR [47534986588](https://github.com/ripotala2024/wcp-service/actions/runs/47534986588) 的 core 在 bash -n 均 exit 2：替换程序把正则结尾的美元号与单引号解释为替换元字符，损坏 cleanup 片段。保留原失败日志（core 145720288521 / 145720302934），基于固定父版原脚本重新插入字面量并做原文本还原比对，其他部分保持不变。已知语法无效的候选无需继续其宿主运行，后续以新候选双轮实测为准。

### 57.1. 汇总预览双轮修复验收（2026-12-05）

固定候选 9b4fa4867216bfbf6948c9a344f62e4c2c5491b7：Push [47535122707](https://github.com/ripotala2024/wcp-service/actions/runs/47535122707) 与 PR [47535127645](https://github.com/ripotala2024/wcp-service/actions/runs/47535127645) attempt 2 均 completed/success，core、frontend、candidate-host-runtime 均通过。原始宿主日志 145720800082 / 145721520579 各469 HTTP/集成断言（汇总62）、108 Chromium（汇总6），大请求100/101项边界、宿主停止和卷清理均 PASS。PR attempt 1 宿主编译因 Maven Central HTTP 429 失败，保留 [原日志](https://github.com/ripotala2024/wcp-service/actions/runs/47535127645/job/145720815527)，不跳过门禁。早期 a3bb346 脚本转义失败亦保留；仅确认修复后的双轮通过，不将环境加固推断为唯一根因。证据见 [verification-9b4fa48.json](evidence/verification-9b4fa48.json)。合成预览阶段关闭，真实行业验收仍未关闭。

### 58. 项目显式范围冻结批次（实施候选，未验证）

基于已双轮通过的 9b4fa486 独立准备 V009，现纳入实施分支的新候选验证。冻结批次仅为 SYNTHETIC_FROZEN_SCOPE，issueAllowed 恒为 false，不产生项目总造价或当前成果指针。POST /api/v1/projects/{projectId}/summary-batches 接受 commandId 和有序 members（sectionId、runId）；同项目、租户、用户、commandId 与有序范围匹配才返回原批次，范围冲突拒绝。先锁授权项目与 grant，READ_COMMITTED 获取单条 SQL 的当前工程范围及精确运行快照，原子写入批次及成员；此语义是读取时点冻结，不承诺随后仍为当前核价。历史 GET 列表最多100项、hasMore 显示是否截断，详情只读持久化快照，重新核价或输入失效不得改变历史。成员保存名称、精确两位小数文本、输入修订、配置、价率及定额资源规则引擎构建版本；复合外键禁止跨企业/项目/工程引用。冻结使用已有创建权限与项目授权；读仍需当前读权限和 grant。预览与 XLSX 后续以同一批次详情为输入，不回读当前工程价格。V009、HTTP 回归（并发重放、冲突、权限、失效历史、DB 精确计数）尚未实测；未提升正式计价或行业验收状态。

### 58.1. V009 冻结批次真实双轮验收（2026-12-05）

固定候选 6857293df7ea2c68c8f319984082cdd1ceda394a：Push [47536210698](https://github.com/ripotala2024/wcp-service/actions/runs/47536210698) / PR [47536216052](https://github.com/ripotala2024/wcp-service/actions/runs/47536216052) 均 attempt 1 completed/success，core、frontend、candidate-host-runtime 全通过。原始宿主日志 145724115493 / 145724133146 各508 HTTP/集成（汇总101，新增冻结39）、108 Chromium；V009 首次及重复迁移，非法请求原子拒绝、并发精确回执、顺序冲突、越权及撤权、旧指针拒绝与历史读/重放不变、DB 精确计数、正常停止和匿名卷清理全部 PASS。证据见 [verification-6857293.json](evidence/verification-6857293.json)。仍仅为合成研发机制验证；未宣称冻结报表 UI 或项目 XLSX 已通过，未解除行业和正式交付门禁。

### 59. 项目冻结报表及真实 XLSX（实施候选，未验证）

在 V009 候选之上独立准备项目级冻结预览及 GET /api/v1/projects/{projectId}/summary-batches/{batchId}/report.xlsx。JSON 详情与 XLSX 都调用同一个授权且校验完整性的冻结批次读取方法；不回读当前工程，不产生正式成果。复用原单位工程 OOXML 封装、固定内部工作表名称与 inlineStr 精确文本；项目报表保留批次、范围哈希、纳入/未纳入数、冻结时间、成员顺序、全部版本和金额。前端显式预览后才允许冻结，保留同一次冻结重试的 commandId；历史查询和查看不改变范围或创建新批次；导出仅针对显示的冻结批次。若清空预览或重开，新的冻结是新的命令；不确定的旧命令应先查历史。真实 HTTP ZIP/XML 校验、全行金额顺序、授权撤销、输入失效后字节一致性及 Chromium 真下载已写入回归脚本，尚未执行；不承诺正式模板、数值单元格或行业出具。

### 59.1. 项目冻结报表及 Excel 双轮闭合（2026-12-05）

固定候选 688503a62403ba67dd3b9a0f2ed3a0b554586b1e：Push [47536990163](https://github.com/ripotala2024/wcp-service/actions/runs/47536990163) attempt 2 / PR [47536993127](https://github.com/ripotala2024/wcp-service/actions/runs/47536993127) attempt 1 均 completed/success，三 Job 全通过。原始宿主日志 145727650771 / 145726530585 各525 HTTP/集成（汇总118，新增报表17）、111 Chromium（汇总9）；实际冻结预览、历史重开、真实 XLSX 下载、ZIP/XML 精确批次与全成员版本和金额、撤权与跨范围拒绝、失效及重算后旧 XLSX 字节一致、DB计数、停止和匿名卷清理均 PASS。Push attempt 1 在拉取固定 MySQL 镜像时 Docker Hub token 服务超时，未进入业务测试，保留 [原日志](https://github.com/ripotala2024/wcp-service/actions/runs/47536990163/job/145726521892)，不改依赖或镜像指纹。证据见 [verification-688503a.json](evidence/verification-688503a.json)。项目所选工程费的单工作表合成冻结预览和单表导出机制闭合；正式项目模板、实际 Office 兼容、批量输出、行业与正式独立审查仍未闭合。前端冻结命令 ID 当前仅同一面板内重试保留，清空预览或重开后需先核对历史；不声称跨刷新待确认命令自动恢复。

### 60. 标准换算普通资源算术及基线重放（实施候选，未验证）

依据 FR-09/10、RULE-05、data-model §9，以及固定 wcp-docs@d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc 的 25-标准换算表关系、正式开发基线/主用资料/标准换算第二份《标准换算执行与组合重算规则》§2–9、11–14、第三份验收清单及系统重建方案《06-调整规则执行明细》R03/R05/R07/R08，先实现不连接真实业务的纯 JDK 普通既有资源重放算子。只接受一个子目实例的不可变资源基线、已经明确绑定目标及参数的单动作条件选择和显式四系数 XS。明确区分 +、-、连乘、原量增量式乘法、精确除法、非零字面量赋值及已求值表达式赋值；字面零删除、不存在资源、百分比/基价行条件、未知/冲突/未定序规则不执行；XS 仅改变普通人工/材料/船机量，保留已采用价格及特殊百分率、基价行。阶段1的正 sortNo 优先、同序保存 sequence、阶段4 XS；每次从同一 W 和完整有效选择重放，改参/取消不叠加或反除。开发边界：最多300资源/32单动作、输入16整数8小数、结果长度128、非整除无精度政策即拒绝，保留数学负值不承诺行业有效性。阶段1多动作、运行类型生成、互斥/联动、专业分段、辅助RoundWay、替换与新增、百分率费用及行业舍入全部不启用，仍按 OQ-03/04/16/17/19 核定。没有新 API/DB/UI、没有写入受保护来源数据，也不修改现有 SYNTH-BIGDECIMAL-1 计价。新增独立 core 编译/测试门禁覆盖参考算术、重放、改参、取消、阶段序、价格不变、特殊行豁免、反例；实际测试 NOT_RUN。此候选待冻结报表双轮闭合后进入原实施分支。

### 61. 二三部分费用受控算术参考（实施候选，未验证）

依据 FR-15/16、RULE-02/06 及固定 wcp-docs@d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc 的《09-项目汇总与报表关系框架》、正式开发基线业务资产《二三部分费用业务逻辑与规则说明》§4/6/7/8/10、主用资料系统重建方案《08-项目总概算规则明细》§12/15/16/17，新增纯 JDK ProjectFeeReference。只计算明确选中的参考 A 金额列表、B 有效科目树（子项优先，父保留输入不重复累加；叶子手填含0优先、或显式 A×比例参考式）、C 的手填预备费或显式(A+B)×比例、手填上涨、独立 N/I 与参考合计。无默认工程纳入、默认3%或缺项补0，不接受任意公式/跨专业分档/真实模板映射；保留精确数值，受控样例显示两位 HALF_UP，不批准行业舍入次序。只读纯算术参考结果 issueAllowed=false，不开放项目总价 API、报表、真实计价、保存或现行成果指针。明确受控算例 337311.62、A 增10000对应347611.62、剔除工程后的依赖重算、父子优先与恢复、手填零与缺失、重复工程/费用身份和循环拒绝。真实三阶段模板适用、完整方案范围、行业精度及非零黄金样例仍缺；OQ-03/04/16/17/19、AC-14 未关闭。独立新 core 测试 NOT_RUN，待报表门禁闭合后再纳入实施分支。

### 61.1. 两个纯计算参考内核双轮实测（2026-12-05）

固定候选 788592f41bdde31d1eba56fe385e4b0b6289242d：[push 47537929513](https://github.com/ripotala2024/wcp-service/actions/runs/47537929513) / [PR 47537933554](https://github.com/ripotala2024/wcp-service/actions/runs/47537933554) 均 attempt 1 三 job success。原始 core 145729457638 / 145729470140 各38原算术+51换算参考重放+42项目费用参考（共131），jdk-only main -> java.base；原始 host 145729457368 / 145729470143 各525 HTTP/集成、111 Chromium，V009 初次与重复、原业务/冻结 XLSX、STOP_CONFIRMED、DISPOSABLE_STORAGE_REMOVED PASS。归档 [verification-788592f.json](evidence/verification-788592f.json)，加入原版 evidence 校验回归。§60/61 仅纯内核验证闭合，不启用真实规则、保存、业务 API、项目总价及行业出具。真实来源原生回读依旧 NOT_RUN；AC-14、真实专业精度与模板、完整视觉、正式独立 review、发布门禁仍未闭合。

### 62. 冻结命令跨刷新恢复及本地协作锁（实施候选，未验证）

修复 §59.1 已知前端缺口：同用户/企业/项目的本地 journal 仅保存 UUID 命令及有序 sectionId/runId，不保存 token、名称或金额；写入并读回成功才允许发送新冻结，响应丢失、主动关闭、范围重读及重新登录保留原记录。恢复须显式点击、原样重放，不自动执行；成功且校验身份、范围、顺序、原预览金额（首次提交）后清除匹配记录。使用浏览器 Web Locks 序列化同源 journal 操作，不替代服务端 grant、命令回执或跨设备控制。损坏/不可访问/锁不可用时新冻结 fail closed；显式确认清除只清本地记录，不撤销服务端批次，提示先核对历史及重复冻结风险。新增真实 Chromium 丢弃实际已提交响应、刷新重新登录、原请求与批次 ID 对账、占用锁禁止 POST、取消清除及损坏记录保护；测试 NOT_RUN，旧冻结及报告回归保留。此为普通技术性缺口修复，不新增计价规则或批准行业出具。

### 62.1. 冻结命令跨刷新恢复真实双轮验收（2026-12-05）

固定候选 44543bb1794249dd8e3253332513fa7fa0b1f6be，Push [47538702121](https://github.com/ripotala2024/wcp-service/actions/runs/47538702121) / PR [47538708996](https://github.com/ripotala2024/wcp-service/actions/runs/47538708996) 均 attempt 1 三 job success。原始宿主 145731847988 / 145731870431 各525 HTTP/集成、116 Chromium（项目汇总14，新增5），实际已提交响应丢失、原样恢复、并发本地锁拒绝、损坏记录阻断、DB冻结批次3/成员5、停止与临时卷清理均 PASS。归档 [verification-44543bb.json](evidence/verification-44543bb.json)。仅同源浏览器待确认命令恢复，不宣称跨设备协调或行业验收。

### 63. 合成普通子目 XS 只读试算衔接（实施候选，未验证）

基于 §60 纯内核，增加 POST /sections/{sectionId}/items/{itemId}/xs-preview，严格五字段（期望修订、四系数文本）；已授权读用户可在 REPEATABLE_READ 中读取确切子目及已保存资源和价率版本，不需要编辑租约，不允许客户端资源或金额。固定 SYNTH-COASTAL-BUDGET-01 / SYNTH-ARITH-001 及三种普通资源，使用内核从原始耗量逐次重放，返回原量、合并系数、精确试算量和不变采用价；SYNTHETIC_XS_PREVIEW_ONLY / issueAllowed=false，不保存、不计算造价、不修改当前运行或冻结历史，不设 V010。工作台仅已同步选中普通子目显示独立试算，参数变化或切换子目清除旧结果，不自动提交，脏草稿隐藏，校验响应作用域及版本。系数初值显式可见1、输入预算沿纯内核，非行业默认值或精度批准。HTTP/数据库测试含修改参数、零、越权、旧修订、非法输入、当前金额及修订无副作用，Chromium 检查实际试算及参数/子目隔离；NOT_RUN。真实规则绑定、已采用调整持久化、核价引擎接入、行业来源与金标仍未闭合。

### 63.1. 合成 XS 只读试算双轮闭合（2026-12-05）

固定候选 94ca6c97bb452d836efd793150993aba574cd20d：Push [47539623338](https://github.com/ripotala2024/wcp-service/actions/runs/47539623338) / PR [47539628348](https://github.com/ripotala2024/wcp-service/actions/runs/47539628348) 均 attempt 1 三 job success。原始宿主 145734709266 / 145734725355 各551 HTTP/集成（汇总144，新增XS26）、118 Chromium（工作台41，新增2；汇总14）。读取实际保存基线、三资源0.4/2/0.2→1.2/1.5/0.3、改参从原量恢复、显式零、权限与版本拒绝、输入/价率/当前运行不变、浏览器参数与子目清除、停止和卷清理 PASS。归档 [verification-94ca6c9.json](evidence/verification-94ca6c9.json)。真实行业规则、已采用换算与正式输出仍未闭合。

### 64. 合成 XS 采用与冻结追溯（实施候选，未验证）

基于 §60/63、FR-09/10/14、RULE-05、D-019/021，采用既有 PATCH inputs 原子保存，新增 SET_XS（明确 ENABLED 四个非负十进制因子或 DISABLED 四空值），同一子目实例一份有效选择。既有 receipt 指纹不变，新命令包含四系数规范值；沿已有企业/项目授权、section 行锁、编辑 fencing、CAS、修订和价格/费率版本保护。V010 仅固定合成普通子目，当前选择可替换/撤销，原定额标准不变；另建运行内冻结的选择和资源原量/倍率/有效量。不得在有效选择尚未纳入核价、历史追踪、报表、前端草稿恢复与专项测试前快进实施分支。当前为存储与输入准备，后续 §64.1–64.3 补足核价、界面、测试后触发双轮；真实标准条件/专业换算及行业精度均未放行。

### 64.1. 合成采用后的核价与运行快照（预备候选，未验证）

复用 §63 同一原量重放实现；有有效 XS 时核价读取固定标准耗量和已保存四系数，计算输入使用有效耗量，不再次叠加或修改原量/市场价。普通运行仍 SYNTH-RULE-1 / SYNTH-BIGDECIMAL-1，有采用记录的新运行标记 SYNTH-RULE-XS-1 / SYNTH-BIGDECIMAL-XS-1（不代表正式标准版本），原有合成金额舍入机制不变。核价事务内原子持久化冻结子目四系数、采用修订与各资源原量/倍率/有效量，失败运行也保存已捕获快照；历史读取只读运行冻结记录，检查精确资源关系与引擎配对。单位工程预览/Excel 增加冻结调整明细；项目汇总仅接受上述两组准确配对并保存原版本及运行 ID，不重算冻结成员。真实行业规则、其他调整类型、专项取费及输出仍未启用。尚待前端草稿与完整专项测试接入，不快进实施分支。

### 64.2. 合成换算草稿、恢复与显式采用（预备候选，未验证）

复用既有 localDraft、编辑锁、保存与重试路径。试算无写入，只有“采用合成换算为草稿”才记录 SET_XS；四系数为一个子目实例的原子变更，沿现有 D-021 手动/自动保存，未同步即隐藏旧当前金额，撤销或还原已保存选择仍经草稿。只读用户不可采用。重开恢复已保存四系数及未同步原命令；冲突核对四值，不默默叠加。计算详情展示冻结原耗量、合并倍率、有效量及采用修订。现仍为合成开发边界，尚待专项真实 HTTP/Chromium 验证。

### 64.3. 合成 XS 全链回归候选（预备，未验证）

新增独立实际 HTTP/MySQL 与 Chromium fixture，避免改变原汇总、工作台等精确计数。两个同定额实例分别 Q250/Q100，基础539.00；仅第一实例采用四系数1.5/2/0.5/1后772.75、改人工1后607.75、撤销539.00。试算、采用、租约、修订及幂等、越权/重复/非法参数、标准原量及价率不变、冻结三资源追踪、单位报表 XLSX、项目汇总及旧冻结 XLSX 不变；浏览器实际采用草稿、关闭重开、手动保存、运行追踪、另一实例不受影响、撤销/还原、数据库精确修订及冻结记录数。当前全链代码与测试已准备但 NOT_RUN；只有 §63 双轮验收闭合后才纳入正式实施分支。

### 64.4. 合成 XS 采用及冻结追溯真实双轮闭合（2026-12-05）

固定候选 0e75f6d800f71f18cc40724de424d2e72467927b：Push [47540566489](https://github.com/ripotala2024/wcp-service/actions/runs/47540566489) attempt 1 / PR [47540571414](https://github.com/ripotala2024/wcp-service/actions/runs/47540571414) attempt 2 三 job completed/success。PR attempt 1 [原失败](https://github.com/ripotala2024/wcp-service/actions/runs/47540571414/job/145737676427) Maven Central HTTP 429，未进入业务运行，保留记录并按原依赖重跑。原始宿主 145737660226 / 145738252056 各630 HTTP/集成（XS采用79）、125 Chromium（XS采用7）；V010 首次/重复迁移 SHA256 4a4aee5a4dbb7351d6f0dad099561cdbe49e2aa29c4ad07d9b7c5c380a913131；授权、租约/CAS、回执重放、两个实例隔离、539.00→772.75→607.75→539.00、原标准/价率不变、冻结原量/倍率/有效量及采用修订、单位报表/Excel、历史项目冻结 Excel 字节不变、浏览器草稿重开及撤销、DB精确快照、停止及临时卷清理均 PASS。归档 [verification-0e75f6d.json](evidence/verification-0e75f6d.json)。仅固定合成 XS 机制；真实标准条件及行业计价、金标、正式验收仍未闭合。

### 65. 冻结范围二三部分费用参考试算（实施候选，未验证）

依据 §61、FR-15/16、RULE-02/06 及固定 wcp-docs 主用资料《08-项目总概算规则明细》§12/15/17，连接已授权的冻结所选工程费批次与纯计算参考内核。POST /projects/{projectId}/summary-batches/{batchId}/fee-reference-preview；不接受客户端 A、成员、金额结果、规则或模板。先读既有冻结批次（包括仍有授权的历史批次），核对合成配置及规则引擎配对；仅使用不可变成员金额。显式输入 B 有效节点树，父子优先与手填/参考比例模式沿纯内核；C 手填或显式(A+B)×比率，物价上涨/N/I 必须明确手填（含合法0），无默认3%、缺失补0、行业公式或隐含纳入。严格字段与有限节点/深度/十进制范围，精确值和两位参考显示分别返回。SYNTHETIC_FEE_REFERENCE_ONLY、issueAllowed=false，标记选中/未选范围、批次和 hash，绝不产生当前项目总价、冻结费用成果、报表或写入。仅为受控试算，未执行；等待 V010 候选通过后继续前端/专项验证。不以该切片关闭真实行业科目、模板、规则、舍入或金标门禁。

### 65.1. 冻结范围费用参考界面与回归（实施候选，未验证）

冻结批次详情内独立、默认收起的参考试算，显式输入 B 参考项（最多20平级自定义行，非正式科目；后端支持有界树）、C 手填/比例、上涨费/N/I；首次所有金额为空、比例无默认，必须填写或明确0。参数变化、清空、切换/关闭批次隐藏旧参考结果；仅显示授权原批次及精确/两位参考值，不保存、不输出项目费用 Excel、不改变已验证第一部分报表。新增 HTTP 父子优先、参考公式精确值1313.5465→1313.55、手填0、权限/撤权、异常字段/深度/节点数、旧冻结历史及数据库无写入；Chromium 显式输入、零值、重置测试。预备代码 NOT_RUN；不声称二三部分正式业务完成。

### 65.2. 费用参考试算浏览器定位修复候选（未验证）

固定候选 70ddc8fdabf30c967d5e3d8686457ee86d3efa33 的 Push [47541371431](https://github.com/ripotala2024/wcp-service/actions/runs/47541371431)，core/frontend success，宿主 [145740167343](https://github.com/ripotala2024/wcp-service/actions/runs/47541371431/job/145740167343) 已通过汇总172项（新增费用参考28）及既有前序真实 HTTP/Chromium，到 project-summary-smoke.mjs:107 的 FEE_REFERENCE 阶段精确 getByLabel('取值方式 2') 超时。未取得完整宿主通过；保留失败。最强静态假设为隐式 label 包裹 select/option 导致可访问名称与精确定位不匹配（原日志不足以证实唯一根因）。对两个下拉显式 aria-label，使用精确 combobox 角色定位、等待第二行可见、核对选值及实际 POST 状态；分阶段日志，保留全部金额、范围、零、重置、授权及无写入断言，不扩大超时或改公式。此为最小修复，需同 SHA 双轮实测闭合。原 PR 47541376580 运行结果须独立保留；后续批量 Excel 候选不得覆盖修复。

同 SHA PR [47541376580](https://github.com/ripotala2024/wcp-service/actions/runs/47541376580) 宿主 [145740183779](https://github.com/ripotala2024/wcp-service/actions/runs/47541376580/job/145740183779) 亦在 FEE_REFERENCE line=107 超时；两轮均完成172项汇总 HTTP（新增28），后续 XS采用专项及完整浏览器总数未到达。证据归档 [verification-70ddc8f.json](evidence/verification-70ddc8f.json)，保留 FAIL，修复候选不得继承未执行的通过证据。已确认两轮失败后推进最小修复，不叠加批量输出。

### 65.3. 冻结范围费用参考试算双轮闭合（2026-12-05）

固定候选 d00578bd857aa195b4e27194683cd3f0910a6cbb：Push [47542182127](https://github.com/ripotala2024/wcp-service/actions/runs/47542182127) attempt3 / PR [47542188348](https://github.com/ripotala2024/wcp-service/actions/runs/47542188348) attempt2 三 job completed/success。Push attempt1 [145742715552](https://github.com/ripotala2024/wcp-service/actions/runs/47542182127/job/145742715552)、PR attempt1 [145742735492](https://github.com/ripotala2024/wcp-service/actions/runs/47542188348/job/145742735492) Maven Central 429，Push attempt2 [145743596459](https://github.com/ripotala2024/wcp-service/actions/runs/47542182127/job/145743596459) JEECG 制品连接超时，均未进入真实宿主业务测试；原依赖、TLS、门禁不改。原始宿主 145744393923 / 145743609142 各658 HTTP/集成（汇总172，新增费用28；XS79）、127 Chromium（汇总16，新增费用2；XS7），真实 POST、明确选择、精确参考金额/合法零/重置、原冻结历史及 DB 计数、XS 回归、停止和临时卷清理均 PASS。归档 [verification-d00578b.json](evidence/verification-d00578b.json)。修复后的候选双轮通过，不将静态可访问名称假设声称为唯一原始根因。仅合成参考，不开放正式二三部分、总价或出具。

### 66. 工程及项目 Excel 显式批量输出（实施候选，未验证）

依据 FR-18/19、D-022、feature-map §5 及 OQ-03/07，补独立单表之外的有界合成批量机制。选择“分文件 ZIP”作为研发切片，不视为正式合并/分文件策略裁决。POST /projects/{projectId}/section-reports.zip 接受有序 sectionId/runId；同一只读 RR 事务先验证项目授权、全范围及每个当前有效成功运行，后读取相同单表冻结 trace，逐项核对修订/配置/价率/规则/引擎/构建/金额身份。POST /projects/{projectId}/summary-reports.zip 接受有序互异 batchId，逐个经现有授权冻结读取，不要求仍为当前工程结果；同一项目不同批次即使范围重叠也只分别输出，不合并或重复计总金额。复用 SyntheticReportXlsx 单表实现，按固定顺序和 UUID 文件名（不使用自由文本路径）输出真实独立 XLSX，ZIP 仅在全部成功后返回，错误整批拒绝，不产生永久工件或 DB 写入，不重新计算，不混入 §65 参考费用结果。每次最多20份、单文件8MiB、合计/ZIP24MiB 为暂定研发预算，非生产 SLA；无自动全选。仅后端预备，待界面、HTTP/Chromium 专项齐备且 §65 双轮通过后纳入实施分支。正式适用模板、Office 客户端、具体批量组织政策及行业验收仍未闭合。

### 66.1. 批量 Excel 前端与回归（实施候选，未验证）

汇总预览后允许下载所选当前有效单位工程 Excel ZIP；历史批次独立勾选（无默认选择，最多20），可输出所选历史报表 ZIP；新读范围/历史重置选择，失败不创建假成功文件，单位工程导出失败隐藏旧预览，服务端重新检查有效性。原单表及冻结恢复路径保留。HTTP 对比每份真实工作簿与单表的字节/顺序、内外 ZIP 和 XML、授权/撤权/陈旧/错误范围整批拒绝、重复及20上限、数据库无写入；Chromium 实际下载单位工程包及一个/两个冻结批次包。仅合成分文件机制，实际未运行；正式报表模板和批量组织政策仍未关闭。

预备分支同步 §65.2 修复及原失败记录，补 Chromium 实际下载文件的内外 ZIP/XML 解析及精确文件数量、名称、选择顺序。仍需 §65.2 同 SHA 双轮闭合后再接入。

### 66.2. 单位工程及历史项目 Excel 批量输出真实双轮闭合（2026-12-05）

固定候选 6dc219fbd6ddb006a304ca3ec25a2dd0d61b2c65：Push [47544644066](https://github.com/ripotala2024/wcp-service/actions/runs/47544644066) / PR [47544648533](https://github.com/ripotala2024/wcp-service/actions/runs/47544648533) attempt1 三 job completed/success。原始宿主 145750416308 / 145750431322 各690 HTTP/集成（汇总204，新增32；XS79）、130 Chromium（汇总19，新增3；XS7）；实际分文件ZIP与单表逐份字节一致、顺序/文件名/数目和内外ZIP/XML、当前指针/陈旧/待算/非法范围/限额/撤权整批拒绝、零写入、真实浏览器单元与历史多批下载、原回归、停止及临时卷清理 PASS。归档 [verification-6dc219f.json](evidence/verification-6dc219f.json)。仅合成分文件研发机制闭合；FR-18/19正式模板适用、真实行业取数、Office客户端及生产资源预算仍未通过对应验收。

### 67. 真实沿海预算取费来源结构清查（实施候选，未验证）

固定 wcp-docs@d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc 发布数据/标准规则-v0 的11文件 blob/字节清单（依据、关联、费用、费率标准/项目/条件/单元、工程类别及3精度文件）；新增离线 coastal-fee-source-audit.mjs，复用原 CSV 解析器，只读审计 CN.19Water.Coastal.JJB 的阶段1与 CN-19Water-Coastal-FL 的结构，明确 raw 复合键重复、树父引用/循环、条件/费率/类别引用、代码错配、缺失费率和可发布标记；仅输出固定身份、计数和结构状态，不输出原公式及费率值，不写源或 DB，不执行公式，不推断费率命中。普通 CI 仅作者合成结构反例；实际原文件须显式授权目录、文件类型/字节/Git blob SHA 校验。源包“可发布”是来源行状态，并非本系统可采用或出具批准。即使 STRUCTURE_OK，adoptionAllowed/calculationAllowed/issueAllowed 恒 false；OQ-02/03/04/16/17/19、G05、真实原生回读及正式模板仍独立阻断。此切片不修改任何行业规则。代码未运行，实际固定源观察和可重复验证待后续归档。

### 67.1. 固定真实资产结构观察（2026-12-05）

已实际从授权 GitHub connector 读取全部11文件完整内容，独立 UTF-8 重编码及 Git blob SHA-1（abc 自检通过），全部字节数/哈希精确匹配；原样提取当前 b9325c44d67c072525387099b043712062487e13 的 parseCsv 和 inspectCoastalFeeSources 纯逻辑在隔离 V8 执行，STRUCTURE_OK。沿海预算依据1条、费率标准1条、启用关联1条；费用定义26、费率项目15、条件9、费率单元1428、工程类别42。6维原始费率复合键无重复；父链无孤儿/循环、条件/类别/费率项目引用及代码匹配无异常、费率非空十进制、所选行发布状态一致；504单元填工程等级或距离、126填所在地。基数类型计数 -1:6、0:5、1:8、6/7/8/9各1、空3。详见 [coastal-fee-source-structure.json](evidence/coastal-fee-source-structure.json)，只保留结构/计数/指纹，无源费率值或公式正文。不等于运行语义；例如 raw 复合键唯一并不证明动态条件筛选唯一或距离分段正确，空基数类型不得自动归零。发布说明明确 v0 尚不可出具、项目表/模板未入包；原文提供精度默认和中值远离零/逐项后求和观察，仍需 OQ-16 的实际适用精度及独立旧输出对拍，不能直接替代正式验收。实际文件系统原生 CLI 与授权 DB/HTTP回读均 NOT_RUN。G-05 明确尚未建立；不生成虚假沿海预算金标。

本地有权原始目录可执行 `node backend/host/tools/coastal-fee-source-audit.mjs "$WCP_AUTHORIZED_REFERENCE_DIR"`；此仅结构清查。真实原生参考回读仍用已有 `WCP_VERIFY_PINNED_REFERENCE=1 WCP_AUTHORIZED_REFERENCE_DIR=... bash backend/host/verify-dev-runtime.sh upstream`，不通过普通 CI 自动复制保护数据或注入跨库凭据。此结构审计候选现纳入原实施分支，合成 Node 测试待新候选 CI。

§66 双轮实测闭合后，结构审计工具、合成测试、实际来源观察及 §68 纯候选匹配纳入实施分支，待新候选双轮验证。

### 68. 原始费率候选匹配及歧义诊断（预备，未验证）

承接固定业务资料《07-施工取费规则明细》§6、《12-价格与费率关系框架》§7/8/11、FR-12/14、OQ-03/04/16/17。真实沿海15费率项目中2父汇总、2叶子无费率单元、其余11叶子有单元；9条件行声明 FeeRateName/GcType/Gcszd，实际存在不带距离/所在地及带原始档位/区域的两种行形态。新增 JDK-only RateCandidateReference：标准/费率项目/费用代号/子目费类/FeeRateName 五项身份严格相等，距离档/区域/其他条件为明确原始字符串（空为明确源空值，null拒绝），输出精确与潜在通配候选、区分唯一精确/精确与通配共存/重复精确/仅通配/无匹配。原始百分数按十进制移动两位提供参考比例，显式0不回退；不擅定最大100%、不换算实际公里到档位、不推断默认费率、不任取第一条或加载顺序、不生成有效工程费率。来源身份去重、最多3000行，按固定ID排序结果，精确匹配不等于业务适用性。所有 adoptionAllowed/calculationAllowed/issueAllowed=false，未接 API、DB或实际引擎。新增独立合成 core 回归，NOT_RUN；原标准实际条件映射、通配裁决、插值、手工覆盖、正式核价与金标仍阻断。

### 68.1. 原始键候选重叠及参考类型诊断（预备，未验证）

扩展 §67 的聚合审计：只针对源中已存在的 raw key，检查同五项身份下可因空维度形成的潜在通配重叠、原百分数/键形态、sourceId重复、合法零、同名费用与费率身份；结构成功与候选政策独立，不将重叠自动裁决为唯一有效费率，不将未出现在原始数据的实际工程输入算作已覆盖。新增合成重叠/零反例，实际 Node 未运行；后续对固定完整源执行同一纯函数并记录统计而不输出原始费率。

### 68.2. 真实固定 raw key 统计观察（2026-12-05）

实际读取与 §67.1 相同11个固定 blob，connector blob ID 精确匹配；其原始字节/哈希已在 §67.1 独立核对。本轮 V8 执行 7f8fc51b230b4ab737050b124fa06fdcba48a9d1 原样 parseCsv/inspectCoastalFeeSources 纯逻辑：924个五身份组，1428个实际 raw key 无潜在通配重叠，581条合法零费率，来源ID重复/参考百分数形态不兼容/原始键形态不兼容均0；26费用定义中17非空表达式，15费用代号亦出现于费率项目。见 [coastal-rate-candidate-structure.json](evidence/coastal-rate-candidate-structure.json)。仅对已存在 raw key 观察，不能外推任意实距、区域、空条件、默认优先级或不存在费类；不声称Java执行、真实费率选择或原生回读已通过。下一切片准备授权只读费率候选持久化与端到端验证，真实源仍显式授权，普通CI只用合成夹具。

### 68.3. 源结构审计及费率候选纯内核双轮验证（2026-12-05）

固定候选 8667a5cfbd4909e54444c16ccb77d897de98d99a：Push [47545477882](https://github.com/ripotala2024/wcp-service/actions/runs/47545477882) / PR [47545482606](https://github.com/ripotala2024/wcp-service/actions/runs/47545482606) attempt1 三 job completed/success。原始 core 145753017098 / 145753033412 各168 JDK-only断言（新增37）及6项 native Node 合成结构测试全部通过，main -> java.base；原始宿主 145753017224 / 145753033710 各690 HTTP/集成、130 Chromium，旧批量输出/费用试算/XS/冻结恢复、DB计数/停止和临时卷清理 PASS。归档 [verification-8667a5c.json](evidence/verification-8667a5c.json)。§67.1/68.2 真实源统计是固定 blob V8纯逻辑观察，非实际源原生Node、Java存储查询或正式费率匹配验收。

### 69. 真实来源原始费率候选只读快照（实施候选，未验证）

V011 专用 wcp_rate_reference_snapshot 以 tenant/config/evidenceKind 隔离，真实固定源 REFERENCE_ONLY 与作者 SYNTHETIC_TEST 完全分开，不允许互相回退。仅显式授权11原文件全哈希/结构及参考类型校验后映射原始费率项目、类别及1428单元（sourceId/完整原始键/原百分数）；不存费用公式，未修改 V007、公共标准及已采用工程价率。实际数据不提交源代码、不自动下载；离线 operator 拒绝非 disposable DB，以精确 JSON UTF8 文本及 SHA256 存储、同指纹重放/冲突拒绝、2MiB/3000条预算，DB 检查真实/合成来源和不可采用/计算/出具状态。普通 CI 仍只用独立作者夹具，真实 native roundtrip 须显式目录。此为存储准备，需补授权查询与 Java 原始候选匹配、真实 HTTP/DB 测试及界面后才允许进入实施分支；当前 NOT_RUN，真实行业费率采用与执行未放行。

### 69.1. 授权费率原始候选查询（预备，未验证）

独立 RateReferenceCatalog 端口、Jdbc 快照读取及应用服务；每次检查当前 tenant 读权限、固定 REFERENCE_ONLY 配置禁用旗标、完整 UTF8 payload SHA256、严格 Jackson 记录字段/来源、项目/类别关系与原始候选行类型。GET /standards/REF-COASTAL-BUDGET-01/rate-reference/{REFERENCE_ONLY|SYNTHETIC_TEST} 返回无费率金额的项目/类别/原始键选项与固定来源指纹；POST 同路径 /match 接受期望指纹及明确6个键维度（项目、费类、计取名、距离档、地区、其他），服务端从冻结项目取费率标准和费用代号，调用 §68 纯匹配，仅返回精确/潜在通配诊断及原百分数/参考比例。版本不符409、未知项目/费类400、缺实际源或跨租户422、不回退。no-store、严格边缘路由，无任何写入/工程采用/计算入口，真实/合成明确分开。暂未接界面、实际 HTTP/DB fixture 与原生可选源验证，NOT_RUN。

### 69.2. 费率原始来源参考界面（预备，未验证）

项目列表独立只读入口，不混入工程费率编辑。默认选择真实来源但不自动读入，实际缺源显示失败而非回退到合成；作者测试源须显式选择，固定源/指纹/数量可见。原始项目/子目费类/计取名/距离档/区域/其他六维均无默认，原始空值也显式选择；按已观察标签允许独立组合诊断，不转换实际距离、填补未知默认或自动选择。结果分别呈现精确及潜在通配、原百分数/参考比例、来源ID，展示无匹配与合法零区别；切换或关闭清除结果、请求中止、版本校验，不保存、不采用、不核价、不导出。真实 UI/HTTP/DB 专项仍待执行。

### 69.3. 费率快照真实 HTTP/Chromium 与授权源可选回读（预备，未验证）

新增独立作者7单元夹具（故意精确/通配共存、重复 raw key、合法零、无命中；源ID唯一），native MySQL 写入/相同指纹重放/不同内容拒绝、来源/旗标/重复ID/DB约束拒绝，真实鉴权 GET 原键不含费率金额、POST精确百分数/比例、歧义/缺失/父项、跨租户/查询/非法字段/版本拒绝、真实源不存在绝不回退、临时合成指纹损坏 fail closed 后恢复、工程/采用/核价及原V007无写入。Chromium 实际选择原始空值、匹配/歧义/合法零/缺失、重置与重开不默认载入合成，真实关闭/读取。正常 CI 先执行合成，保留原源 opt-in；有显式授权目录时另原生读取11文件、持久化真实1428条、取实际零/距离/地区 raw key 核对精确候选及来源；日志不输出实际费率值。当前全部 NOT_RUN；待 §67/68 双轮闭合后对 V011 整体执行双轮。真实行业有效费率和计价仍不启用。

### 69.4. 固定真实源映射实际观察（2026-12-05）

实际读取同11固定源 blob，逐个匹配 manifest，隔离 V8 按模块独立作用域执行 c9f0ad53845dab0604c367440f6cff0bac666c8b 中原样 parseCsv、inspectCoastalFeeSources、mapCoastalRateReference 及 validate 的纯函数；真实结构映射通过，15项目、42类别、1428单元，序列化 UTF8 319521 bytes，低于暂定2MiB；没有输出或提交原始费率/公式/载荷。实际源 native Node 文件读取、MySQL/HTTP回读仍 NOT_RUN，普通 CI 使用合成7单元夹具；不将此观察冒充真实数据库或行业验收。当前实施候选 V011 待双轮实测。

### 69.5. V011 费率只读快照与查询双轮闭合（2026-12-05）

固定候选 2ca5a66e7a40dfc3088615826baf35b533fbe843：Push [47546217103](https://github.com/ripotala2024/wcp-service/actions/runs/47546217103) / PR [47546223453](https://github.com/ripotala2024/wcp-service/actions/runs/47546223453) attempt1 三 job completed/success。原始 core 145755318269 / 145755338140 各168 JDK-only、6项native Node结构审计合成测试；宿主 145755318545 / 145755338059 各705 HTTP/集成（V011费率15、汇总204、XS79）、135 Chromium（费率5、汇总19、XS7）。V011首次/重复迁移 SHA256 ff3eb33abb7bfa903eb0a1a7198b406298a3b3ed18727026c1658f1442ff1eb2；作者7单元实际MySQL快照/幂等/冲突/身份旗标/原候选精确、通配、零、缺项、多候选、父项/租户/版本/损坏/真实浏览器选择与重开/无采用与业务写入、全部既有回归、停止及临时卷清理PASS。归档 [verification-2ca5a66.json](evidence/verification-2ca5a66.json)。真实固定源实际native目录导入/存储/HTTP日志明确NOT_RUN；本轮未放行真实行业费率或核价。

### 70. 普通施工取费显式基数及逐项追踪参考内核（实施候选，未验证）

依据固定 wcp-docs《07-施工取费规则明细》§7/12–16、《12-价格与费率关系框架》§9、FR-13/14、RULE-03、D-029，增加独立 JDK-only OrdinaryFeeReference：仅接受已经确定的有效 B/M、明确金额位数(0–8)、RateCoefficient=1、每项独立费率状态及原百分数字符串、手填其他规费（可明确0）、明确专项税费/设备费0；不从实际候选、工程量、价格库或任意表达式推断基数/费率。普通七个其他直接费分别在B计费并按位HALF_UP，再求和O，G基数B+O，P基数B+O+G，社保公积金B，规费为社保及明确手填Qtgf，S仅M+O+G+P+规费，按位舍入后计算税，参考建安合计S+税。每步带固定操作/依赖、实际基数、费率状态、百分数/比例、未舍入金额、采用位数及结果；明确不计与应用0有不同追踪，缺项/非合法十进制/未知重复费用拒绝；不允许非1费率系数、非零专项/设备、特殊材料、扩大、混合费类或工程级再算。文档受控154970.99（M+20000后176770.99），另以内河估算已保存有效B/M/费率复算192923.90，仅验证该段已知金额链，不冒充从资源重建或沿海预算G05。无新API/DB、无正式规则引擎或任意公式求值，D-029 QLExpress批准方向不改变。参考flags全false，当前NOT_RUN；先完成V011双轮，再接此独立内核验证。

### 70.1. 普通定额资源双价格及精确B/M参考（实施候选，未验证）

新增 DualPriceReference，明确原资源ID、普通人工/材料/船机角色、原耗量、基价、显式独立市场价、工程量和原单位基数；不推断市场价=基价或缺项0，不采用源基价伪行作为资源。精确 quantity/basis（非终止除法拒绝）与 BigDecimal 逐资源实际量、B/M金额、原标准精确合计及已报基价对照差额；两位显示仅基价对照，后续引用精确B/M不使用显示值。固定10248已知基价参考59.8632、Q250有效B149.658、构造市场价70/600得M162；仅改市场价不改变B，原显示差异不改实际金额、合法0与缺价格分离。所有输出参考-only flags false；不得自动接入正式普通取费。核心回归NOT_RUN，后续拟从授权 V007 原始参考定额读取服务器基线及明确市场价建立只读参考链。

### 70.2. 授权参考定额 → 双价格 → 普通施工取费只读接口（实施候选，未验证）

使用既有 V007 tenant-scoped ReferenceCatalog，实际固定10248与作者TEST-REF-001分开，真实缺源绝不回退；仅允许固定两个普通人工/船机与基价伪行排除的来源身份，校验不可采用/计算状态、原配置/来源/资源/消耗ID及基价伪行。GET /standards/REF-COASTAL-BUDGET-01/ordinary-reference/{kind} 返回只读原始来源及 viewSha256；V007 原JSON导入指纹仅保留，不能直接核验MySQL JSON重序后的原字节，另使用带长度边界的 WCP-QUOTA-VIEW-1 全投影身份指纹避免源读取间变更，不冒充独立原CSV核验。POST direct-preview 或 fee-preview 严格字段和双期望指纹，RR读取当前授权源，服务端读取原基数/耗量/基价/排除行；客户端仅显式工程量、每个来源ID市场价，fee-preview另显式所有率、位数及普通边界，B/M必须由同次真实来源参考算术生成。拒绝客户端原耗量/基价/金额或缺价格/来源、旧指纹、非法字段；源空与0区分。derived B/M 允许有界更宽精度，不截断回8位。只读、无写入/采用/核价/正式报表，不连接V011候选自动选择。当前后端预备NOT_RUN，需独立HTTP/浏览器验证及前端交互后进入实施分支；实际源 native opt-in/G05/专业精度仍独立阻断。

### 70.3. 普通定额双价格与逐项取费只读工作区（实施候选，未验证）

项目列表新增独立参考入口，与工程编辑/项目汇总/V011原始费率查询互斥，不自动采用候选。默认实际来源但显式读取，缺源不回退；明确来源ID市场价、工程量；独立试算B/M，基价伪行仅对照；费率逐项明确计/不计与百分数、位数、系数1、其他规费及专项/设备0均无默认，缺项阻断。响应匹配来源/双指纹、资源输入、结果flags、B/M及每个费率状态/金额位数，展示原始来源、精确资源金额和16步未舍入/参考金额。改变输入即清除旧结果，关闭/换源不保存，不写工程/报表，不将参考结果标作正式造价。真实HTTP/Chromium专项待补，NOT_RUN。

### 70.4. 普通参考链真实宿主及 Chromium 回归候选（未验证）

新增原生HTTP/DB与Chromium专项，默认只用已存V007作者夹具，Q250、构造市场价4/6得B12.5、M25、参考费率10/10/10/2/9、其他规费0.005、逐项2位结果32.05；改市场价5/6得M27.5、参考合计34.77、B及依赖B的费用不变。明确0市场价/0工程量、应用0与不计、未舍入追踪、伪行不计、来源/双指纹、只读viewer、越权/非法字段/来源/费率/不支持专项及设备拒绝；disposable临时篡改投影值验证旧viewSha拒绝后还原，无工程或结果写入。浏览器显式选择、真实试算、逐项追踪、参数变化、非法非零专项阻断、重开不回退。真实固定原始目录opt-in时额外使用已存10248（构造市场价70/600）验证B149.658、M162、相同参考输入得233.85；不是实际工程市场价/费率或G05。新增native脚本已编写，待同候选双轮实测，不提前承认实际源回读。

### 70.5. 普通参考链双轮闭合（2026-12-05）

固定候选 f54190b7ce4a5223fefdf70cf70ac541d2a50713：Push [47547319743](https://github.com/ripotala2024/wcp-service/actions/runs/47547319743) / PR [47547323254](https://github.com/ripotala2024/wcp-service/actions/runs/47547323254) attempt1 三 job completed/success。原始 core 145758762869 / 145758773434 各253 JDK-only断言（新增普通取费58、双价格27）及既有6项native Node合成审计；宿主145758762714 /145758773680 各717 HTTP/集成（新增普通12）、141 Chromium（新增普通6）。V001–V011首次/重复迁移、真实MySQL/Redis/JEECG、明确B/M独立/伪行排除/精确逐项基数与舍入追踪/0及不计/授权与双指纹/无源不回退/投影视图变更拒绝/无采用和业务写入，编辑失效/重开明确选择、既有回归与 STOP_CONFIRMED / SYNTHETIC_FIRST_LOOP_PASS。归档 [verification-f54190b.json](evidence/verification-f54190b.json)。三项实际授权源 native roundtrip / source-to-fee 明确 NOT_RUN，G05独立黄金仍缺，不放行行业核价。

### 71. G-05 真实黄金样本采集及机械对账工具（实施候选，未验证）

依据固定 wcp-docs《19-计算验收样例与黄金数据目录》§4–7/9–11，G05明确尚未建立；本轮实际读取固定四组 PJ_ProjectSection.tsv 的导出片段：南山11有效行（沿海估算9/疏浚估算2）、测试工程999内河预算1（另1行宽异常）、黄河贵德20有效行（内河估算15/疏浚估算5）、龙羊峡内河估算1（另1行宽异常）。仅导出片段统计，非完整原始DB，未找到可据此批准G05的沿海预算记录。保留源固定SHA，不复制客户工程值或制造完整黄金。

新增离线 g05-intake.py：inventory 仅限授权冻结 SQLite 副本，拒绝 journal/WAL/链接，mode=ro/query_only/trusted_schema OFF，前后文件SHA256；固定沿海依据/旧阶段1/专业2/非二三部分，统计单位工程、已存子目、资源及唯一沿海费用行、上下文与费率文件存在性；只输出聚合，不推断普通规则/可用黄金。check 与 compare 为窄范围普通子目 G05 采集候选协议，严格授权/独立期望/批准引用、作用域及版本、七类本地证据文件指纹、精确输入/费率/中间值/输出/报表字段，按独立期望对照指定候选 SHA 的观察值，不使用容差、缺项补零、显示一致替代原值；输出仅机械齐全/匹配/差异，所有行业批准旗标false。声明的授权/批准必须由真实权利方与专家另外核实，机械完整不是事实或验收真实性证明。普通CI仅运行作者构造反例，真实授权DB、G05采集/比较仍NOT_RUN。详见 [G-05采集操作说明](g05-intake.md)。

补充实际本地生成报表及独立重开 JSON SHA256、候选/输入/运行身份、全部非报表指标精确读回比较；SQLite连接显式关闭、30秒查询进度预算、读后复查journal；严格日期解析。任何机械一致仍非报告字段提取/独立审批真实性/真实运行证明。新增相应合成反例，实际CI待执行。

### 71.1. G-05 采集工具合成双轮闭合（2026-12-06）

固定候选 `a05babe5efe98fc957c07a9a89770feecb086de4`：Push [47548275207](https://github.com/ripotala2024/wcp-service/actions/runs/47548275207) / PR [47548280066](https://github.com/ripotala2024/wcp-service/actions/runs/47548280066)，head精确匹配，attempt 1 各三 job completed/success；原始 core 145761800606 / 145761815358 确认253 JDK-only、5+6 native Node 合成测试和10项 Python G05采集/比对合成测试通过。原始 host 145761800976 / 145761815490 各717 HTTP/集成、141 Chromium，V011首次/重复迁移、既有回归、STOP_CONFIRMED、SYNTHETIC_FIRST_LOOP_PASS、DISPOSABLE_STORAGE_REMOVED。归档 [verification-a05babe.json](evidence/verification-a05babe.json)，加入固定 Harness 历史证据有效性/阻断/过期回归。日志明确真实定额存储/HTTP、真实费率存储/HTTP、真实来源到普通费用参考三项均 NOT_RUN（需授权源目录）；真实冻结 SQLite 盘点及 G05独立采集/对账亦 NOT_RUN。仅合成机制闭合，不批准行业规则、正式核价或交付。D-041、AD-002 PROPOSED、PR Draft 保持。

### 71.2. G-05 期望与运行产物物理隔离及精确字节绑定（预备候选，未验证）

静态复核发现旧版仅比对三份 observation 路径字符串，未拒绝生成报表直接引用冻结旧报告/硬链接，且 JSON hash 与解析分两次打开。修复源包及 observation 实际文件身份隔离、源/运行产物不得互相复用，读取同一字节核对 input/expected/reopened JSON 指纹后解析，有界普通文件打开及读前后身份/长度/元数据变化拒绝。保留独立文件相同内容的合法情形，不把物理隔离或一致哈希视作来源真实性。新增4项作者构造反例（源硬链、旧报告直接/硬链复用、观察硬链、hash后输入变化），待同候选 native Python/全量CI，NOT_RUN。真实源回读、真实冻结工程、G05独立期望及正式行业放行仍阻塞。

### 71.3. 固定历史候选双轮通过与隔离修复纳入实施（2026-12-06）

固定 `8ccd1f22dfdedcab827057817f02d9e5bb86fba8` 的 Push [47549960120](https://github.com/ripotala2024/wcp-service/actions/runs/47549960120) / PR [47549964092](https://github.com/ripotala2024/wcp-service/actions/runs/47549964092) attempt1 各三 job completed/success；原始 core 145767139438/145767152427 各253 Java、5+6 Node、10 Python G05 合成，历史原版 Harness a05babe VALIDITY PASS / BLOCKED handoff / stale reject PASS；宿主145767139677/145767152654各717 HTTP/集成、141 Chromium，真实授权源三项 NOT_RUN，STOP_CONFIRMED、SYNTHETIC_FIRST_LOOP_PASS、临时存储清理。归档 [verification-8ccd1f2.json](evidence/verification-8ccd1f2.json)，加入历史证据回归。固定专项预备 `8616982ccb0a2eb4b32eb099620c860d2f355aa9` [47550925130](https://github.com/ripotala2024/wcp-service/actions/runs/47550925130) / job145770218350 native Python 14 tests OK、含物理隔离与字节绑定四反例；本实施提交带入已测 `e252715` 代码与操作说明，不引入预备专用 workflow。本实施新组合候选的全量双轮仍待验证，不提前使用父候选 PASS。独立 QLExpress 受控编译 `18434f6` [47550263231](https://github.com/ripotala2024/wcp-service/actions/runs/47550263231) attempt1 Maven Central 429、attempt2 36+52 Java 通过；真实源离线审阅桥接 `55bb51619be7cf5fe2515d4fa1157244169b5c52` [47550890091](https://github.com/ripotala2024/wcp-service/actions/runs/47550890091) job145770099099 88 Java + 6 Node 合成实测通过，仍独立预备分支，不接入正式宿主，不批准实际绑定或行业计价。真实授权源、G05独立黄金、完整视觉、独立审查与发布策略仍阻断；D-041、AD-002 PROPOSED、Draft 不变。

### 71.4. G-05 证据隔离双轮闭合（2026-12-06）

固定候选 f10e6847ce48de25fdd52764a79197f6ca4e83d8 [Push 47551191730](https://github.com/ripotala2024/wcp-service/actions/runs/47551191730) / [PR 47551196119](https://github.com/ripotala2024/wcp-service/actions/runs/47551196119) attempt1 各3 job completed/success。原始 core 145771038063/145771051546 各253 Java、5+6 Node、14 Python G05合成，8ccd1f2原版历史证据VALIDITY PASS、BLOCKED handoff、stale reject PASS；宿主145771037980/145771051353各717 HTTP/集成、141 Chromium，V011首次/重复迁移、原回归、STOP_CONFIRMED、SYNTHETIC_FIRST_LOOP_PASS、DISPOSABLE_STORAGE_REMOVED PASS。实际授权定额/费率/native source-to-fee 三项 NOT_RUN。归档 [verification-f10e684.json](evidence/verification-f10e684.json) 并加入历史证据回归。合成G05机制通过，不批准真实G05或正式交付。

### 72. OQ-16 QLExpress 类型化执行参考（独立预备，待实测）

承接 D-029 与 [表达式双路线 PoC](evidence/expression-engine-poc.md)。独立 backend/expression-reference 隔离 Maven/Java 探针，固定已试4.1.4、不加宿主依赖、不改 JDK-only core；封闭 AST、明确角色和 BigDecimal绑定、全树和节点/深度/金额预算，只让三种内置模板执行加减乘，初始化 check 白名单/无函数/外部变量/无赋值，实际返回 BigDecimal 并与独立精确运算核对。除法和舍入显式领域操作，精确非终止拒绝，不使用引擎缺省精度或全局配置。输出分步追踪及全false旗标；禁止源/客户端任意公式进入引擎。独立构造数据探针及预备分支专用CI，NOT_RUN；角色仍非完整量纲校验，未编译真实规则、未实现专业条件或接宿主，未批准正式精度、安全或AC-14。

### 72.1. 独立 QLExpress 类型化探针实际结果（2026-12-05）

固定代码 12e6eacfcb0c2c133f8e3452929a020f8d04195b，专用预备分支 [47548539935](https://github.com/ripotala2024/wcp-service/actions/runs/47548539935) attempt1 / typed-reference [145762634347](https://github.com/ripotala2024/wcp-service/actions/runs/47548539935/job/145762634347) completed/success，原始日志 Maven BUILD SUCCESS 及 WCP-QLEXPRESS-TYPED-REFERENCE PASS 36 assertions，JDK21构建、4.1.4依赖实际执行。三固定加减乘模板、BigDecimal实际返回/独立精确值对照、精确/指定精度除法、正负中值与逐项舍入、角色/非法输入/溢出/节点深度与数量限制通过。仅作者构造算术；不是任意公式沙箱、安全测试、实际17条规则绑定、真实金标、行业精度或宿主集成验收。未改变 D-029 首选及备选、不宣称 OQ-16 关闭。暂保留独立分支，待实施分支同SHA双轮验证及进一步规则/专业绑定核对后决定如何接入。

### 72.2. 固定费用表达式形态审计与受控编译候选（2026-12-06）

本轮通过固定 wcp-docs 源 blob 9bafefab7df33259a04827e19f9a5588c8c9e065（§67.1 已独立核对原始字节；本轮 connector 读取完整文本、V8 CSV 结构观察）得到26条沿海预算费用定义、17非空表达式、加法23/乘法10/一组括号、10条自名引用、函数形态0，均由ASCII标识符和上述符号组成；五条基数类型0、八条类型1、类型6/7/8/9各1。不输出/提交原公式、费率或受保护数据；此仅语法形态，不是逐条语义编译或行业证明。固定07号业务资料指出同费码可作费率占位，类型0可能走费用树汇总，不能仅按字符串执行。

新增隔离 ControlledFeeExpression：仅标识符/+/*/括号窄语法，明确源行与原表达式指纹、逐标识符独立值ID及金额/比例角色声明、自名仅显式比例，拒绝自金额、无绑定/多绑定/别名、量纲不符、函数/属性/赋值/原始脚本及预算超限；不推断基数类型分派、百分数或精度。编译计划指纹含源身份、原表达式字节、编译与引擎版本、确定序映射；执行须精确指纹和实际值角色，仅闭合AST进入三模板适配器，输出精确参考金额与追踪、全false旗标。独立作者正反例及原36项适配器回归待专用CI，NOT_RUN；尚未逐条真实源绑定、验证真实环境、接宿主或放行行业规则。

### 72.3. 受控编译器原生实测（2026-12-06）

固定候选 18434f6c104ff040ea1ba678e3ccd5f62afd28cb [专用CI 47550263231](https://github.com/ripotala2024/wcp-service/actions/runs/47550263231)。attempt1 job 145768092123 在 Maven Central HTTP429 依赖解析失败，未进入 Java；原失败保留。同SHA attempt2 [145768591495](https://github.com/ripotala2024/wcp-service/actions/runs/47550263231/job/145768591495) completed/success，原始 checkout 精确SHA、Maven BUILD SUCCESS、WCP-QLEXPRESS-TYPED-REFERENCE PASS 36 及 WCP-CONTROLLED-FEE-EXPRESSION PASS 52。窄语法、优先级/括号、精确BigDecimal、自名比例、量纲/绑定/指纹与非法输入/预算通过；仅作者绑定，无真实行业采用、原始脚本沙箱或宿主集成验收。

### 72.4. 授权真实源逐条绑定审阅与原生编译入口（预备，未验证）

沿用固定11源文件指纹/结构验证，精确选择17非空沿海费用定义，离线创建UNREVIEWED本地TSV（不覆盖），逐行原身份/表达式SHA不变；由专家明确三类 disposition（待审、非直接公式、参考编译）、实际审阅证据及后者每个符号的独立值ID/角色。不自动推断规则或审批。全行核验、缺/重/陈旧/无审阅/槽不符拒绝，真实原公式只在本地 stdin 传给有界Java编译进程，不执行金额；返回聚合计数及TSV/编译计划集合指纹，无原始数据或逐行源身份日志。未审阅非零、机械齐全不代表行业许可。独立作者 Node TSV、真实Java桥接正反例及原88断言待专用CI；真实授权目录与专家绑定清单尚不可用，真实运行NOT_RUN。详见 backend/expression-reference/README.md。


### 72.5. 受控编译与离线绑定入口实测（2026-12-06）

固定候选 55bb51619be7cf5fe2515d4fa1157244169b5c52 [CI 47550890091](https://github.com/ripotala2024/wcp-service/actions/runs/47550890091) / job145770099099，attempt1 completed/success，实际88 Java、6 Node 作者构造测试通过，含真实Java编译桥接及拒绝；仍无真实源专家逐行绑定或行业放行。

### 73. 独立费用依赖图及可重放执行计划（预备，未验证）

依据固定07号施工取费资料及 §70 已有独立参考机制，新增 FeeExecutionPlan；显式公式、直接费用树汇总、外部手填费用节点，严格源身份与金额/比例角色、独占直接树父节点、唯一值/源行、明确精度、完整依赖、循环/缺失/重复/预算拒绝，稳定拓扑排序；计划指纹绑定来源、审阅清单、精度策略、编译指纹、节点/输入声明及子项顺序。外部实际值必须精确角色、证据引用、来源摘要与完备集合；计算前先校验全部输入，依赖使用已舍入输出，逐节点追踪原值、实际依赖与证据、公式步骤、舍入、金额及计划/输入指纹。影响分析传播到所有下游节点，不实现增量写入。合成分币反例、基价/市场价独立、下游变化、指纹及异常图等新增 native Java 探针待CI，NOT_RUN。此为独立预备，不推断真实专业 BaseNumType/重算策略、计取条件或审批，不接宿主/DB/报表，不关闭 OQ-16/AC-14。

### 73.1. 独立依赖图首次原生验证（2026-12-06）

固定 69847a30d03041d4f0226f2efc85c073b1b18d41 [47551628813](https://github.com/ripotala2024/wcp-service/actions/runs/47551628813) / job145772408479 attempt1 completed/success；原始 checkout 精确SHA，Maven BUILD SUCCESS，36+52+62 Java 与6 Node全部 PASS。明确依赖/循环/重复树父/输入与角色/逐项舍入/来源指纹/影响范围通过，仅作者参考图。

### 74. 普通施工费用全链差分执行（预备，未验证）

升级 WCP-FEE-DAG-2，新增显式 RateOnBasis：基数作为独立金额表达式，APPLIED 需明确比例（0可用），NOT_COUNTED 无比例仍计算并追踪基数，不伪造0费率；两状态进入计划身份，独立基数/比例/追踪。新增 OrdinaryFeeDagReference，复用已批准参考输入契约但独立构造普通16步 DAG，不调用原 JDK-only 核生成金额；测试单独执行现有 OrdinaryFeeReference 做逐项差分，校验未舍入/金额文本/状态/基数/比例/依赖/精度/总额，受控算例154970.99/176770.99、0与不计及跨0–8位确定性构造样本，另对输入越界拒绝进行交叉回归。所有来源为作者版本命名空间与输入摘要，不复制实际保护规则，不将差分一致冒充独立G05或适用精度证明。独立 Maven Java/Node探针待专用CI，NOT_RUN；不修改宿主或正式计算引擎，实际专业/规则绑定/源回读仍阻断。

### 74.1. 普通参考全链差分实际通过（2026-12-06）

固定 646c71d9be543c15e3e38020f955de649b85e802 [CI 47551939240](https://github.com/ripotala2024/wcp-service/actions/runs/47551939240) / job145773396637 attempt1 completed/success，原始日志 Maven BUILD SUCCESS，36+52+62 Java、ORDINARY-DAG-DIFFERENTIAL PASS 4437 assertions / 35 cases、6 Node 全部通过。普通16节点、0–8位、逐项基数/未舍入/金额/状态/依赖、受控合计、计0与不计，作者语料与原独立 JDK-only 核一致；非真实源或行业金标。

### 74.2. 普通参考精确宽中间值与输出预算（预备，未验证）

复核发现此前通用表达式64整数位/48小数位/112精度预算对已有普通B/M(64/48)与百分数(16/8)范围可能误拒合法58位精确乘积及宽中间值；不截断或提早舍入。DAG-3 新增明确独立普通内部预算96/64/160，保留默认通用预算、普通外部输入契约及每节点最终80总精度限制，计划指纹包含预算版本，默认执行器拒绝宽预算计划。普通范围内高精度/宽金额、超过原输出限额的双实现拒绝、计取状态及错基数角色等反例已编写，待原生CI，NOT_RUN。非实际行业精度决定，不接管正式核价。

### 74.3. 普通精确宽中间值专项实际通过（2026-12-06）

固定 46793b8e78ec364426eaefec6630d489ea39018a [47552227446](https://github.com/ripotala2024/wcp-service/actions/runs/47552227446) job145774289707 attempt1 completed/success；原始日志36+52+67 Java、4696断言/37普通差分样本、6 Node，含58位精确乘积、宽合法金额、原80精度最终限额拒绝、默认预算拒绝普通宽计划、非法计取状态。保留通用默认预算、不修改正式宿主，非行业精度批准。

### 75. 全26费用行的显式范围与源绑定图编译（预备，未验证）

实际固定源元数据统计：26费行，计算标志0:1/1:25，可编辑0:23/1:3，4行非空重算序1–4，其余22空；原17非空公式、9空。仅观测不推断执行/排序。新增独立授权本地 review-fee-graph：模板绑定全部26行源ID、原字段及行SHA、源树；默认UNREVIEWED，明确范围、精度策略及行审阅引用，独立INPUT，逐行EXCLUDED/EXTERNAL_VALUE/MANUAL_AMOUNT/TREE_SUM/DIRECT_FORMULA/RATE_ON_BASIS。直式必须复用原17行绑定审阅结果，非直式原表达式需显式非直式审阅；树汇总仅明确完整未排除直接计算子项，不推断缺项0或按flag/旧顺序执行。双TSV精确摘要、源指纹进入计划；有界stdin原生 Java 仅编译全图、角色/闭环/树/指纹/预算检验，返回聚合和计划SHA，不实际计算或输出原数据。任何待审非零，机械编译并非审批、实际专业精度或重算策略核定。作者6行原生桥接反例待CI，NOT_RUN，真实授权目录与审阅清单未取得。独立预备不接正式宿主。

### 75.1. 真实源形态复核发现根哨兵冲突及修复（2026-12-06）

固定 0b90d5dc784f9f17c47374eecd8eb511dad5f201 [CI 47552656790](https://github.com/ripotala2024/wcp-service/actions/runs/47552656790) job145775639739 attempt1 Maven Central HTTP429，未到Java/Node；保留失败。另对固定真实费用 blob 执行原样 V8 CSV/行校验纯函数，初版 GRAPH_SOURCE_ROW_IDENTITY 拒绝；诊断确认26源行中1个实际 feeId=0 根行（非空表达式、基数类型0），10行 parent=0、1行 parent空，其他身份/字段形态与唯一性检查无异常。沿用 §67 已有0/空父根哨兵的结构解释，允许实际0号根身份、禁止将 parent=0 当成0号行的子边，TREE_SUM无明确非根直接子项拒绝。新增作者0号根反例；不擅自决定实际0号费项的执行语义。修复候选待实际专用CI与真实源纯函数复核。

### 75.2. 完整图源检查与专用原生测试闭合（2026-12-06）

固定候选 e2f1197aa3249036c901a1819171710674d4530e [CI 47552901309](https://github.com/ripotala2024/wcp-service/actions/runs/47552901309)：attempt1 job145776402125 Maven Central HTTP429，未进入Java/Node；attempt2 [job145776927993](https://github.com/ripotala2024/wcp-service/actions/runs/47552901309/job/145776927993) 原始 checkout精确SHA、Maven BUILD SUCCESS、36+52+67+4696 Java（普通差分37组）、12 Node（6原绑定+6完整图，含0号根哨兵、实际Java编译、树边/陈旧/缺失/非法绑定等反例）全部PASS。固定真实费用 blob 9bafefab7df33259a04827e19f9a5588c8c9e065 已由 connector 读取9426 UTF8字节，隔离V8执行本候选原样 parseCsv/rowsFromFeeSource/template/prepareGraph 与原绑定纯函数（独立SHA256已知向量测试通过），26条行投影摘要唯一，26行/17原式均待审，PENDING_GRAPH_REVIEW，未产生Java编译payload；见 [coastal-fee-graph-source-observation.json](evidence/coastal-fee-graph-source-observation.json)。非真实原生文件读取、专家绑定或行业执行，不得从形态验证推导金额。

### 76. 独立表达式与规则图参考模块纳入实施候选（待验证）

本轮将已经固定专项验证的 e2f1197aa3249036c901a1819171710674d4530e 的 backend/expression-reference 17个文件按原Git blob SHA纳入实施分支；核对其3个既有依赖 OrdinaryFeeReference.java、reference-import.mjs、coastal-fee-source-audit.mjs 在父实施候选与预备候选 blob完全一致。保留独立Maven/JDK21探针、固定QLExpress 4.1.4、默认通用数字预算及显式普通参考宽中间值预算、真实授权双清单离线编译入口。增加独立路径触发CI覆盖实施Push/PR，Maven依赖缓存减少反复限流，不改变原foundation三job/业务内核/JDK-only边界、JEECG宿主依赖、API、DB、UI、采用或正式出具能力；不提交实际源数据、已审阅清单或跨库CI凭据。新组合候选必须重新核对其自身的foundation与expression参考CI；不继承专项预备PASS。真实行业规则适用性、费率选择、精度、旧重算/专业分派、完整G05独立黄金、真实源原生验证、完整视觉/辅助技术、正式独立审查、分支保护与生产信任仍阻塞。D-041、AD-002 PROPOSED、Draft保持；不批准正式dev-verify/ship。

### 77. 规则计划、外部输入及运行追踪的可恢复不可变快照（预备，未验证）

依据 data-model §10 已确认的完整可还原输入/依赖闭包、版本固定、原始文本/顺序/精度及历史保护要求。新增独立 FeePlanSnapshot：WCP-FEE-SNAPSHOT-1 有界规范二进制（非Java对象反序列化），PLAN 保留原式/槽/精度/节点和确定依赖，INPUT 保留实际外部值及来源、RECEIPT 保留声明运行/范围/执行器版本、确切两类快照与逻辑指纹、所有逐节点/逐表达式追踪。恢复使用外部期望 artifact/逻辑摘要、重新受控编译/校验/规范字节对照；输入冻结与实际执行共享逻辑指纹校验，保留原始数值文本。inspect 仅历史回读，replay 实际新引擎重算逐字节对照全部回执，不能用旧总额伪装重算；固定未知版本拒绝、默认预算不扩张。摘要不是授权/真实构建证明，pins 必须来自独立可信记录。作者反例覆盖篡改/陈旧/非规范/大小/精度/计0与不计、当前新输入不影响旧记录，真实临时文件+独立JVM重开探针待专项CI，NOT_RUN。暂留 prep/mvp-01-fee-snapshot，未修改正式 JDK-only/宿主/数据库/用户运行状态，真实行业绑定、源回读与G05仍阻塞。

### 77.1. 规则快照独立专项实测（2026-12-06）

固定 d0d1d74a7a5c4fba1e2751a1f5a242a55bd07a3d [CI 47553835229](https://github.com/ripotala2024/wcp-service/actions/runs/47553835229)：attempt1 job145779335813 Maven插件依赖未解析，未进入Java；attempt2 job145779559853 completed/success，原36+52+67+4696 Java、新快照54、新独立JVM重开5，12 Node全部通过；实际临时归档3个规范字节文件写入与新JVM恢复/重算全回执对照。参考旧154970.99、新176770.99及旧历史稳定；摘要/版本/源式/非规范/输入错配等拒绝。非正式存储、行业审批或实际构建证明。

### 78. 已审阅完整图到授权本地内容寻址冻结（预备，未验证）

新增独立 LocalFeeSnapshotStore（私有POSIX真实目录、0700目录、0600临时、0400最终、文件fsync/硬链接原子不覆盖/目录fsync、读取严格限额与摘要/实际文件身份、同摘要幂等不替换、损坏/链接/权限拒绝）；不存在生产持久化授权或GC。新增现有 review-fee-graph --graph-freeze 专用入口，必须先核验固定源与全部双清单、原生编译，通过后冻结PLAN并实际读回重新编译核对，输出仅逻辑及归档指纹/状态，无原公式日志。全旧CI保留，作者真实本地文件、并发单胜者、不可覆盖、损坏/链接、未审阅/编译失败无发布等反例待专用CI；真实授权源及真实审阅清单仍不可得，不启用真实规则或正式计算/出具。局部POSIX实现要求受信本地私有目录及文件系统支持，不是恶意并发多租户文件安全保证、正式保留或生产物理模型。

### 78.1. 本地归档与图冻结专项实际通过（2026-12-06）

固定候选 0e41fc94e12830077d9d39b27a07b80e29b92c04 [CI 47554248967](https://github.com/ripotala2024/wcp-service/actions/runs/47554248967) / [job145780723997](https://github.com/ripotala2024/wcp-service/actions/runs/47554248967/job/145780723997) attempt1 completed/success，原始 Maven BUILD SUCCESS，36+52+67+4696 Java，快照54、独立JVM重开5、本地归档22及13 Node（含新增真实审阅图Java冻结桥接）。实际私有目录、文件0400、并发单胜者/幂等、文件摘要/原inode不覆盖、损坏/符号链接/权限拒绝、未审阅或编译失败无发布、图审阅变更生成独立新计划通过。仅作者夹具及受信本地POSIX，非生产存储/真实源审批。

### 79. 独立规则快照与本地归档纳入实施候选（待组合验证）

前实施候选 d7fbf6de59385644fc0c261de18f7d1bfb795c99 的 Foundation [Push 47553261540](https://github.com/ripotala2024/wcp-service/actions/runs/47553261540) / [PR 47553266433](https://github.com/ripotala2024/wcp-service/actions/runs/47553266433) 各3 job attempt1 success。原始 core145777525087/145777539141 各253 Java、11 Node、14 Python G05合成及原Harness历史证据、BLOCKED/stale回归；host145777525345/145777539397 各717 HTTP/集成、141 Chromium、V001–V011迁移、STOP_CONFIRMED、SYNTHETIC_FIRST_LOOP_PASS、DISPOSABLE_STORAGE_REMOVED。独立 Expression [Push 47553261536](https://github.com/ripotala2024/wcp-service/actions/runs/47553261536) / [PR 47553266461](https://github.com/ripotala2024/wcp-service/actions/runs/47553266461) job145777524891/145777539433 每轮36+52+67+4696 Java、12 Node PASS。归档 [verification-d7fbf6d.json](evidence/verification-d7fbf6d.json)（独立四个工作流run实际检查集合，非真实required-check配置），加入原版历史证据校验。

经Git compare确认预备 0e41fc94e12830077d9d39b27a07b80e29b92c04 恰以前实施 d7fbf6de59385644fc0c261de18f7d1bfb795c99 为祖先（ahead2 / behind0），14变动文件仅 expression-reference、独立CI分支触发及实施说明；承接已验证原tree而非重复编写，快照、实际独立JVM重开、私有不可覆盖归档及授权图冻结一并纳入实施分支。新增证据索引及回归后，新组合候选必须运行自身Foundation与Expression双轮；不继承父候选验证结果。正式JEECG宿主依赖、计算引擎、API/DB/UI、工程输入/结果、采用/出具均未修改。真实授权源三项native仍NOT_RUN；真实审阅26费用行/17原式、费率适用及重算、行业精度和G05独立黄金、完整视觉/AT、独立审查、实际分支保护和生产信任仍阻断，不批准正式dev-verify或合并。

### 80. 费率候选、规则计划与输入来源冻结绑定（预备，未验证）

承接 D-034/035、V011 只读 RateCandidateReference 与 §77–79。独立 FeeRateBinding 复用现有 JDK-only matcher，不新增优先级。完整cell投影及声明原payload/组件/库/标准/修订冻结为有界规范 RATE_CATALOG；期望身份及字节指纹由外部可信记录固定，原payload声明与本地投影指纹不混淆。候选指纹含完整计划/目录/请求键/策略版本/范围与全部候选；比例槽须明确选择真实候选源行，唯一精确与显式审阅歧义分开，无命中不补0、不推断通配/区间优先级，计0与不计分别保留。v1仅单费码比例槽（跨费码共享及特殊倍率未实现）；强制费码匹配、禁止外部直接传比例、全槽完整、旧指纹/范围/版本/策略拒绝。RATE_BINDINGS 决策记录原请求/选中值/原百分数与比例/审阅引用/实际候选摘要，生成执行器ExternalValue来源摘要，输入指纹共享实际引擎校验。恢复使用固定plan、catalog、proof与完整INPUT，重新匹配/验证全部决策及规范字节。仅构造参考探针，真实审阅引用不等于实际授权，真实源绑定/行业有效费率适用性仍NOT_RUN，不修改正式宿主/DB/API/采用。

### 80.1. 首次编译反例保留

固定 0f8d0d573efd078b3de3133e1640e9fd0acba07e [CI 47554951559](https://github.com/ripotala2024/wcp-service/actions/runs/47554951559) attempt1/job145782937923：Maven BUILD SUCCESS 后新增测试类 Binding 两个静态通配类型引用歧义，javac失败，尚未执行断言。修复为显式导入 FeeRateBinding.Binding，并区分陈旧proof输入身份拒绝与伪造选中源行的重新绑定对照拒绝；后续固定候选重新验证，不掩盖失败。

### 81. 固定费率绑定到完整参考计算归档入口（预备，未验证）

新增 RateBoundFeeRun：按独立可信pins 从原私有CAS读取固定PLAN及RATE_CATALOG，明确每个比例槽候选/审阅、完整其他金额输入，校验后实际执行并冻结INPUT/RATE_BINDINGS/RECEIPT；真实文件读回重新绑定/结果对照后最后发布 RATE_BOUND_RUN manifest。manifest固定运行/范围/声明执行器修订及五类依赖artifact、逻辑计划/输入和费率组件身份/策略，内容SHA定位而非可变runId索引；inspect全依赖校验/重新匹配与历史回执读回不重算费用，replay需匹配声明的当前修订并重新执行/全回执比较。失败计算前无新成果写入、归档I/O失败可能留未引用CAS对象且不返回成功定位，不冒充跨文件事务或生产GC。新增真实私有文件/版本变化历史保持/旧选择拒绝/漏依赖/独立JVM重开反例待专项CI。所有参考旗标false，不改变正式宿主依赖、权限、工程/数据库/出具，不关闭实际源与G05阻断。

### 80.2. 费率绑定修复及实测（2026-12-06）

固定 361852d69feaa9f5757712d35b876ef63e7605ee [47555080081](https://github.com/ripotala2024/wcp-service/actions/runs/47555080081) attempt1 job145783347737 Maven Central HTTP429未进入Java；attempt2 job145783861942 实际全部旧回归与47项FeeRateBinding Java断言、13 Node PASS。合法0/不计、精确/通配/歧义、无命中、完整槽与来源、陈旧scope/策略/目录、篡改决策重绑等通过。首次测试静态导入错误和限流日志保留。

### 81.1. 完整参考运行实测（2026-12-06）

固定 db6e1f591fc22e9a600e4db465d08445599b1919 [47555395674](https://github.com/ripotala2024/wcp-service/actions/runs/47555395674) job145784359314 attempt1 completed/success，原始Maven BUILD SUCCESS、4932既有Java+47费率绑定+33完整运行+5独立JVM重开，13 Node全部PASS。实际私有CAS发布、5%基数1000=50/2000=100、8%新目录=80，旧回执50及字节不变、重复幂等、非法选择无成果写入、scope/修订/漏依赖拒绝；实际新JVM重开及全回执重算通过。仅作者夹具，不是正式核价/真实G05或生产记录。

### 82. 固定 V011 授权费率源的本地归档入口（预备，未验证）

复用原 V011 importPinnedRateReference 与原 validateRateReference（仅导出原校验器、既有存储行为不改），固定11源大小/blob及实际范围、15/42/1428、叶/类别/条件验证；预览只输出真实计算原V011 JSON payload摘要/计数/身份，冻结须明确组件版本、独立预期原payload摘要与实际相符，原cell经有界stdin Java原生验证/冻结 RATE_CATALOG 及实际私有CAS读回，输出身份/摘要/计数；无原值日志或真实源复制。CLI只接授权固定目录，普通CI复用原作者synthetic fixture（明确非Git真实修订），新增Node/Java桥接反例待专用CI。真实授权源原生目录仍NOT_RUN，非正式费率采用、规则审阅或G05。

### 82.1. V011 到规则费率归档专项实际通过（2026-12-06）

固定 f920f42b4298357b46a84c7f175f39e047f512e9 [CI 47555684372](https://github.com/ripotala2024/wcp-service/actions/runs/47555684372) / job145785254131 attempt1 completed/success。原始日志36+52+67+4696+54+5+22+47+33+5 Java（5017断言）、15 Node（新增V011投影/原摘要校验及真实Java归档2项）全部PASS。作者V011夹具原2.50精确文本、原payload变更/非法叶/组件版本拒绝、实际私有CAS、同摘要幂等不替换inode、版本变化新归档，保留旧字节。真实固定授权源原生目录依然NOT_RUN，不将合成归档当真实费率选用或审批。

### 83. 费率绑定与完整参考运行模块纳入实施候选（待组合验证）

前候选 1ad1dbcb2683eabbb562e881d95648dcf07e5cf2 Foundation [Push 47554426903](https://github.com/ripotala2024/wcp-service/actions/runs/47554426903) / [PR 47554430834](https://github.com/ripotala2024/wcp-service/actions/runs/47554430834) 各3job attempt1 success；原始core145781283461/145781295670 各253 Java、11 Node、14 Python G05及原Harness历史校验；host145781283190/145781295782 各717 HTTP/集成、141 Chromium、迁移、停止及临时存储清理。Expression [Push 47554427032](https://github.com/ripotala2024/wcp-service/actions/runs/47554427032) / [PR 47554430879](https://github.com/ripotala2024/wcp-service/actions/runs/47554430879) job145781283363/145781295484 每轮4932 Java、13 Node PASS。归档 [verification-1ad1dbc.json](evidence/verification-1ad1dbc.json) 并加入原版历史证据有效性/阻断/过期回归。真实授权源三项native NOT_RUN。

Git compare f920f42b4298357b46a84c7f175f39e047f512e9 以前实施 1ad1dbcb2683eabbb562e881d95648dcf07e5cf2 为祖先、ahead4/behind0，13文件限独立reference模块、专用CI、实施说明及原V011校验函数导出（既有存储逻辑不变）。纳入已验证原tree：显式费率选择、全依赖CAS运行归档及授权固定费率源预览/冻结工具；真实业务核价、宿主依赖、API/DB/UI、采用及出具不改。新组合候选必须验证其自身 Foundation 与 Expression Push/PR，不继承父SHA PASS。真实规则/费率专业适用/重算/精度、真实源native及独立G05、完整视觉/辅助技术/独立审查/分支保护/生产信任仍阻断。参考local CAS不是正式运行持久化或授权。保持D-041、AD-002 PROPOSED、PR Draft，未合并。

### 84. 参考计算运行进入候选宿主与个人数据库归档（预备，未验证）

承接 §83 与 AD-009/010，首个实际宿主集成切片仅已有普通参考场景（明确手填费率，不是正式有效率选择）。固定QLExpress 4.1.4及独立模块5个实际测试源编入一次性候选JEECG（不复制本地CAS/CLI、不改 JDK-only 正式核价），新增 V012 原子单行完整场景/计划/输入/回执字节及指纹；租户+当前用户+command唯一、本人授权读、既有create授权才可留存，历史50条有界列表。源视图/请求完整冻结，旧核及独立DAG逐项基数/比例/依赖/精度/金额对拍；外部值绑定实际场景摘要。严格JSON、同命令幂等/内容冲突、当前锁定回读、本人历史、冻结原源重算（仅同当前build），拒绝篡改、跨租户/同租户他人、viewer写。无正式工程采用/当前结果/核价/出具或真实费率政策，实际真实源仍NOT_RUN；数据库物理归档策略仅有限个人参考候选，后续正式容量/留存/GC另核。V012迁移/真实HTTP与SQL测试待预备foundation CI，未批准生产宿主依赖或发布。

### 85. 普通参考工作台接入个人留存/历史追溯（预备，未验证）

在既有普通双价格/取费面板中增加明确留存按钮（仅已通过的本次完整fee-preview可留存；重复留存复用命令，输入变化失效，不自动写入），独立本人历史区域/有界最近50条、按记录ID读回、显式重放。固定旧来源/合计、实际依赖值与逐运算摘要、完整版本指纹可展开；历史独立于当前输入和来源读取，不能把历史写入当前工程或标为正式核价。UI校验全false、运行/来源/指纹/费用项一致、错误显式无回退。增加真实Chromium留存/幂等、编辑后旧记录不变、关闭重开无需当前源、明确重放测试。独立预备UI分支以前一宿主候选为祖先，当前完整宿主/浏览器待真实CI。

### 86. 同租户 V007/V011 到普通参考计算的明确来源费率桥接（预备，未验证）

首个实际宿主连接此前 FeeRateBinding：新增只读普通来源候选/预览接口，要求同租户同证据kind、V007双摘要与V011 payload、11明确费态、每计取项目完整原键（叶项目/费码/类别核对）、独立显式候选ID/选择类型/审阅引用/候选指纹。候选绑定实际plan/catalog/本人scope/策略；结构零占位只构建计划不计算；执行时只用源行原百分数及精确比例，无外部百分数覆盖。原JDK-only与QLExpress逐项对拍，返回来源决策、完整trace、proof指纹；当前只读preview，不存成V012手填归档、不改变正式核价/费率采用。作者临时扩展V011 synthetic fixture（原字节恢复）验证真实宿主源到费用、零/不计、歧义/错源/陈旧/越权/版本变化/无业务写入，待完整CI。实际授权真实源、适用策略及独立G05仍未验证。

### 86.1. 宿主实测首轮阻断与精确边缘路由修复

固定 55ad4ccd1c17453cf5ece52891eb827df81a9c13 [47556507692](https://github.com/ripotala2024/wcp-service/actions/runs/47556507692) attempt1/job145787862877 依赖 jeecg-boot-common:3.9.6 的 Maven JEECG 仓库连接超时，未到新Java编译，已请求同SHA重试。后继 cccc3be190d996b38b45c2cb3aafba906ad8d613 [47556674073](https://github.com/ripotala2024/wcp-service/actions/runs/47556674073) job145788401335 真实宿主编译、V012迁移与既有普通12项HTTP通过，但新Chromium ARCHIVE等待超时（line86）；复核发现候选nginx default-deny未登记新增明确路由，不能放宽全量标准API。此修复仅增个人归档list/detail GET、create/replay POST、来源候选/预览POST的精确白名单与32k/1k/64k请求限额，新增直接HTTP在浏览器前执行、浏览器明确检查归档HTTP状态，保留原失败。待新组合CI，不将已编译视作持久化/UI通过。

### 87. 工作台固定来源费率选择与参考计算（预备，未验证）

普通参考面板新增明确手填/固定来源两模式，固定来源不接受百分数输入，仅完整普通场景后显式读取同证据kind费率目录；每个计取费项从已观察到的完整原始键组合选择（原候选诊断接口仍支持显式组合无命中），无默认值。实际候选状态、原行及审阅引用必须明确，唯一也不自动选；绑定计划/目录/来源/状态/比例/证据/金额校验，返回并展示逐项原行及金额。输入/来源/状态改变整块重建并取消旧请求，不能混用旧候选或误归档到手填参考历史；当前固定来源仅只读preview，不实现V013源决策持久化。新增实际Chromium候选/明确选择/32.05/编辑失效/无写专项，在临时作者V011夹具范围内运行，外层恢复原值。独立预备分支包含前述edge修复，完整原生验证待CI。

### 87.1. 前端声明诊断修复（候选）

固定 260655185b153fc60a894a358ac9b384477631ef [47557673764](https://github.com/ripotala2024/wcp-service/actions/runs/47557673764) frontend145791535415 未通过严格类型门禁；锁文件仍为原ab533ec...，可见98条vendor诊断均为既有集合子集，原始工具日志未完整展示后续应用诊断。复核新表单决策状态的默认字段与类型已知对象展开存在潜在TS2783重复覆盖，改为仅在旧对象不存在时使用默认值；增加原typecheck失败时应用诊断优先输出，保持原152条精确锁定vendor例外及严格应用检查，不全局skipLibCheck、不改锁。待固定候选复验，不假称已定位所有错误。

### 86.2. V012、来源费率桥接及工作台历史原生验证（2026-12-06）

固定预备 c049b2630c58b139d12d272c286dc41335a4387d [Foundation 47557427242](https://github.com/ripotala2024/wcp-service/actions/runs/47557427242) attempt1 三job成功；原始宿主145790778923：V012首次/重复迁移、旧717 HTTP/141 Chromium回归、新个人归档8 HTTP、新来源费率6 HTTP、普通参考新增2 Chromium；合计731 HTTP/集成、143 Chromium。真数据库逐字节回读、并发命令单胜者、旧历史不变、跨租户/用户及viewer写拒绝、篡改拒绝、实际双内核、固定V011源行/候选/金额与审阅引用绑定、计0/不计、陈旧拒绝、无正式工程写入；STOP_CONFIRMED及临时存储清理通过。前候选 Maven超时、边缘白名单缺项和首次失败证据保留。

### 87.2. 来源费率工作台及严格前端门禁复核

固定 260655185b153fc60a894a358ac9b384477631ef [47557673764](https://github.com/ripotala2024/wcp-service/actions/runs/47557673764)：宿主145791535528成功，731 HTTP/集成与146 Chromium（含新增3项来源费率工作台实测）、V012重复迁移及停止/清理通过；frontend145791535415失败，全工作流失败，不能作为整候选PASS。修正决策对象重复覆盖后 15158a0889eef4cfd063ec8d16356eec3f9b757b [47558199600](https://github.com/ripotala2024/wcp-service/actions/runs/47558199600) frontend145793174047实际锁定152条vendor例外、严格应用类型检查及构建成功，core145793174326成功，当前宿主145793174334仍运行，固定SHA组合验证未闭合，保留独立run结果并在实施候选四工作流重新验证。 未放宽类型门禁。原真实来源blob结构统计：[ordinary-rate-source-observation.json](evidence/ordinary-rate-source-observation.json)：11普通费码各一个叶项目、共1428单元（581显式零值），不据此推断费态、适用性或有效率优先级；仅connector形态统计非真实native验证。

### 88. V012普通参考数据库归档与来源费率工作台进入实施候选

前实施 8ca57eda65c2c17cecca5075fb7f0cc9de52c15d Foundation [Push 47555820054](https://github.com/ripotala2024/wcp-service/actions/runs/47555820054) / [PR 47555823517](https://github.com/ripotala2024/wcp-service/actions/runs/47555823517) 双轮三job成功：各253 Java、11 Node、14 Python、717 HTTP/集成、141 Chromium及V001–V011；Expression [Push 47555819995](https://github.com/ripotala2024/wcp-service/actions/runs/47555819995) / [PR 47555823520](https://github.com/ripotala2024/wcp-service/actions/runs/47555823520) 各5017 Java、15 Node全部成功，归档 [verification-8ca57ed.json](evidence/verification-8ca57ed.json)，历史原版门禁回归追加本候选。Git compare 15158a0889eef4cfd063ec8d16356eec3f9b757b 相对父实施 ahead6/behind0，23文件仅候选宿主构建和V012、参考API/存储、原普通参考纯计算复用、表达式输入指纹公开、精确边缘路由、工作台、测试/CI与实施记录。采用原预备tree，新增证据及本说明；独立Foundation/Expression Push/PR需重新通过，不能继承父候选或预备的结果。QLExpress 4.1.4 固定依赖仅加入一次性候选JEECG构建，正式 JDK-only 核价和工程结果/采用/出具行为不变；V012个人留存沿用create许可、只准本人当前租户读，非正式生产留存策略。来源费率工作台仅只读预览，完整固定源选择决策数据库归档尚未实现，不能误归入手填历史。三项真实授权源native仍NOT_RUN，真实26费行/17表达式审阅、费率适用与专业重算、行业精度及G05、完整视觉/辅助技术、独立审查、真实分支保护/生产信任均阻断正式dev-verify。D-041/AD-002 PROPOSED不变，不合并。

### 89. 固定来源费率个人运行的完整数据库闭包（预备，未验证）

V013 不改 V012 已冻结迁移和手填 scenario-1 格式；同一租户/本人/命令唯一表增 rate_origin、原V011 UTF-8 payload、RATE_CATALOG、RATE_BINDINGS 独立摘要与有界字节，严格手填全null/来源全齐约束。V011原decoder抽出共用（原live字段/结构校验不变，另实际Java字节摘要核验），不复制保护源；归档要求原完整preview request及上次输入/决策proof pin，原子单行、原命令历史幂等、跨来源模式命令冲突，明确新命令陈旧拒绝。重新加载仅使用冻结原始目录/项目/类别、原选中请求及V007视图，重构所有候选/选择/计划/输入/proof与规范字节并校验回执；不在inspect计算金额、不查询当前源，显式同build重放才按原资源输入重算双价格和双内核、全回执字节对照。统一本人历史带rateOrigin及来源证据，原库原文不返回客户端；全部flags false，不进入工程或正式结果，未决真实业务与生产容量/留存不由此放行。新增真实MySQL/HTTP回归源归档并发幂等/预览pin/旧源变化/跨租户/源三依赖损坏拒绝；当前待专项宿主CI。

### 90. 固定来源费率留存与统一工作台历史（预备，未验证）

工作台完整来源preview验证后生成独立稳定命令及原request/输入/决策proof pin，明确点击「留存来源费率参考记录」才写入V013；再次点击同命令幂等、编辑/重选/来源切换使当前留存命令失效。历史统一按记录ID、租户本人范围和rateOrigin区分手填/固定来源，来源历史显示完整选择证据及摘要、原行/条件/比例/依据，不在当前输入自动采用。客户端核对来源归档响应与当前完整preview、全部源证据/trace/计划一致，再进入独立历史区；手填和来源响应不得互相替代。新增实际Chromium来源留存/重复、编辑后旧历史、关闭重开无当前来源、明确重放。沿用严格前端类型门禁；真实源内容仍不进入普通CI，待固定候选真实测试。另原live/frozen decoder显式拒绝JSON null，私有原始payload对象toString不输出内容。

### 91. 授权实际来源费率运行的纵向验收入口（预备，真实未执行）

新增外部授权场景格式 WCP-AUTHORIZED-SOURCE-RATE-SCENARIO-1，绑定固定V007/V011投影摘要、明确授权/范围及11费态/原键/选中源行/审阅引用；至少一实际APPLIED，无默认百分数或自动决策，普通范围正工程量、系数1、专项及设备0。文件真实绝对仓库外普通文件、有界同字节读取/身份校验、UTF8 canonical JSON（重复键拒绝）；实际源在授权本地使用原固定importer、禁止普通CI取源。新增实际宿主专用验收脚本，必须已有授权真实V007/V011回读，核对原源到候选、实际源行/比例/证据、双内核参考对拍、V013归档原字节、幂等/重开/重算/租户授权，输出仅聚合/场景指纹，无原值日志；通过也非独立G05或专业适用批准。verify-dev-runtime新增显式 WCP_AUTHORIZED_RATE_SCENARIO 可选，未提供输出新 REAL_PINNED_SOURCE_ARCHIVE_REPLAY NOT_RUN，禁止合成模式携带授权文件。普通CI只跑作者形态/文件边界5项Node机制测试和原有合成真实宿主回归；真实场景/授权/源目录仍缺，禁止假称已执行。

#### 91.1. 固定导入投影契约复核

V007 importPinned 原报告使用 status=REFERENCE_ONLY（存储/API投影才使用 evidenceKind），V011 原报告使用 evidenceKind。实际验收入口按两者已有明确契约分别校验，避免把合法真实定额报告误判。未读取真实授权场景或运行真实原生数据。

### 92. 归档迁移就绪与全目录规模回归（预备，未验证）

复核发现旧HealthController只检查V001–V011，候选新增V012/V013后存在未迁移仍ready的风险；修复为V001–V013及归档实际列查询，运行门禁在一次性库移除/恢复V012及V013迁移标记分别验证live正常、ready503及恢复。另在同一次性MySQL独立临时schema直接应用原V012 SQL、写入作者物理兼容行，执行实际V013 ALTER，核对原四类字节/所有旧字段/时间不变、默认手填与source依赖全null、拒绝不完整来源标识，随后删除该临时库。此物理夹具不冒充旧真实运行语义回读。扩展已有来源归档HTTP探针构造1428条作者单元（只等于真实源行数，无真实值/语义），实际目录冻结、V013归档存量、完整原payload和catalog SHA、旧来源不受新目录影响、当前V011摘要损坏不可读时两种历史恢复/重放/原命令幂等。仅容量边界回归，不声称行业通过或生产性能基准。完整原生CI待核。

### 89.1 / 90.1. 来源费率完整归档与统一历史实际验证（2026-12-06）

固定 a64b75ea569ec56238387a6c5296c1f31fb09705 [47559940481](https://github.com/ripotala2024/wcp-service/actions/runs/47559940481) attempt1 三job成功，原宿主145798672481：V013首次/重复迁移、旧手填归档8 HTTP保持、原来源6+新归档4 HTTP、来源浏览器3组，全回归停止/清理成功。源原始V011字节/catalog/proof/receipt实际SQL摘要，明确上次预览pin及权限、跨模式命令冲突、并发单胜者、旧定额/费率变化历史稳定、三类来源依赖损坏422、无正式写入。固定 558145e8bd33641f84554321683cd62c3d790c39 [47560170744](https://github.com/ripotala2024/wcp-service/actions/runs/47560170744) attempt1 三job成功，宿主145799370761 原735 HTTP/集成、148 Chromium（来源浏览器5项，新增明确留存/历史重放），V013、停止与清理通过；真实当前来源费率仍作者夹具，非行业验收。

### 91.2 / 92.1. 授权实际场景机制与迁移/规模硬化验证进度

固定 b910f46ee97e6b4317f554e765d4c55b97f3ce83 [47560599323](https://github.com/ripotala2024/wcp-service/actions/runs/47560599323) core145800804557 原11 Node+新授权场景5 Node实际PASS，frontend通过；host145800804235 Maven Central HTTP429 maven-resources-plugin 3.3.1解析失败，未到新原生验证，保留失败。继承上述源码的 54f7a37e72fbf5fc0699f7de7ab258dab79443f8 [47560865203](https://github.com/ripotala2024/wcp-service/actions/runs/47560865203) core145801578838及frontend145801578496 success，host145801578842仍运行，完整固定候选未闭合；旧行升级/就绪和全目录容量反例未取得完整成功日志。 此候选新增授权场景入口仍无实际授权文件，真实 native NOT_RUN；Maven失败与合成/结构观测不得代替真实来源。

### 93. V013 来源费率完整数据库闭包、统一历史及授权验证纳入实施候选

前实施 07285c8915ffca5c0f90f419d689e222ff990b30 Foundation [Push 47558647894](https://github.com/ripotala2024/wcp-service/actions/runs/47558647894) / [PR 47558651878](https://github.com/ripotala2024/wcp-service/actions/runs/47558651878) 双轮三job成功：各253 JDK-only、11 Node、14 Python G05、731 HTTP/集成、146 Chromium，V001–V012首次/重复迁移、旧基座与个人历史/来源候选、STOP_CONFIRMED、SYNTHETIC_FIRST_LOOP_PASS、DISPOSABLE_STORAGE_REMOVED；Expression [Push 47558647770](https://github.com/ripotala2024/wcp-service/actions/runs/47558647770) / [PR 47558651935](https://github.com/ripotala2024/wcp-service/actions/runs/47558651935) 各5017 Java/15 Node通过，真实三项授权源仍NOT_RUN。归档 [verification-07285c8.json](evidence/verification-07285c8.json)，原Harness历史证据回归纳入。

Git compare 54f7a37e72fbf5fc0699f7de7ab258dab79443f8 相对 07285c8915ffca5c0f90f419d689e222ff990b30 ahead5/behind0，23文件限V013、个人参考归档/来源复用与工作台、原V011校验共用、授权本地场景验收、就绪与合成规模测试/CI、实施说明。承接原tree并加入上述证据；独立表达式CI触发扩展至候选参考宿主/归档迁移变化，独立参考引擎源不改。新实施候选四工作流必须按实际SHA核验，不能继承预备或父候选PASS。选择V013单行完整闭包，保证当前原子性、旧V012不改及本人命令统一；原V011完整目录每次留存复制，未批准正式去重/容量/保留或生产权限；历史重算仅同实际build，不能假称跨版本旧引擎重放。真实授权实际场景、三项源回读、真实26费行/17原式、行业精度/专业重算/有效费率策略、独立G05、原型视觉/辅助技术、独立审查/分支保护/生产信任仍阻断；所有参考不写正式工程/采用/当前结果/出具，D-041/AD-002 PROPOSED及Draft不变，不合并。

### 94. 授权来源参考运行的本地原始证据留存（预备）

上一轮硬化固定54f7a37 [47560865203](https://github.com/ripotala2024/wcp-service/actions/runs/47560865203) attempt1三job成功；原宿主145801578842 V012旧物理行升级字节/来源约束、V012/V013缺标记就绪503恢复、1428作者费率单元完整归档且live源损坏仍重开重放均PASS。实际授权源四项NOT_RUN。

为避免一次性存储销毁后只剩聚合PASS，新增显式授权场景+仓库外私有证据目录的留存入口。捕获实际POST留存/独立GET/独立POST重放响应字节（不同requestId，完整结果一致），同一MySQL运行7类实际原始归档字节、全部pin、原授权场景实际字节；逐项校验源/场景/原费率选择、当前checkout与宿主BuildIdentity、摘要及回读。单文件内容寻址、0400、原子createLink不覆盖、文件/目录fsync、读回及独立摘要校验；不返回原数据或存认证头，不将可重编码hash当签名或行业批准。正常CI新增作者1428单元实际HTTP/SQL证据留存、幂等、错摘要/候选/复用响应、篡改拒绝与临时清理探针；真实授权目录/场景/证据保管授权仍未取得，真实NOT_RUN，不改变正式工程/出具或G05。

### 95. 独立G05期望与实际冻结参考运行的逐项非验收诊断（预备）

依据现有G05独立源包及V013实际来源证据，新增 g05-reference-diagnostics.py，强制先校验G05完整源包/独立期望/原报表与实际来源证据（调用已固定Node verifier，同摘要字节），两者及外部crosswalk必须不同inode。明确独立审阅的稳定资源/伪行、原源对象、11费态/原选中V011行/审阅条件、范围引用与实际源修订/授权、输入/候选/证据摘要绑定；校验全部输入数量/基数/耗量/基价/市场价/计或不计/真实原百分数一致。只从实际创建和独立重开返回中提取已有6（两资源）+11基数+已计取百分数+15金额+9总计原值，与独立期望同单位EXACT_DECIMAL逐项比较，不从期望填观察，不虚构缺unitPrice/专项/设备/正式报表或核定元数据，缺项单列。固定状态 REFERENCE_PARTIAL_DIAGNOSTIC_ONLY/G05 BLOCKED；独立正式compare原契约不改。默认聚合，显式授权私有目录可按内容寻址不覆盖留明细。作者6 Python反例验证映射/精确差异/零与不计/缺项/本地明细；真实G05与授权原始证据未取得、真实诊断NOT_RUN，待实际CI。

#### 94.1. 证据读回边界与费态闭包复核

原证据读取改为既定尺寸+1有界文件描述符读取，要求规范JSON包字节（重复属性或非规范重编码拒绝）；额外核对11费态、计取源/决策/追踪一一对应、明确不计无比例依赖、原百分数/实际比例/来源指纹、请求原键。普通CI私有证据增加不含宿主认证环境的独立Node进程离线校验，仍不把机械一致当签名、真实行业验收或正式报表。待固定候选实际CI。

### 94.2 / 95.1. 私有原始证据与非验收诊断的原生验证进度

固定 76e338c8a60f9d860fbfffd45b4e4e78a452081a [47561708249](https://github.com/ripotala2024/wcp-service/actions/runs/47561708249) attempt1 三job成功。宿主145804237689原生捕获作者1428费率单元真实MySQL七组归档字节、三次不同实际HTTP回执、私有0400内容寻址文件、幂等/错摘要/候选/复用响应/旧文件损坏拒绝；来源费率12组、原回归、停止与清理通过。原生真实授权源四组NOT_RUN。诊断候选 a6093c24a0c8101a34f026d0ba09eff50790bd8d [47562000607](https://github.com/ripotala2024/wcp-service/actions/runs/47562000607) core145805166060六项新Python机制测试、frontend成功，宿主因后继同分支候选取消，不宣称通过；保留原记录。后继 9e32f0eb936393f601dac026d6f1c6062ffc5bc2 [47562334198](https://github.com/ripotala2024/wcp-service/actions/runs/47562334198) core145806309913 原14+新6 Python、frontend145806310079均success，宿主145806310146仍运行，新增闭包及独立进程验证尚待该固定候选完成。 真实证据、G05诊断及正式报表仍未执行。

### 96. 实际运行证据留存与独立G05部分诊断纳入实施候选

前实施 457c5654e24ecdfc8588c83480a47e80da36b4b8 Foundation [Push 47561183529](https://github.com/ripotala2024/wcp-service/actions/runs/47561183529) / [PR 47561188485](https://github.com/ripotala2024/wcp-service/actions/runs/47561188485) attempt1双轮三job成功，各253 Java、16 Node、14 Python、736 HTTP/集成、148 Chromium，V001–V013首次/重复、真实物理V012旧行升级/就绪恢复、作者1428单元全目录归档与live源不可读仍重放、停止与临时卷清理通过。Expression [Push 47561183460](https://github.com/ripotala2024/wcp-service/actions/runs/47561183460) / [PR 47561188456](https://github.com/ripotala2024/wcp-service/actions/runs/47561188456) 各5017 Java/15 Node通过。归档 [verification-457c565.json](evidence/verification-457c565.json)，历史原版门禁纳入。Git compare 9e32f0eb936393f601dac026d6f1c6062ffc5bc2 相对前实施 ahead3/behind0，12文件均授权验证、证据采集、非验收诊断及文档/CI；不修改正式API/DB/规则执行或工作台。新组合候选四工作流必须按实际SHA重新验证，独立表达式CI触发补充两证据工具，不能继承前候选通过。原资料库 wcp-docs main仍为d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc，树存在既有4个非空工程DB blob（含重复目录）、固定《19-计算验收样例与黄金数据目录》仍明确 G-05 尚未建立；本轮只检查目录和文档，不擅自复制DB、不声称已完成实际工程盘点或有独立金标。实际源、专家选择/适用条件、真实26费行/17表达式、专业舍入与分派、正式报表/单价、独立G05、视觉/AT、独立审查/分支保护/生产信任仍阻断；D-041、AD-002 PROPOSED、Draft保持，不合并。私人证据保留需明确授权目录，单文件保存真实源可能含敏感数据，不上传普通CI。数值诊断不核定行业精度/元数据、不生成G05正式观察或验收；跨版本引擎、生产容量/保留策略未批准。

### 97. 普通参考历史的明确非正式报表导出（预备，未验证）

前实施6d04603 Push 47562526628 与Expression Push/PR均成功，Foundation PR47562530814 attempt1 host145806862323 Maven Central 429（maven-resources-plugin 3.3.1），未到宿主，已请求同SHA failed-job重试；预备9e32f0e [47562334198](https://github.com/ripotala2024/wcp-service/actions/runs/47562334198) 三job完整通过、原生私有证据与独立离线进程验证PASS。未用失败CI放行。

新增 GET /api/v1/standards/REF-COASTAL-BUDGET-01/ordinary-reference-runs/{id}/reference-report.xlsx，严格本人当前租户授权/冻结V012/V013全闭包验证/不重算、不查现行来源、不新建运行或工程结果。固定 WCP-ORDINARY-REFERENCE-XLSX-1 七个工作表：运行概览、资源明细（伪行单列排除）、费用明细、已选费率来源、节点/实际依赖/表达式追踪；只投影实际历史字段，精确十进制均inline text，无公式/外链、不输出整库原值。明确非正式出具、行业单价及独立专项/设备/正式报表缺项，不推导缺输出、不声称标准报表。返回文件/运行/回执/格式摘要header，精确白名单GET/no-store及尺寸上限。新增独立Python ZIP/XML逐行全量回读及真实HTTP授权、方法/路径、历史数据变化/当前源不可用、归档损坏拒绝、重复字节/新记录区分、无正式写入探针。输出格式版本不等于正式行业模板或G05；不同未来writer/ZIP实现的字节一致性仍须固定版本验证。待候选CI。

### 98. 历史参考明细下载与实际报表证据（预备，未验证）

本人历史区明确「下载冻结参考明细（XLSX）」，客户端按当前选定历史ID/回执/固定格式/Content-Disposition/no-store及有界实际字节SHA256验证成功才触发下载，失败不输出文件，不采用当前输入/费率；手填及来源浏览器分别下载探针。授权真实来源脚本在明确归档/历史重放后调用同一参考报表端点，独立Python逐表/逐行回读，重复字节及跨租户拒绝；真实授权证据若启用，升级WCP-SOURCE-REFERENCE-EVIDENCE-2增加实际referenceReport，明确运行/回执/格式/文件SHA与完整字节，离线校验重新执行同独立Python行核对。旧版1格式保持可读取且referenceReportCaptured=false，新的合成1428单元验证保留原7 DB/3 HTTP闭包并额外报告实际下载、旧版兼容、错报表回执拒绝。仍无正式行业模板/单价或G05 report观察；不把参考工作簿当正式出具。原真实授权及独立行业期望缺失，待专项原生CI。

### 99. G05 实际正式报表独立单元格回读门禁（预备，未验证）

固定 wcp-docs@d2907c8 文档blob1b27fa60a176c1cacb9620a707344d4b64bbcb54（角色141/yhA54，实测基准内河估算）与83dafd53155800f5d0bd796e7317fa31910dea25（报表验收闭环）表明同版本取数/逐项回读，不将内河样本直接认定沿海。补 g05-report-readback.py：独立核对实际候选XLSX/observed/映射摘要、源与观察文件不同inode、完整scope/version/run/报告、明确每个report指标A1/单位/精度元数据及独立文本锚；实际ZIP/XML bounded、literal text/shared string/exact数值；拒绝公式缓存、推测格式、宏/外链/参考工作簿标记、缺格与复用。DISPLAY_TEXT必须实际文本。再调用原完整compare，区分实际单元格差异、状态MECHANICAL_MATCH_WITH_XLSX_READBACK_ONLY（G05 BLOCKED）而非行业通过。7组作者机制测试待原生CI。真实正式模板/映射/输出/期望未提供，NOT_RUN，不增加正式出具权限。另参考工作簿补实际bookViews及CR XML转义，不改数值或冻结数据。

### 97.1 / 98.1 / 99.1. 参考明细及报表回读实际验证（2026-12-06）

固定 a8f460ed45bec5ebd71fb534421411f8ce8193e7 [47564378204](https://github.com/ripotala2024/wcp-service/actions/runs/47564378204) attempt1 三job成功，宿主145812686911手填/固定来源实际XLSX七表全行核对、授权及方法路径拒绝、源变化重复字节与归档损坏拒绝，手填9组/来源13组，原回归和停止清理通过。固定 f27040fe1c409a5804bd6b9d6ab0dea8c8d451b6 [47564520020](https://github.com/ripotala2024/wcp-service/actions/runs/47564520020) attempt1 三job成功，宿主145813133370手填/来源浏览器实际下载各新增1组，实际参考报表加入V2私有证据/独立Python回读，旧版1可验证、错报表绑定拒绝，合计739 HTTP/集成、150 Chromium。固定 62c2ed50502fd6ce8e21945b8591a2eb1d906154 [47564854439](https://github.com/ripotala2024/wcp-service/actions/runs/47564854439) core145814175870实际14+6+7 Python通过、frontend145814175970 success，最后观测host145814175602仍在运行，最新bookViews调整及完整组合原生回归未闭合。所有真实授权源四组NOT_RUN。正式G05单元格门禁仅作者机制验证，不是实际沿海报表。

### 100. 冻结参考报表及独立真实报表回读门禁纳入实施候选

前实施 6d04603b1bde57328f9794fd1cb73c40ed962e25 [Foundation Push 47562526628](https://github.com/ripotala2024/wcp-service/actions/runs/47562526628) attempt1 success；[Foundation PR 47562530814](https://github.com/ripotala2024/wcp-service/actions/runs/47562530814) attempt1宿主145806862323 Maven Central429未进入原生，attempt2同SHA host145811719137全量成功、其余core/frontend成功。两轮各253 JDK-only、16 Node、14+6 Python、737 HTTP/集成、148 Chromium，实际七类原始证据与独立离线进程、迁移/停止清理PASS；[Expression Push 47562526614](https://github.com/ripotala2024/wcp-service/actions/runs/47562526614) / [PR 47562530880](https://github.com/ripotala2024/wcp-service/actions/runs/47562530880) 各5017 Java/15 Node。归档 [verification-6d04603.json](evidence/verification-6d04603.json)，原Harness历史校验追加，保留失败记录及真实attempt。

Git compare 62c2ed50502fd6ce8e21945b8591a2eb1d906154 相对前实施ahead3/behind0，19文件为冻结参考报表、工作台、证据V2、独立报表回读工具及测试/CI。纳入原tree并增加前候选证据与历史回归、独立表达式CI触发报表工具；自身四工作流须重新验证。参考明细为按冻结数据只读生成的7表非正式XLSX，不持久化为正式成果、不替代行业单价/正式模板，禁止伪造G05。真实资料已有内河估算角色141映射，沿海实际条件、精度、映射及G05仍未核定，真实原生/独立期望/正式输出缺项、视觉/AT、独立审查/分支保护/生产信任仍阻断。D-041、AD-002 PROPOSED、PR Draft不变，不合并。

### 100.1. 冻结参考报表及独立报表回读组合双轮验证（2026-12-06）

固定实施 09fdf95f60de9435b2593f785318cc7c97e2e7b1 Foundation [Push 47565423586](https://github.com/ripotala2024/wcp-service/actions/runs/47565423586) / [PR 47565427339](https://github.com/ripotala2024/wcp-service/actions/runs/47565427339) attempt1 三 job 均 completed/success；原始 core145815963168/145815975845 各253 JDK-only、16 Node、14+6+7 Python，frontend145815963290/145815975743 严格应用与固定152条vendor例外、锁文件构建通过。原始 host145815962947/145815975535 各739 HTTP/集成、150 Chromium，V001–V013 首次/重复迁移、手填及来源冻结七表全行回读与实际浏览器下载、V2原始证据及独立回读、历史/重放/授权、STOP_CONFIRMED、SYNTHETIC_FIRST_LOOP_PASS、DISPOSABLE_STORAGE_REMOVED。Expression [Push 47565423631](https://github.com/ripotala2024/wcp-service/actions/runs/47565423631) / [PR 47565427340](https://github.com/ripotala2024/wcp-service/actions/runs/47565427340) job145815963129/145815975173 各5017 Java/15 Node，attempt1成功。归档 [verification-09fdf95.json](evidence/verification-09fdf95.json)，纳入原版历史门禁。实际授权源四组NOT_RUN、真实正式G05、独立审查/分支保护/生产信任未建立。

### 101. G05 实际报表回读拒绝歧义与完整外层反例（预备，未验证）

复核 §99/100 已有读取器发现原字节DTD检查对其他XML编码不完整，ElementTree find/findtext 会只读第一个重复payload，原行路径遍历没有核对 row/@r 与 c/@r；另另一目标格可被误作独立文字锚。最小收紧原只读Python门禁：XML限UTF-8（允许BOM），拒绝DTD/ENTITY、NUL和其他编码声明；明确唯一关系ID、sheets/sheetData、大小写不敏感sheet名与sheetId，显式唯一row及一致A1；拒绝重复/混合/嵌套单元格载荷、重目标与独立锚冲突，不求值或推断显示格式。保留原允许的普通/富文本/共享字符串与无公式十进制。新增6组作者测试（含完整源包、独立重开和实际XLSX读回、观察与期望机械匹配但报表实际值不同必须DIFFERENCE、映射pin失败）。新增限制可能拒绝其他合法但未支持的OOXML编码/省略行号格式；若实际授权模板需要支持，应独立扩展及验证，不放宽成猜测。仅机制防错，不是Office视觉/全部OOXML验证、审批真实性或行业通过。未修改正式宿主、计价规则、数据迁移、工作台或出具权限；实际源及独立黄金样本仍NOT_RUN。自身四工作流必须重新验证，D-041/AD-002 PROPOSED及Draft保持，不合并。

### 102. 专业表格输入法生命周期、批量粘贴与焦点回收（预备，未验证）

以前实施 7adc87d 为祖先的独立预备分支，不取消该实施候选尚在运行的宿主双轮。基于固定原型 PAGE-book/glj/fee 既有高密度表格与可访问表格同一草稿路径，不添加正式业务能力。发现专业单元格原仅依赖 keydown.isComposing、批量粘贴成功关闭编辑器不恢复焦点且未防组合输入期间整批修改；加入编辑器显式 compositionstart/end 生命周期及 keyCode229 兼容防护、组合期间拒绝批量粘贴、仅编辑器仍持焦时恢复网格焦点（完成/撤销/批粘贴/滚动或尺寸变化），不抢外部焦点；单价输入可访问名含资源类别及名称、invalid/键盘提示与实际输入关联。保留 Workbench 根组合/中断守卫、同一草稿与租约，不自动提交中间值。新增真实 Chromium CDP 组合输入+自动保存阻断（含组合未结束的非 composing 键事件反例、完成组合但编辑器仍开时不提交、Escape 还原）、中断生命周期切换原生表格后保留未提交草稿、组合期间批量粘贴反例；既有真实剪贴板成功回焦及无效提示增强断言。预备 CI 待实际验证，不声称 OS 输入法、屏幕阅读器或完整原型视觉已验收。无 DB/API/规则变更、不扩大行业验收权限。

### 103. 原生可访问表格与专业编辑器十进制反馈一致（预备，未验证）

承接 §102，不取消其独立CI；发现原生工程量/价格/费率与专业格不同，缺单字段aria-invalid/校验描述，原生价格同类资源仅序号+类别难辨。共用原有精确十进制词法校验（不改有效范围、不转换浮点、不改变空值或计零含义），自动保存、批量粘贴和两种编辑路径使用同一UI判断；原生字段明确aria-invalid、共享可读提示、价格实际资源名称作为描述、表格名称与列scope、无效样式。仅计取的费率要求明确0至1；未计取/缺失字段不误报，工程量/价格空值仍为缺失而非数值零。手动服务端校验/命令、输入修订/保存权限不变。新增3组 Chromium 探针覆盖原生数量/价格/费率空值、非法词法与计零、表头/资源描述、无写入回退；§102未完成前不得称组合PASS。不是完整屏幕阅读器/原型视觉审查，实际授权数据与G05不变。

### 101.1. G05 报表歧义防错组合实际双轮验证（2026-12-06）

固定 7adc87d33bf09d93c7f2918b0013bdfc6d8c5a77 Foundation [Push 47587771089](https://github.com/ripotala2024/wcp-service/actions/runs/47587771089) attempt1 [host145886752875](https://github.com/ripotala2024/wcp-service/actions/runs/47587771089/job/145886752875) Maven Central HTTP429（maven-resources-plugin 3.3.1）未进入宿主；同SHA failed-job重试 attempt2 host145887335951 success、原core/frontend保留成功；[PR 47587774615](https://github.com/ripotala2024/wcp-service/actions/runs/47587774615) attempt1 host145886765054 success。原始 core 两轮各253 JDK-only、16 Node、14+6+13 Python（新增实际完整报表门禁6组）、历史原版Harness校验；各739 HTTP/集成、150 Chromium，V001–V013/旧行升级/就绪、冻结参考报表全行回读及实际下载、证据V2、STOP_CONFIRMED、SYNTHETIC_FIRST_LOOP_PASS、DISPOSABLE_STORAGE_REMOVED。Expression [Push 47587771020](https://github.com/ripotala2024/wcp-service/actions/runs/47587771020) / [PR 47587774610](https://github.com/ripotala2024/wcp-service/actions/runs/47587774610) attempt1各5017 Java/15 Node成功。归档 [verification-7adc87d.json](evidence/verification-7adc87d.json)，历史原版证据校验纳入。两个截图artifact ID 15961846583/15961975747 metadata存在并绑定固定SHA，但未逐图独立视觉检查。真实授权原生四组NOT_RUN。

### 102.1 / 103.1. 专业格组合输入与原生可访问表格实际验证（2026-12-06）

固定预备 20c5ed723e4ae765b63d1ca514a819936a7eadea [47588508053](https://github.com/ripotala2024/wcp-service/actions/runs/47588508053) attempt1 三job成功，宿主145889113891 原始739 HTTP/集成、153 Chromium（工作台44组），明确 VTABLE_COMPOSING_BATCH_PASTE_REJECTED、VTABLE_REAL_CHROMIUM_COMPOSITION_AND_OPEN_EDITOR_HOLD_SAVE、VTABLE_INTERRUPTED_COMPOSITION_NATIVE_FALLBACK_NO_WRITE 与实际批量粘贴回焦 PASS；无额外业务写入，原迁移/历史/停止清理通过。固定其子候选 4d75bcd0fe44bcad2a8248a35a4f754740713d86 [47588732177](https://github.com/ripotala2024/wcp-service/actions/runs/47588732177) attempt1 三job成功；core145889838293 253 Java/16 Node/33 Python，frontend145889838282 严格应用及固定152条vendor例外/锁文件构建，宿主145889838118 原始739 HTTP/集成、156 Chromium（工作台47组）。NATIVE_PRICE_ACCESSIBLE_CONTEXT_AND_EXACT_VALIDATION、NATIVE_QUANTITY_VALIDATION_AND_HEADERS、NATIVE_FEE_ENABLED_REQUIRED_AND_ZERO_VALID 及此前三组输入法PASS；原全量真实宿主回归、迁移、停止及清理通过。仅作者夹具及 Chromium 实际/明确注入生命周期，不代表所有操作系统输入法、屏幕阅读器和完整原型已验证。

### 104. 专业格与可访问原生表格纳入实施候选（待组合验证）

Git compare 4d75bcd0fe44bcad2a8248a35a4f754740713d86 相对前实施 7adc87d33bf09d93c7f2918b0013bdfc6d8c5a77 ahead2/behind0；7文件仅前端专业格/原生表格、共享十进制UI词法校验、样式、真实浏览器测试、预备CI触发和实施说明。纳入原预备tree，不重新编写已测代码；仅额外新增前候选验证索引、原版历史校验、实施说明及独立表达式CI在历史证据变动时触发。新组合候选四工作流必须按自身SHA重新验证，不能继承父候选或预备PASS。正式宿主、计价规则、工程输入契约及采用/出具权限不变；真实授权原生四组、沿海行业率/规则/舍入/专业适用与重算、G05、行业单价及正式报表、完整固定原型视觉/OS IME/辅助技术/Office、独立审查/分支保护/生产信任仍阻断。D-041批准开发边界不变、AD-002 PROPOSED、PR Draft，不合并。

### 105. 合成单位工程、冻结项目及批量报表传输完整性（预备，未验证）

承接 §104，补齐旧三类合成导出（单位工程 XLSX、冻结项目 XLSX、两类有序批量 ZIP）与既有参考报表的传输完整性差距：候选响应固定版本 WCP-SYNTHETIC-DOWNLOAD-1、精确Content-Length、实际字节SHA256、nosniff/no-store及固定附件名；独立 scope SHA256 按换行规范文本绑定导出kind和实际section/run/revision、project/batch/原scopeHash或明确有序成员。批量仅在原服务完成全量授权、校验及生成后返回，未变更事务/规则/写入/授权或现行/历史语义。前端在有界分配前验证长度/类型/版本/附件名/预期scope，按流逐字节校验、拒绝截断/超长/错SHA/非ZIP起始，验证完成才创建下载；单位工程旧选择失效或卸载不发布，项目保留原取消及重试。单文件8MiB与包24MiB研发上限沿用原批量每成员/总包边界，超限显式拒绝（非生产容量批准）。既有普通参考XLSX已有独立协议，本次不改。HTTP原生测试加强实际响应摘要/独立scope核对，Chromium新增三组真实响应变异反例（报表字节损坏、ZIP错scope、冻结XLSX错摘要）及恢复，不允许失败下载；待固定预备CI。SHA为机械传输/身份一致性，不是签名、不验证所有ZIP语义、行业正式报表或来源真实性。实际行业样本与正式出具仍BLOCKED。

### 104.1. 专业格及可访问原生表格实施组合双轮实测（2026-12-06）

固定 c19b20004551daca7660d7d645874a3d0d02bd16 [Foundation Push 47589306897](https://github.com/ripotala2024/wcp-service/actions/runs/47589306897) / [PR 47589310084](https://github.com/ripotala2024/wcp-service/actions/runs/47589310084) attempt1均三job成功，core各253 JDK-only/16 Node/33 Python与历史原版证据校验；原始宿主145891664040/145891674335各739 HTTP/集成、156 Chromium（工作台47），新增六组专业格IME/原生量价率可访问性回归、V001–V013、实际冻结参考报表与证据V2、STOP_CONFIRMED、SYNTHETIC_FIRST_LOOP_PASS、DISPOSABLE_STORAGE_REMOVED通过。[Expression Push 47589306859](https://github.com/ripotala2024/wcp-service/actions/runs/47589306859) / [PR 47589310067](https://github.com/ripotala2024/wcp-service/actions/runs/47589310067) 各5017 Java/15 Node成功。归档 [verification-c19b200.json](evidence/verification-c19b200.json) 并加入原版历史证据验证。截图artifact元数据15962237026/ 15961368841，不称已逐图独立审查。真实授权源四组NOT_RUN。

### 105.1. 报表传输完整性预备实际验证（2026-12-06）

固定 827c33bab0c219628d958fa4a9b911efdaab1547 [Foundation 47592680180](https://github.com/ripotala2024/wcp-service/actions/runs/47592680180) attempt1三job均success，core145902433849 253 Java/16 Node/33 Python，frontend145902433853严格应用/固定152 vendor例外及锁文件，宿主145902433641原始739 HTTP/集成、159 Chromium（工作台48、项目汇总21）。REPORT_BROWSER_CORRUPT_BYTES_REJECTED_AND_RETRY、REPORT_BROWSER_UNIT_ARCHIVE_SCOPE_REJECTED、REPORT_BROWSER_FROZEN_XLSX_DIGEST_REJECTED_AND_RETRY实际PASS；HTTP核对实际字节SHA/长度/有序scope，原授权/历史/导出逐项等回归、迁移和停止清理通过。未执行实际行业源/正式报表。

### 106. 报表传输完整性纳入实施候选（待组合验证）

Git compare 827c33bab0c219628d958fa4a9b911efdaab1547 相对前实施 c19b20004551daca7660d7d645874a3d0d02bd16 ahead1/behind0；12文件仅候选报表控制器传输绑定、前端有界下载及防旧范围发布、HTTP/浏览器探针、预备CI触发与实施说明。采用已实测原tree，仅补前实施证据索引和原版历史回归及实施说明；组合自身四工作流重新验证，不能继承父或预备PASS。现有正式规则、DB、权限、保存/核价及冻结语义不改；下载摘要非数字签名，研发大小上限不是生产容量批准。真实授权原生四组、独立G05、正式行业计价/报表、完整视觉/OS IME/辅助技术/Office、独立审查/分支保护/生产信任仍阻断。D-041不变、AD-002 PROPOSED、Draft不合并。

### 107. 固定原型候选状态截图、运行身份与机械回读清单（预备，未验证）

承接 §106；原截图只有文件名和ZIP元数据，未逐图绑定实际候选及原型状态。保持原14张合成研发截图，新增项目列表、空造价书、当前结果失效报表、离开工作台确认对话框、未选择汇总、固定来源历史6张。复用原真实浏览器与业务状态，无额外业务写；仅启用 WCP_VISUAL_DIR 的合成测试捕获，禁止登录表单截图，不保存凭据、网络响应或原始DOM，固定锚点可见/禁用/焦点/原值断言前后核对。新增候选截图sidecar，绑定批准静态原型清单 Git blob ff6d2e1cef2f7ee328ce49a1d1521a385f90d329、实际 Chromium 版本/viewport、候选SHA和实际Git checkout SHA；PR默认merge ref独立核对真实commit父节点，不混同分支HEAD与宿主BuildIdentity；另绑定CI run/attempt。既有artifact workbench-visual-1440 保持名称，实际上传20张PNG、20个sidecar和1份汇总清单。收集后按预期文件集合、有界普通文件/规范JSON、PNG块CRC/尺寸、实际字节SHA256、锚点/原型状态与同一运行身份进行独立回读；5个作者机制测试含缺图/额外文件、陈旧候选/checkout、错摘要/PNG损坏、缺锚点/重复JSON。下载解包后可在同工具版本执行 `node backend/host/tools/visual-evidence.mjs verify <目录> <候选40位SHA> <实际checkout40位SHA> <runId> <attempt>` 复核（本地无CI身份可省最后两项）。对全部17个原型状态只报告 CANDIDATE_PARTIAL_CAPTURE_ONLY 或 NOT_CAPTURED；汇总/固定来源参考等补充场景不硬映射未实现原型状态，确认对话框为不同动作的部分证据。此为候选截图与结构断言可追溯/传输机械完整性，不是原型视觉比较、实际图像内容独立审查、读屏/OS输入法/Office或正式行业验收；visualAcceptance始终false，完整视觉门禁仍NOT_RUN。待真实CI，不影响原批准范围、DB/API、计价或出具权限。

### 108. 项目列表本地授权范围搜索、阶段筛选、名称排序及空态（预备，未验证）

已批准 FR-02、PAGE-projects、STATE-projects-empty 及首链项目读取支持搜索、筛选和排序。仅补现有项目列表已读取且授权数据的本地字面搜索（NFKC/忽略大小写/首尾空白，不发新HTTP、不做跨企业查询）、实际返回阶段选项及名称升降序（默认原服务端顺序，稳定比较）、明确数量/无匹配与无可访问项目两个空态、清除筛选并恢复键盘焦点、创建并成功重读后清筛使新项目可见；打开工作台/汇总/参考或忙时禁用筛选，登录/退出清空，不存浏览器持久状态。未新增单位工程批量读取、树结构、专业/归档筛选或权限扩展，不假装完整 FR-02。沿用原 API、真实项目创建/租户隔离及所有数据库计数。新增3组实际浏览器断言：已授权本地搜索、空态、清除/回焦与无额外列表GET；实际阶段与稳定排序；创建后显示；原其他账号及跨企业测试加强空态和搜索不泄露。§107 增加项目空态图及相应机械锚点，预期21张、全部17状态中11个候选部分状态（不等于完整视觉验收）。保留原真实宿主及所有验证门禁；新预备候选需自身真实CI，不能继承前SHA PASS。无行业规则、DB/API变更，不扩大出具权限。

### 107.1. 首次截图采集失败保留与锚点诊断修正（2026-12-06）

固定 bc5b3eb82eb477a7385a3dced0fdaefea3db5a5d [Foundation 47595216727](https://github.com/ripotala2024/wcp-service/actions/runs/47595216727) core/frontend通过，新增5组visual机制测试PASS；实际宿主145910493949在ACTIVE_TAB_HOVER_CONTRAST后工作台37组、9张真实截图已采集，随后TimeoutError退出，临时存储清理通过；未生成完整截图包，绝不将部分结果认定为候选PASS。静态复查原费率状态select只有包裹label，严格getByLabel可能包含option文本（具体失败锚点原日志未输出，尚需验证）。补明确aria-label保持名称语义，不放宽精确匹配；项目阶段/排序select同样明确名称。锚点前/后失败只记录固定capture名、阶段、锚点键和异常名，不输出DOM/凭据。子候选完整复测，保留此前失败，不改变业务校验或视觉通过边界。

### 108.1. 实际项目筛选与截图采集完成，费率截图集合修正（2026-12-06）

预备 b03a4e616402c2c83049043709f93241eb1911f8 [47595591665](https://github.com/ripotala2024/wcp-service/actions/runs/47595591665) core/frontend成功、浏览器前三组后在阶段/排序断言失败；修正候选 0871c713c24964f4ec4ba7751f3ca45267ca8c85 [47595724503](https://github.com/ripotala2024/wcp-service/actions/runs/47595724503) core/frontend成功，实际宿主145912129475的完整运行脚本已PASS（项目列表13组、工作台48、项目汇总21；739 HTTP/集成、162 Chromium，正常停止及临时存储清理），21张新制式截图与sidecar全部采集，施工取费锚点亦通过。末尾新增证据清单步骤因未迁移旧 rate-reference-1440.png 明确 VISUAL_FILE_SET_MISMATCH，故整个CI仍失败、无完整artifact、不得快进实施分支。核对原费率参考脚本，改为相同captureVisual并增加固定来源、原始键、未查询/禁用锚点，不将费率参考假冒批准原型状态。保留原文件和严格集合检查，实际应为22张PNG、22份sidecar与1份总清单（原基线实际15张，§107的14张计数漏记费率参考）。组合重新执行全量真实CI，视觉验收仍NOT_RUN，不改业务行为或规则。

### 109. 项目下单位工程按需展开与重新授权后直达造价书（预备，未验证）

承接已批准 FR-02/FEAT-04/PAGE-projects 与 EVENT-open-book，现有项目列表一次展开一个已授权项目，使用既有 GET /api/v1/projects/{id}/sections、无跨项目预取、无新API、无租约/业务写；折叠/切换筛选/刷新/打开其它面板/退出卸载并取消请求，重新展开或显式重读重新获取。逐行验证实际 tenant/project/唯一UUID/版本身份和形状、100条既有API返回上限，任一不符全量拒绝，绝不显示混入行；明确空态、错误/重试、修订与计算状态为读取时摘要而非当前报价。子目入口仅传所选sectionId，工作台重新读取并验证本次授权列表成员后复用原load（独立授权/锁/修订/草稿/历史/防旧结果），不存在时不得自动选其他工程或申请租约。新增4组实际浏览器反例/正例：空项目展开无租约；注入其他企业真实响应后整批拒绝、原请求重试；直达时新列表缺失目标则拒绝且无租约；真实选择重开396.00及250工程量、原租约资格与关闭释放。原保存/核价、DB计数及旧显式下拉选择路径保留，未新增阶段/专业/归档管理。新增项目-单位工程展开截图，修正后预期23张截图与sidecar（含既有rate-reference）和总清单，仍只11/17候选部分状态，非独立视觉或行业验收。新预备CI待验证，不继承父候选未完整PASS，不扩大业务/授权/出具范围。

### 110. 项目关联文件真实采用版本只读视图（预备，未验证）

依据已批准FR-17/FEAT-06/PAGE-files与D-035默认独立方向，关联“文件”明确为工程采用的业务版本引用而非上传文件。项目级只读入口使用已存在单位工程列表授权接口，一次明确项目范围读取；沿用§109逐行tenant/project/UUID/版本形状及上限，复用可取消读取hook、会话更换销毁，失败或刷新不保留旧列表为新授权结果。逐工程展示实际pricePlanVersionId和ratePlanVersionId、输入修订、计价配置及单位工程作用域；仅显示当前采用引用，不代表行业地区价格、费率选择或完整价格文件，不增DB/API，不写租约或业务。历史计算与冻结报表继续独立原绑定，不自动升级；共享/复制/修改/版本切换及传播权限仍未放行，不能称FR-17完成。新增2组真实浏览器断言：与实际HTTP返回两种独立版本逐项一致、无修改或租约操作、拒绝重读清除旧引用并显式恢复。补STATE-files-populated部分候选截图（24张+sidecar，12/17部分状态）；组合待验证。共享与专业适用、真实授权源、独立G05、正式报表/完整视觉/独立审查/分支保护/生产信任仍BLOCKED，AD-002 PROPOSED，Draft不合并。

### 106.1. 报表传输完整性实施组合双轮实测（2026-12-06）

固定 3f6904a9dc73e66a35ff7db2135e17b7663bed7c Foundation [Push 47594618443](https://github.com/ripotala2024/wcp-service/actions/runs/47594618443) / [PR 47594621245](https://github.com/ripotala2024/wcp-service/actions/runs/47594621245) attempt1均三job成功，core145908589749/145908598988各253 JDK-only、16 Node、33 Python，frontend严格应用及原152固定vendor例外、锁文件构建；原始宿主145908589595/145908598977各739 HTTP/集成、159 Chromium（工作台48、项目汇总21），三组报表响应变异拒绝/恢复、原实际授权/范围/报表冻结、V001–V013、STOP_CONFIRMED、SYNTHETIC_FIRST_LOOP_PASS、DISPOSABLE_STORAGE_REMOVED。Expression [Push 47594618445](https://github.com/ripotala2024/wcp-service/actions/runs/47594618445) / [PR 47594621239](https://github.com/ripotala2024/wcp-service/actions/runs/47594621239) attempt1各5017 Java/15 Node成功。工作流head为上述候选，原PR实际checkout ab75e5d6b7eabe1108324f8a1098217f9322ec11（merge到main c3583e4），不混同BuildIdentity。归档 [verification-3f6904a.json](evidence/verification-3f6904a.json)，纳入原版历史证据验证。真实授权四组NOT_RUN。

### 109.1. 项目筛选、严格截图集合与单位工程展开实际预备验证（2026-12-06）

固定 08ff03999b1fed0350e1f8eb4cc44a2fd0017dd8 [Foundation 47596299987](https://github.com/ripotala2024/wcp-service/actions/runs/47596299987) attempt1三job成功；原始宿主145913961578 739 HTTP/集成、162 Chromium（项目列表13、工作台48），前述3组项目筛选、费率状态锚、原费率参考截图迁移、22张PNG及sidecar严格清单实际PASS。原生日志 WCP-VISUAL MANIFEST_VERIFIED 22 captures 11/17 partial states，artifact [15964918982](https://github.com/ripotala2024/wcp-service/actions/runs/47596299987/artifacts/15964918982)，ZIP SHA256 597f88ce4d8f0599bf56dc57c482b9dd2f5f25c660005978c40e20f3b6b5920a。保留§107.1/108.1先前失败，未放宽文件集合/锚点。固定 9767add9342bed573632c6b31b51a8b7125051ff [Foundation 47596550136](https://github.com/ripotala2024/wcp-service/actions/runs/47596550136) attempt1三job成功；宿主145914762166 739 HTTP/集成、166 Chromium（工作台52），PROJECT_SECTION_DISCLOSURE_EMPTY_NO_LEASE、PROJECT_SECTION_DISCLOSURE_SCOPE_MISMATCH_REJECTED、PROJECT_SECTION_DIRECT_OPEN_REVALIDATES_MEMBERSHIP、PROJECT_SECTION_DIRECT_OPEN_ACTUAL_REOPEN_AND_LEASE实际PASS；原始数据、计算修订与租约回归、正常停止及清理；23 captures 11/17 partial states，artifact [15965296529](https://github.com/ripotala2024/wcp-service/actions/runs/47596550136/artifacts/15965296529)，ZIP SHA256 5a664a0488ebbb8b45e930b2888e496ab98a1277e3d48408a2c19018e5985d33。仅候选机械捕获与浏览器行为证据，不称完整视觉或行业验收。

### 110.1. 项目关联文件实际只读版本视图验证（2026-12-06）

固定 f0e20d40e6f3ed03cc064513b80ab22eeceb6db4 [Foundation 47596954220](https://github.com/ripotala2024/wcp-service/actions/runs/47596954220) attempt1三job成功，宿主145916064591原始739 HTTP/集成、168 Chromium（工作台54）；PROJECT_ASSOCIATIONS_ACTUAL_INDEPENDENT_PRICE_RATE_REFERENCES、PROJECT_ASSOCIATIONS_DENIED_REFRESH_CLEARS_STALE_AND_RECOVERS PASS。实际 HTTP 对齐每工程价格/费率版本UUID、无业务写/租约、403反例清除旧引用再读恢复；原项目树/筛选/报表/历史/迁移等全量回归、停止及清理通过。WCP-VISUAL MANIFEST_VERIFIED 24 captures 12/17 partial states，artifact [15965935439](https://github.com/ripotala2024/wcp-service/actions/runs/47596954220/artifacts/15965935439)，ZIP SHA256 fa9eede62857105ec57fdede410feda130a782918dd98308099ee66151bf3981，CI中实际校验每张截图及sidecar，未独立逐图审查。共享、复制、切换和传播仍未放行。

### 110.2. 截图证据、项目筛选、单位工程树与关联版本纳入实施候选（待组合验证）

Git compare f0e20d40e6f3ed03cc064513b80ab22eeceb6db4 相对前实施 3f6904a9dc73e66a35ff7db2135e17b7663bed7c ahead6/behind0，19文件限候选前端、现有真实浏览器/截图采集与机械清单、预备CI触发及实施说明。纳入已实测原tree，新增前实施证据归档及原版历史校验、上述验证说明；新组合自身四工作流及PR真实merge checkout的截图身份仍须重新验证，不继承预备PASS。§111基础数据中心独立预备候选 474c0436ceb03e996c123799702e40abb41cd78e 尚未纳入；如后续实际通过，按已验证文件差异接续并保留此新增证据索引与实施说明，不覆盖历史证据。未变更正式宿主、DB/API、计价规则、共享采用、正式出具权限。真实授权原生四组、沿海规则/行业价率/舍入、独立G05、正式报表、原型实际对照/OS IME/辅助技术/Office、独立审查/分支保护/生产信任仍阻断。D-041不变、AD-002 PROPOSED、Draft不合并。

### 111. 基础数据中心固定计价配置版本只读查询（预备，未验证）

依据FR-20/D-023/FEAT-03/PAGE-basedata，使用实际既有 GET /api/v1/standards/configurations，展示配置ID/依据代码/数据修订、实际沿海预算专业阶段、证据类型、固定定额/资源/规则组件版本及来源定位，空组件明确未绑定。仅合成研发配置的adoptionAllowed可真，所有calculationAllowed必须假（V003开发约束）；整批核对ID/依据修订唯一、可采用和证据类型、绑定组件、有限字段/数量形状，拒绝被篡改的正式放行标记；重新读取清除旧结果，关闭或退出取消，不存本地或发业务写。现有费率与普通定额参考入口独立保留；不假装有行业计价规则、工程类别、精度/调整字典或正式上传、导入、启用权限，不关闭FR-20/OQ-11。新增2组实际浏览器断言：HTTP配置目录逐项真实展示、无写入/启用；注入参考配置错误采用及计算放行标志，整批拒绝并原样恢复。新增STATE-basedata-populated部分候选截图，25张+sidecar、13/17部分状态；STATE-basedata-rejected为真实导入场景而非本次篡改诊断，保持NOT_CAPTURED。真实宿主及视觉清单待新候选验证，保留实际授权源/G05/完整视觉与正式交付门禁。

### 110.3. 项目导航、关联版本与严格视觉清单组合双轮实测（2026-12-06）

固定 4921472c04cb9f2c230f600ac5992959721c6b19 [Foundation Push 47597693345](https://github.com/ripotala2024/wcp-service/actions/runs/47597693345) / [PR 47597697051](https://github.com/ripotala2024/wcp-service/actions/runs/47597697051) attempt1三job均success；原始core各253 JDK-only/21 Node（含5 visual机械测试）/33 Python、固定历史验证；frontend严格应用检查及原152条锁定vendor声明例外、锁文件构建；原始宿主145918443609/145918455365各739 HTTP/集成、168 Chromium（工作台54），项目筛选/展开/直达/关联版本及既有全量回归通过；V001–V013、STOP_CONFIRMED、SYNTHETIC_FIRST_LOOP_PASS、DISPOSABLE_STORAGE_REMOVED通过。每轮24 captures 12/17 partial states，Push [artifact 15965393668](https://github.com/ripotala2024/wcp-service/actions/runs/47597693345/artifacts/15965393668) SHA256 7632f557634c69fbe65beb559698e6b94dc3057b4bb05e67586e7d18914ddb02；PR [artifact 15965373883](https://github.com/ripotala2024/wcp-service/actions/runs/47597697051/artifacts/15965373883) SHA256 aafed843486c6d90bb53f8d6f294a74aa133e28899d7f6f0f967e6f6481d507e；实际PR checkout 853f2ad8bcc0aaf6a2bc64c5c1678fea9a1de149，独立于workflow head，已实际通过清单身份校验。[Expression Push 47597693421](https://github.com/ripotala2024/wcp-service/actions/runs/47597693421) / [PR 47597697134](https://github.com/ripotala2024/wcp-service/actions/runs/47597697134) 各5017 Java/15 Node成功。归档 [verification-4921472.json](evidence/verification-4921472.json)。真实授权源四组NOT_RUN，原型完整对照及独立逐图审查未执行。

### 111.1. 基础数据中心真实预备验证及纳入实施候选（2026-12-06）

固定 474c0436ceb03e996c123799702e40abb41cd78e [Foundation 47597411870](https://github.com/ripotala2024/wcp-service/actions/runs/47597411870) attempt1三job成功；core145917548502 253 Java/21 Node/33 Python，frontend145917548420严格应用与锁定vendor声明例外，宿主145917548283原始739 HTTP/集成、170 Chromium（费率参考浏览器7组）。BASE_DATA_ACTUAL_CONFIGURATIONS_NO_ADOPTION_OR_INDUSTRY_APPROVAL、BASE_DATA_TAMPERED_APPROVAL_FLAGS_REJECTED_AND_RECOVERY均PASS；读实际配置、伪造放行标志整批拒绝、恢复、无业务写，完整迁移/既有回归/正常停止和清理通过。25 captures 13/17 partial states， [artifact 15965582603](https://github.com/ripotala2024/wcp-service/actions/runs/47597411870/artifacts/15965582603)，SHA256 b096c8bb027b0c07eeec91afa070a532c14c6a10b0eac701a093b2af48228127。未新增行业/导入/启用权限。

以前实施 4921472c04cb9f2c230f600ac5992959721c6b19 为唯一父提交，明确共同祖先 f0e20d40e6f3ed03cc064513b80ab22eeceb6db4，复制预备候选6个非说明文件的已验证字节，保留实施新增的历史索引/说明及本次前实施证据索引；仅追加§111与本节，不覆盖原说明。新组合自身四工作流待验证，不能继承父/预备PASS。独立预备 fa02391376b961d8daaba6de0f5529e668535184（§112批量导出范围核对及费用参考截图）尚未纳入，需通过真实宿主后按明确共同祖先及已验证差异接续。真实授权源、行业黄金、正式规则/共享/导入/出具、完整原型对照及独立验收仍阻断；AD-002 PROPOSED，D-041不变，PR保持Draft不合并。

### 112. 合成项目批量报表显式范围核对与二三部分参考状态证据（预备，未验证）

依据已批准 PAGE-project-report/STATE-project-report-check、PAGE-part23 的部分研发场景；保留现有ZIP下载协议、顺序及服务端全量校验。两类批量下载前使用现有可访问确认对话框，列出实际选中单位工程及修订/运行或历史批次/时间/成员数；确认意图按当前内存范围重新核对，取消/Escape不发HTTP、不下载、回原焦点。仅确认下载合成研发报表，绝不增加正式出具、项目总价、纸型、正式模板、互斥方案/锁定/空表/表头等未建模能力，不声称原型校验完整。当前无有效结果工程明确提示不可纳入，已授权历史冻结不受影响；不将未选择状态假冒全项目费用无效。原二三部分参考试算不改规则/保存/导出，仅在真实1313.55结果时补候选状态截图。新增1组真实浏览器断言，原2类批量正反例改为实际确认后下载；冻结选择顺序/取消与无请求断言、当前无效提示、历史独立语义、预期27张PNG/sidecar及15/17部分原型状态。当前截图原型不等同正式计价视觉验收；未实现项目整体费用无效判定及真实标准包导入拒绝状态仍NOT_CAPTURED。新预备候选待真实CI，保留所有审批和行业门禁。

### 113. 项目汇总及冻结回执严格读取校验（预备，未验证）

补强既有合成汇总客户端的响应防错，不改变服务端业务授权、计价或冻结算法。逐项验证候选/历史/明细的对象、项目身份、严格false出具标记、数量边界、UUID、修订、版本/构建及非负两位小数形状，非READY不得携带运行/金额，重复工程或批次拒绝。预览与本次选中的不可变运行逐字段对齐；用BigInt分验证服务端已返回金额的精确加总（不在客户端核价、不采用浮点或行业舍入）。冻结回执再核对顺序、成员数量、显式意图及新冻结预览的全部成员/总额、按既有WCP-SUMMARY-SCOPE-1规范重新计算SHA256范围摘要；历史明细头必须与已读取历史条目一致。异步校验后仍核查取消/本地冻结命令，任一异常不展示错误金额、不开放相关报表，未确认冻结命令保留供原样重试；只在校验及原意图清理成功后展示冻结。新增4组真实浏览器反例：实际候选响应重复成员、实际预览错误一分总额、实际已提交冻结错误范围摘要后原命令重放、实际历史详情头变异后恢复；保持原数据库批次数和真实报表/范围确认断言。新预备候选需独立完整CI；不构成额外行业规则、正式出具或批准。


### 111.2. 基础数据中心组合双轮实测（2026-12-06）

固定 558e60bfa5a942ab8f9332101aee7405ad490898 [Foundation Push 47598526505](https://github.com/ripotala2024/wcp-service/actions/runs/47598526505) / [PR 47598531294](https://github.com/ripotala2024/wcp-service/actions/runs/47598531294) attempt1全部成功；各253 JDK-only、21 Node、33 Python、739 HTTP/集成、170 Chromium（费率参考浏览器7、工作台54、项目汇总21），实际配置目录及放行反例、V001–V013、既有完整机制、STOP_CONFIRMED、SYNTHETIC_FIRST_LOOP_PASS、DISPOSABLE_STORAGE_REMOVED。实际PR checkout 940937c5ddaa39c6f73cb3f3699a823921682c0f，25 captures 13/17 partial states；Push [artifact 15966555234](https://github.com/ripotala2024/wcp-service/actions/runs/47598526505/artifacts/15966555234) SHA256 2f45437caef3a9d7219b869f6f99a9b6369b9b95c101a38705736b81ee294245；PR [artifact 15966387168](https://github.com/ripotala2024/wcp-service/actions/runs/47598531294/artifacts/15966387168) SHA256 a71738a0088fa162704a6a44fa13e1ad798e2e8243711987e7ae918abfd93d05。[Expression Push 47598526488](https://github.com/ripotala2024/wcp-service/actions/runs/47598526488) / [PR 47598531269](https://github.com/ripotala2024/wcp-service/actions/runs/47598531269) 各5017 Java/15 Node；[历史证据](evidence/verification-558e60b.json) 归档及纳入原版门禁。真实授权原生四组仍NOT_RUN。

### 112.1 / 113.1. 报表范围核对及严格汇总回执预备真实验证（2026-12-06）

固定 fa02391376b961d8daaba6de0f5529e668535184 [Foundation 47598227575](https://github.com/ripotala2024/wcp-service/actions/runs/47598227575) attempt1 三job成功，实际宿主145920179694 739 HTTP/集成、171 Chromium（项目汇总22），REPORT_BROWSER_BATCH_REVIEW_CANCEL_NO_REQUEST_AND_FOCUS及二三部分参考原真实结果通过，27 captures 15/17 partial states，[artifact 15966028150](https://github.com/ripotala2024/wcp-service/actions/runs/47598227575/artifacts/15966028150) SHA256 9f9ffa14322a32e87e44ee6056f0f3bbaccddcf1be5def22394d65c66fa28e4c。固定其子候选 8bd8fc389e6c855a1fdb01fcada005623f912a6e [Foundation 47598751788](https://github.com/ripotala2024/wcp-service/actions/runs/47598751788) attempt1三job成功；core145921840412 253 Java/21 Node/33 Python，frontend145921840726严格应用及固定152 vendor例外、锁文件，宿主145921840690原始739 HTTP/集成、175 Chromium（项目汇总26），SUMMARY_CANDIDATE_DUPLICATE_FAIL_CLOSED_AND_RECOVERY、SUMMARY_WRONG_EXACT_TOTAL_REJECTED_AND_RECOVERY、SUMMARY_WRONG_FREEZE_SCOPE_DIGEST_PRESERVES_INTENT_AND_EXACT_REPLAY、SUMMARY_HISTORY_HEADER_MISMATCH_REJECTED_AND_RECOVERY和先前确认取消均PASS，原数据库批次数、迁移、停止及临时存储清理通过；27 captures 15/17 partial states，[artifact 15966192535](https://github.com/ripotala2024/wcp-service/actions/runs/47598751788/artifacts/15966192535) SHA256 f1d10973e048ffbcc922d374bb68927f64310cf4dd90133b3c4481af01302729。仅合成研发，真实授权原生四组NOT_RUN。

### 114. 实际截图独立取回检查与续接检查点（2026-12-06）

从GitHub授权连接器实际下载 fa02391 / run47598227575 artifact15966028150 ZIP（3369714字节），本地独立SHA256与原artifact一致；Python zipfile/hashlib/Pillow 对55个唯一文件（27 PNG + 27 sidecar + manifest）逐文件核对集合、PNG字节数、SHA256、实际解码尺寸、对应sidecar身份/锚点/原型状态；全部匹配固定candidate/checkout fa02391376b961d8daaba6de0f5529e668535184、run47598227575 attempt1、Chromium141.0.7390.37、批准静态原型blob ff6d2e1cef2f7ee328ce49a1d1521a385f90d329。已查看27图接触表及项目列表原尺寸：主要差距为项目列表上部操作占高及raw枚举、专业造价书欠正式业务金额列/费率与报表工作区尚非完整原型；现有截图体现真实研发候选而非正式造价。禁止以截图文件完整性或此初步候选图目视检查替代独立运行原型对照、屏幕阅读器/OS输入法/Office或行业验收，EV-MVP01-VISUAL仍NOT_RUN。未捕获STATE-project-report-invalid（完整项目费用有效性未建模）、STATE-basedata-rejected（真实授权导入契约/权限未核定），不强行补假状态。

纳入§112/113已验证代码：以 558e60bfa5a942ab8f9332101aee7405ad490898 为唯一父，明确预备共同祖先 474c0436ceb03e996c123799702e40abb41cd78e，对7个非说明文件逐项核对共同祖先与实施当前同一blob（新增文件确认不存在），直接引用已验证Git blob；保留全部历史证据及说明，追加本轮验证记录、前实施证据索引及原版历史校验。组合候选必须自身四工作流复测，不能继承预备PASS。下一阶段优先收敛真实沿海样本与固定原型实际比较、首链 AC-01–15 适用证据缺口和可重复真实运行说明，避免继续扩张合成演示掩盖行业门禁。真实授权标准源、独立G05与行业适用/精度/报表映射、OQ-11导入启用权限、共享方案及独立审查/生产信任未解决；无授权数据不跑真实源或G05。D-041不变、AD-002 PROPOSED、PR #2 Draft不合并。

### 115. 严格汇总回执组合实际双轮验证（2026-12-06）

固定 `309b0596bef7566847e595f52c89fa7216826767`，PR #2 Draft，实际分支HEAD一致；Foundation [Push 47599750511](https://github.com/ripotala2024/wcp-service/actions/runs/47599750511) / [PR 47599754811](https://github.com/ripotala2024/wcp-service/actions/runs/47599754811) 及 Expression [Push 47599750504](https://github.com/ripotala2024/wcp-service/actions/runs/47599750504) / [PR 47599754798](https://github.com/ripotala2024/wcp-service/actions/runs/47599754798) 全部 completed/success，读取全部八个 job 原始日志。Core 145925004863/145925017762 各253 JDK-only、21 Node、14+6+13 Python，原版历史证据/阻断/过期回归至558e60b；frontend 145925004692/145925017818 锁文件构建、严格应用与固定152条vendor声明例外；Expression 145925004646/145925017485 各5017 Java/15 Node。Host 145925004835/145925017667 各739 HTTP/集成、175 Chromium（项目汇总26），新增范围核对取消无请求及回焦、重复候选、错误精确总计、错误冻结scope摘要保留意图并原样重试、历史明细头错配均PASS；V001–V013（既有V012行升级）、实际数据库数量、依赖恢复、STOP_CONFIRMED、SYNTHETIC_FIRST_LOOP_PASS、DISPOSABLE_STORAGE_REMOVED。PR真实checkout `cecb0eae8cb3ba6327bd1257b83823ab69deefa1`，不可混同分支候选。

两轮截图均27 captures/15 of 17 partial states，固定 [Push artifact 15967315242](https://github.com/ripotala2024/wcp-service/actions/runs/47599750511/artifacts/15967315242) SHA256 f9722bea6f7ed05dbf84bc872f30c376d8bc619d6d8961097602470e868f4913；[PR artifact 15966587267](https://github.com/ripotala2024/wcp-service/actions/runs/47599754811/artifacts/15966587267) SHA256 69720beb6514b704d7f7e78e27c4c46e89d43355c50b3631ed4218657de7e921。已核对原始日志及artifact元数据，未独立下载该候选截图或运行原型；§114前候选目视证据不可继承为正式视觉验收。四个真实授权源组明确NOT_RUN。归档 [verification-309b059.json](evidence/verification-309b059.json) 并加入原版历史回归；新归档提交自身仍需CI。

### 116. 首链验收收敛、真实源与运行交接（2026-12-06）

以§9不变的AC为准，映射固定309b059双轮原始宿主日志及§115证据，不把作者测试计数视为业务验收。PASS（限定）只表示所述合成/基本授权/隔离运行条件实际观察；PARTIAL/BLOCKED不得在正式dev-verify改写为PASS。

| AC | 研发证据状态 | 已观察及尚缺项 |
| --- | --- | --- |
| AC-01 | PASS（合成首链） | project/section/item HTTP、项目列表13与工作台54、实际重开及固定配置目录；真实行业工程不在限定PASS内。 |
| AC-02 | PASS（合成首链） | 独立套额身份、数量与资源及回执重放，原item/input/工作台与实际DB计数；真实标准采用仍禁用。 |
| AC-03 | PARTIAL | 86组计算、双价格/普通取费参考、来源回放与参考七表的合成验证；缺授权原生真实源、行业适用采用/价格、精度、正式子目/单位工程结果。 |
| AC-04 | PASS（合成首链） | 工程量/价格改变后失效、重新核价与修订绑定，旧结果拒绝用于当前报表。 |
| AC-05 | PASS（合成首链） | 零率和未计取明确区分、冻结基数与结果；实际沿海费态和优先级须核定。 |
| AC-06 | PARTIAL | 缺量/价/率、纯内核缺耗量和失败保留，缺真实标准包导入缺项诊断及管理权限（OQ-11）；不得靠默认零。 |
| AC-07 | PASS（合成首链） | FAILED-REOPEN-LATE 16组含真实浏览器失败后重开与历史成功保留。 |
| AC-08 | PASS（合成首链） | 计算历史与追踪、改价后重开，冻结汇总及参考运行/报表独立回读。 |
| AC-09 | PASS（合成首链） | 项目/工程/套额/输入/计算命令幂等、异内容冲突及真实并发回执；新命令产生独立实例。 |
| AC-10 | PASS（合成首链） | 409、保留草稿/原命令及人工冲突恢复、真实租约56组，不静默覆盖。 |
| AC-11 | PARTIAL | LOCK-RACE 36、FAILED-REOPEN-LATE 16与旧修订/历史、冻结回执重试通过。同步锁与响应延迟不冒充独立异步执行/发布晚到；明确调度契约后补对应并发试验。 |
| AC-12 | PASS（合成首链） | DRAFT 16、AUTOSAVE 16、断网/丢响应/重登/按账号隔离及原命令恢复；OS输入法与辅助技术非本状态通过。 |
| AC-13 | PASS（基本授权范围） | 未登录、跨企业、同企业未授权、撤权、历史/追踪及写入/重放拒绝；不替代完整生产信任、共享权限与审计专项。 |
| AC-14 | BLOCKED | G-05沿海预算真实项目、独立期望、实际地区/距离/专业适用、正式单价及报表映射尚未核定。参考结果和作者夹具不可补写黄金数据。 |
| AC-15 | PASS（隔离研发运行） | 两轮实际干净检出、构建、V001–V013首次/重复迁移、缺依赖/配置503与恢复200、停止和清理；复现说明见[宿主README](../../../backend/host/README.md)。独立本地复跑、持久化试用部署/生产安全仍未验。 |

合计：11项限定PASS、3项PARTIAL、1项BLOCKED。此为证据覆盖盘点，不是dev-verify放行。

**真实源准备。** 读取固定 wcp-docs@d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc 发布目录元数据，reference-import.mjs 的5个原CSV blob SHA及 coastal-fee-source-audit.mjs 的11个CSV blob SHA与声明字节数全部匹配（16/16）；未下载CSV正文、执行实际导入/费用计算或传入普通CI。源存在、许可、实际字节与来源可采用是不同判断。目录中还有四个不同非空工程数据库blob（部分路径重复同blob）；固定《19-计算验收样例与黄金数据目录》仍明确G-05尚未建立，不能把既有内河样例或文件名认作沿海预算金标。后续只在授权隔离runner对冻结副本运行g05-intake.py inventory；优先找到实际沿海预算普通子目，否则由客户授权编制人员独立保存旧程序工程及结果。按[g05-intake.md](g05-intake.md)核定独立期望、适用/地区/距离/精度/报表、独立来源映射后执行；当前四组真实原生NOT_RUN、G05 BLOCKED。

**视觉准备。** 固定源git tree核实 index.html blob 53a8ec81f9bb991b05afc16e5863c369a494d6df（1251160字节）。实际原型比较仍缺授权本地原件及可同时运行的候选；本次本地Git访问因DNS失败，未执行原型。沿用[visual-contract.md](../../prototypes/wcp/visual-contract.md)九页面17状态和固定候选实际截图，逐态记录共同1440px视口及实际动作、作用域、布局、缺失内容、焦点与可访问性。STATE-project-report-invalid和STATE-basedata-rejected保持NOT_CAPTURED，分别等待实际项目费用有效性、OQ-11导入权限/契约，不制造假状态。原型seed和固定HTML不能作为正式业务逻辑或黄金输出。

下一阶段优先取得授权隔离执行环境、实际G05旧工程/审批/独立期望，执行真实参考与原型差异对照；在明确OQ-11、OQ-17/19及AC-11调度契约前不擅自启用导入、共享或异步发布。继续保持D-041、AD-002 PROPOSED、独立评审、生产信任及正式报表门禁；PR #2不转ready、不合并主干。

### 117. 验收收敛提交双轮实际复验（2026-12-06）

固定 `5d1a4196e30088197dc87f7852f22fde084ae272` Foundation [Push 47604565732](https://github.com/ripotala2024/wcp-service/actions/runs/47604565732) attempt1 host145940132434 Maven Central HTTP429（maven-resources-plugin 3.3.1 POM），尚未进入运行；同SHA failed-job retry attempt2 host145940876168 实际成功；core/frontend 145940877616/145940899238成功。[PR 47604570111](https://github.com/ripotala2024/wcp-service/actions/runs/47604570111) attempt1 core/frontend/host 145940145702/145940145897/145940145855 成功。读取八个成功job及原失败host日志。各253 JDK-only、21 Node、33 Python，原版历史记录/阻断/过期校验明确覆盖309b059；frontend严格应用与152 lock-bound vendor声明例外。宿主各739 HTTP/集成、175 Chromium、27 captures/15 of 17 partial states，V001–V013、既有V012升级、停止及临时存储清理PASS，四组真实授权源仍NOT_RUN。PR实际checkout `020b7cfd6c9488cc1f036ef709987f88fa766e1a`。[Expression Push 47604565721](https://github.com/ripotala2024/wcp-service/actions/runs/47604565721) / [PR 47604570097](https://github.com/ripotala2024/wcp-service/actions/runs/47604570097) 各5017 Java/15 Node通过。截图 [15969410583](https://github.com/ripotala2024/wcp-service/actions/runs/47604565732/artifacts/15969410583) 与 [15969270493](https://github.com/ripotala2024/wcp-service/actions/runs/47604570111/artifacts/15969270493) 原始日志及元数据摘要一致；不等于独立逐图原型验收。历史索引 [verification-5d1a419.json](evidence/verification-5d1a419.json) 及原版历史回归纳入，后继提交重新验证；保留首次失败。

### 118. 固定原型原件的本地隔离采集及逐态配对入口（预备）

通过GitHub授权连接器重新读取已批准的固定 index.html（原件blob 53a8ec81f9bb991b05afc16e5863c369a494d6df），源码行3881–4001、4174–4350、4635–4712、5158–5212、5340–5364、5459–5627、6111–6401、6672–6787、7285–7338、7383–7441、9694–9722与boot核实九页面17状态实际导航及表单/对话框入口。原型是三个内联script、自包含演示；当前本地Chromium可用但私库Git DNS失败，未取得可执行原件字节，不声称运行。禁止复制受保护原件或真实数据到服务仓、普通CI及公开工件。

新增原件采集工具 original-prototype-capture.mjs：仅授权本地非CI、仓库外固定原件、Git blob与长度校验；既有候选清单须通过实际全部图/sidecar/身份/PNG完整性复验；新建本人私有目录，逐态独立浏览器context，在内存路由仅提供固定HTML，阻断其他请求，不访问外部服务，不提交正式/草稿输出、不执行重置确认、不注入内部S或伪造无效结果。仅用原有UI选择seed、表单、菜单、真实可见/禁用锚点；报表异常只尝试可达原型seed状态。任何不可达或锚点失败均NOT_CAPTURED，不硬改数据凑17状态。基线逐态对照索引保留原件全视口1440x960与候选局部图的差异，标记PAIR_READY_FOR_HUMAN_REVIEW而非视觉通过；不跑像素等同性或业务值比较。原件拒绝导入状态仍只是原型既有演示，不能补候选OQ-11缺口。普通CI仅语法、错误原件拒绝与配对索引机制两组作者测试；原件实际采集及人审仍NOT_RUN，实际OS输入法、读屏/Office亦未运行。无DB/API/正式规则变更，不提升正式AC或dev-verify状态。命令见host README；D-041不变、AD-002 PROPOSED、PR Draft不合并。

### 119. 原型采集准备提交的双轮真实验证（2026-12-06）

固定 `c2661aee9abce6a36e83d0e20c19415c15e7242d`，[Foundation Push 47605947922](https://github.com/ripotala2024/wcp-service/actions/runs/47605947922) / [PR 47605951195](https://github.com/ripotala2024/wcp-service/actions/runs/47605951195) attempt1各三job成功，core145944457282/145944468532各253 JDK-only、23 Node（新增原件pin拒绝、逐态配对机制2组）、33 Python，固定原版历史证据校验至5d1a419；frontend145944457547/145944468483严格应用、锁文件与152 vendor例外；host145944457542/145944468619各739 HTTP/集成、175 Chromium（项目汇总26）、V001–V013迁移/旧行升级/依赖故障恢复/停止及临时存储清理PASS。PR真实checkout `28c733cec0f342b656682e1dc87b06f9105ef75f`。[Expression Push 47605947849](https://github.com/ripotala2024/wcp-service/actions/runs/47605947849) / [PR 47605951127](https://github.com/ripotala2024/wcp-service/actions/runs/47605951127) 各5017 Java/15 Node。四工作流八Job原始日志已读，实际候选截图工件 [15969377600](https://github.com/ripotala2024/wcp-service/actions/runs/47605947922/artifacts/15969377600) SHA256 941e6305064701581d3b3c64d5f14bb5ac190cbc8fee875252f845b026946db5、[15969587268](https://github.com/ripotala2024/wcp-service/actions/runs/47605951195/artifacts/15969587268) SHA256 bdea5b6d14a3814c3193d7f814f3b879f5a7ed4b0325673616ea9c3e0157ffa7，27 captures/15 of 17 partial states。原件未实际运行，不声明视觉通过。归档 [verification-c2661ae.json](evidence/verification-c2661ae.json) 并追加固定Harness历史检查，当前新增提交不得继承父候选运行PASS。四组真实授权源仍NOT_RUN，AC-14仍BLOCKED。

### 120. 云执行环境与原件专用审计（2026-12-06）

用户明确希望继续利用云端执行环境。实际本地容器已核实 Java/Node/Python、Chromium及Python Playwright可用，Docker/Maven命令不可用；github.com/api.github.com/raw.githubusercontent.com DNS/curl均失败（HTTP000，curl6）。GitHub连接器可读私有源仓。为避免把原件或业务数据复制到服务仓/普通Foundation CI，不增加跨仓库token、不修改主干：在私有源仓 wcp-docs 固定d2907c85基础上建立独立分支 audit/mvp-01-private-prototype-cloud，提交 [095350c165fddeb75d208200b3e1088347a57459](https://github.com/ripotala2024/wcp-docs/commit/095350c165fddeb75d208200b3e1088347a57459)，只增加专用工作流（只读contents权限）。原件固定blob、字节长度及Git SHA校验；独立runner仅读取HTML单一blob，不checkout实际工程库，不输出原始文本/图/数据，不上传工件；浏览器执行沿用§118原UI动作、隔离上下文及路由/CSP，输出固定状态、无文本布局几何、截屏尺寸及摘要，临时文件清理。即使运行成功亦仅机械原件状态采集，不替代人工逐态视觉对照或业务验收。

[专用审计运行 47610419395](https://github.com/ripotala2024/wcp-docs/actions/runs/47610419395) attempt1 job145958574392、attempt2 job145958790861 均completed/failure，steps为空、原始日志下载均返回BlobNotFound，未观察到任何实际HTML读取/浏览器执行/清理。具体启动失败原因尚未取得，不能断言配额、权限或代码故障；保留两次失败，不标记原件已运行。源仓仅增加上述非主干审计分支，无源码或真实数据搬运，无新授权/密钥。若能取得批准的固定index.html原文件或授权专用runner执行条件，直接按§118工具运行；不制造模拟原型冒充固定原件。此轮不推进真实规则采用、G05或生产出具；D-041不变、AD-002 PROPOSED、PR #2保持Draft不合并。

### 121. 固定原型原件云容器实际运行与逐态截图对照（2026-12-06）

用户直接上传批准的 index.html 原件。独立读取1251160字节、Git blob SHA1 53a8ec81f9bb991b05afc16e5863c369a494d6df 与固定源完全一致；SHA256 42737b3a8e08d8a93fd481ab15e09d775796bf674c8a3e0ccb084e9ac7ee3772。此前源仓专用审计的 ubuntu-latest/no external action 第二提交8a94093c7ca77cdec9cf97fc70bbb50d73f1a65c，run47610758531/job145959669146 仍runner_id=0/steps=[]，不得记为执行；本轮实际在ChatGPT云容器完成，不依赖该源仓runner。

**执行方法与范围。** Linux Debian Chromium 144.0.7559.96 / Python Playwright，1440x960 CSS viewport、DPR1，每态独立浏览器context，offline、阻断请求、禁止service worker/下载、popup/原生dialog及pageerror检查。首次HTTP内存路由导航被环境浏览器策略拒绝（ERR_BLOCKED_BY_ADMINISTRATOR）；改用Playwright page.set_content载入已核对的原件UTF-8文本，未改HTML、未注入S/计算规则、未修改正式业务数据或点击正式出具/重置确认。实际该轮不是§118 Node CLI完整执行，而是按同一状态契约移植的独立Python审计；无外部请求、成功状态无页面异常。15张实际全视口PNG全部解码校验。浏览器版本、字体、seed数据不同；候选截图为工作区域/弹层而非完整视口，不作像素阈值验收。原件、原始截图及完整几何/本地诊断不提交仓库；本次私有对照包（5张逐态拼图、候选备选图、audit.json）SHA256 b9cbfd8fd0616da83ed1ba25af8a5b0d1bd5a557b42fbf966535d9cbb7583de0，audit.json SHA256 2d17556d4880162f4e461ea3a198b077a6bf79df0538b779d14dec5cd270336d，仅会话私有证据，不声称可从GitHub下载。

**实际对照候选。** c2661aee9abce6a36e83d0e20c19415c15e7242d，Foundation Push47605947922 attempt1 artifact15969377600，ZIP SHA256 941e6305064701581d3b3c64d5f14bb5ac190cbc8fee875252f845b026946db5。再次独立核对55项文件/27张PNG解码、尺寸、SHA256、sidecar和manifest身份；使用其中1440x960 viewport对应的截图（并查看专业表格、工程树、单价、施工取费、项目汇总等备选图）。原件9/9页面成功打开、15/17状态捕获；候选15/17状态局部捕获；14/17可实际配对并完成初步目视差异检查。三者不等于视觉通过。原件两个异常状态遍历现有可见有子目种子工程未找到可达错误（SEED_STATE_NOT_REACHABLE），不是证明状态不存在；禁止直接改feeValid制造证据。

| 状态 | 原件运行 | 候选截图 | 初步差异/边界 |
| --- | --- | --- | --- |
| STATE-projects-empty | CAPTURED | PARTIAL | 均有筛选空态；原件保留项目摘要、树式工作区及右侧详情，候选为简化列表。 |
| STATE-projects-populated | CAPTURED | PARTIAL | 候选已可展开工程、进入造价书；原件统一树及属性抽屉、紧凑筛选操作与候选布局不同。 |
| STATE-book-empty | CAPTURED | PARTIAL | 均有空子目/套额入口；原件库章节树、子目区域与空详情布局更接近批准设计。 |
| STATE-book-populated | CAPTURED | PARTIAL | 候选专业网格/工程树/原生表均有；原件单一密集工程→部→定额→合计、基价与市场价分列、右库上下分区、底部工料机2/3+换算1/3及通栏调整列表，候选分模式和三栏布局尚未对齐。 |
| STATE-book-adjust | CAPTURED | PARTIAL | 原件实际标准换算页签与三面板；候选XS试算和采用证据不是标准换算/配合比/辅助全功能。 |
| STATE-book-confirm | CAPTURED | PARTIAL | 原件重置确认，候选离开工作台确认；两者均有自定义弹窗，不是同一业务动作，不比较文字/尺寸等同性。 |
| STATE-glj-populated | CAPTURED | PARTIAL | 原件全工程资源价格汇总、多价格/耗量/税率列、批量刷价；候选合成采用价格/计算追溯，右定额库仍常驻，待按作用域重排。 |
| STATE-fee-populated | CAPTURED | PARTIAL | 原件类别分列费率、右设置区、下费用组成、乘系数入口；候选合成费用表/选择器，真实费率规则及对应布局未闭合。 |
| STATE-section-report-preview | CAPTURED | PARTIAL | 原件独立报表树、预设/纸型、纸面预览；候选研发明细预览，不冒充正式模板。 |
| STATE-section-report-invalid | NOT_CAPTURED | PARTIAL | 原件现有seed未触发；候选有效性拒绝已有截图；不可配对。 |
| STATE-part23-populated | CAPTURED | PARTIAL | 原件项目科目树及金额/公式编辑，候选参考算术面板；实际行业科目、取值口径与编辑界面未闭合。 |
| STATE-project-report-preview | CAPTURED | PARTIAL | 原件项目独立报表树及纸面汇总；候选明确纳入/冻结工程费及版本记录更严格但不是正式项目报表。 |
| STATE-project-report-check | CAPTURED | PARTIAL | 原件方案互斥/锁定/空表/表头及快照示意；候选核对明确工程、修订、运行及授权的研发批量导出；保留后端门禁，不能只抄原型的示意成功。 |
| STATE-project-report-invalid | NOT_CAPTURED | NOT_CAPTURED | 原件seed未触发，候选未捕获；真实项目费用有效性门禁仍待闭合。 |
| STATE-files-populated | CAPTURED | PARTIAL | 原件工程关联概况/文件清单双表；候选当前关联版本只读目录，真实共享/复制/删除待OQ-17/19。 |
| STATE-basedata-populated | CAPTURED | PARTIAL | 原件计价依据、调整类型、精度、取费工程类型四组只读表；候选版本目录，真实目录与权限分界待实施。 |
| STATE-basedata-rejected | CAPTURED | NOT_CAPTURED | 原件提交表单后固定缺失项拒绝演示实测；候选OQ-11未开放，不能以模拟拒绝替代真实导入。 |

原件成功态在1440宽无整页横向溢出；造价书、单位工程报表、基础数据中心等有纵向滚动，未作900/1280原件全面审计，亦未覆盖辅助技术/OS IME/Office。界面结构/视觉密度差异来自实际截图观察；候选为局部区域，不能据此断言全局顶部导航不存在。原件含参考/历史/演示数据，本次不比较金额、不批准行业结果。

**收敛顺序：** 先在已批准的设计承接范围内做主导航/项目与单位工程双作用域、统一项目树及右侧详情、造价书密集列和库/底部联动布局对齐，保持现有真实授权、租约、草稿、幂等和计算状态。次序推进工料机及施工取费的布局与真实可用数据映射；报表独立树/预览及二三部分科目在已批准业务规则与模板范围内收敛，明确研发参考输出；基础数据四组只读信息以授权原始源为准，OQ-11不擅自放开导入。不能凭原型静态演示补正式业务门禁，不能把原件捕获标成视觉验收PASS。当前AC-03/06/11 PARTIAL、AC-14 BLOCKED、真实源四组NOT_RUN、D-041开发边界与AD-002 PROPOSED保持；PR #2 Draft不合并。7651b30的四工作流平台状态已见success，本节不冒充已归档该提交全部原始日志或继承为后续提交PASS。

### 122. 原型差异收敛首批实施：项目属性与造价书联动布局

§121 的 cba7051 文档提交 PR Foundation core / Expression 原始日志均在 git diff --check 因 mvp-base.md EOF 多余空行失败（145964262941 / 145964262382），已清除，不冒充该提交通过。基于实际固定原型截图，首批只调整已授权 UI 的呈现，不改变任何业务读写契约：项目列表增加右侧只读属性抽屉，明确选中项目、阶段、修订、状态与当前企业，直接使用授权列表行；展开工程时同步选中，切换筛选/重读/打开工作台时清除旧属性。无新增网络查询、租约、持久化、工程金额推导，现有工程列表仍按明确项目逐次授权读回，进入工作台独立复核。保留现有项目/关联文件/汇总入口及权限逻辑，不把尚未实现的归档/真实项目管理属性伪造成可用功能。

造价书主表和右侧定额库在1440/1280宽度采用原型同向停靠；底部详情归入主表列，工料机与换算采用2:1，两者下方调整列表通栏；窄桌面回落顺序为主表、库、详情。工料机单价、取费、报表和历史不再常驻定额库/子目详情，释放专业表格宽度。保持可访问表格/VTable/只读工程树、原生输入及同一草稿/租约/计算机制。未增加未授权定额分类、真实费率、行业结果列或正式报表模板。布局回归增加实际授权属性选择/清除、无额外API、非造价书全宽，以及1440/1280/900布局检查。待本提交实际双轮原始日志及截图复核；原件和候选不同数据及截图范围，不作像素等同性结论，D-041与AD-002 PROPOSED、AC-03/06/11、AC-14及真实数据门禁保持。

### 123. 首批布局双轮验证与造价书/工料机当前明细列

固定 7d433de1284a9f6c373aeab7cf62b661dc5a4155 Foundation [Push 47612639957](https://github.com/ripotala2024/wcp-service/actions/runs/47612639957) / [PR 47612643599](https://github.com/ripotala2024/wcp-service/actions/runs/47612643599) 均成功。已读取core/frontend/host六job及PR Expression 47612643651原始日志，PR实际checkout 99add41b2613a43b40eaffd71da6883566a23eed。每轮739 HTTP/集成、177 Chromium（新增项目属性无请求与筛选清除、非造价书不显示库和底部区；原有1440/1280/900布局检查调整为原型2:1+通栏）、27 captures/15 of 17 partial states，停止和清理PASS。Push Expression未触发（路径过滤，不虚构本SHA双轮Expression）。前端严格应用检查及152锁绑定vendor例外不变。[截图Push 15971219688](https://github.com/ripotala2024/wcp-service/actions/runs/47612639957/artifacts/15971219688) SHA256 d063ef1f339912ea950b6320d11fa75303dc947735ad138f9c3f11c14e4bb374；[PR 15972485988](https://github.com/ripotala2024/wcp-service/actions/runs/47612643599/artifacts/15972485988) SHA256 77978b561fe2048f6cee1621f178cf9bf2c8e8cd7797e65c5fd3e4d55b1c57d6。原件对照依§121，不冒充新候选视觉审批。

本批在现有可访问造价书同表增加单位工程/第一部分的只读层级行与本工程当前有效直接费小计；VTable普通表、工程树同步显示当前直接费，既有列顺序及工程量编辑索引不变。工料机表保留标准基价、采用价格及资源实例身份，新增类别、当前实际耗量和合价；VTable追加对应结果列，既有编辑索引不变。禁止把采用价称为已批准市场价、不推算基价/市场价行业价差、不跨子目合并资源；未开通的分部维护、标准取费类别与正式报告仍不开放。

当前明细复用已有只读 /api/v1/calculations/{runId}/trace：当前计算完成后可利用其回读，数据库重开时提供显式读取入口。readCurrentBookDetail 要求成功run、完整运行身份及金额文本完全匹配当前已验证历史指针、所有子目/资源成员集合和关系匹配、已保存数量和价格按精确十进制文本等值，拒绝重复/缺失/跨作用域/非数字结果，不使用Number、不重新计价；全部成功才投影各行原始冻结金额/实际耗量。无匹配明细则各行 —；输入修改、未确认命令、冲突或结果失效时自动隐藏，历史追溯独立。浏览器新增真实回读路径、错误成员注入拒绝、原真实回读恢复、金额/耗量与服务端精确文本一致、无未授权写入。所有业务写入、租约、草稿、幂等和计算规则保持。待本提交双轮真实验证与截图复核，AC及行业门禁不提升。

### 124. 密集造价书双轮验证、施工取费布局及明细完整性

固定 b4bead41f92b21142e50efd58b56d02f500e6436，[Foundation Push 47613952506](https://github.com/ripotala2024/wcp-service/actions/runs/47613952506) / [PR 47613957787](https://github.com/ripotala2024/wcp-service/actions/runs/47613957787) 均成功，各三Job，PR实际checkout86804b8dd8cd43fa82b0dde53e711b90323acb0b。PR Expression 47613957834成功，push按路径未触发。七Job原始日志已读：每轮739 HTTP/集成、178 Chromium（工作台56、项目列表14、项目汇总26）、27截图/15 of 17 partial states、停止及临时存储清理PASS。当前明细重新读取、错误成员拒绝、真实响应恢复、草稿金额消隐和资源列精确值测试PASS。工件Push15971979556 SHA256 b6407e6c74d8d01233ff1750122d8682be49356e00c62d15d0cc9bb03c6f73be、PR15972573064 SHA256 31ebf225376a46101a3a678121be19d1078b5e441bbc233274dab88513728c44；后者独立下载核对55项唯一文件/27 PNG解码、尺寸、SHA256及27 sidecar身份。检查fee-1440实际截图，确认原取费页仅为选择器，继续推进如下范围。

本次施工取费以原件主表/右设置/下方费用组成结构实现；只展示现有合成FEE-DEMO及服务端当前直接费/取费/合计，不新增行业费率、公式、乘系数或正式计取。保持VTable费率编辑列位置、原生状态/比例输入、草稿/保存和结果有效性控制。工料机显示原始标准耗量、当前冻结有效耗量、实际耗量、合价；不跨子目合并。显式“读取当前计算明细”改用已有服务端仅当前有效成功运行的/report GET，历史/计算追溯仍为/trace。加强readCurrentBookDetail：固定合成配置、完整现有运行身份、无issues、严格100子目/300资源上限、子目来源/单位/基数/数量、资源来源编号/行编号/单位/原始或已保存调整有效耗量/价格、完整唯一成员；BigInt仅校验冻结的资源金额→子目直接费→运行直接费加总一致，不进行价格或行业公式复算；高精度差异拒绝，未核对金额保持—。已保存XS的有效耗量按冻结运行返回，不擅自推算或声明独立业务复算。增加四组Node纯机制测试、真实当前/report读取、伪造金额拒绝、费用组成及改动消隐断言。待新候选双轮真实日志和截图复核；四真实授权源NOT_RUN、AC-03/06/11 PARTIAL、AC-14 BLOCKED、AD-002 PROPOSED，D-041范围及PR Draft保持。

### 125. 施工取费双轮通过及工程/项目报表目录与已核对纸面预览

固定 b90e45bd029ca0a887b5294e52dd2c892a2aeb82，Foundation [Push 47614803588](https://github.com/ripotala2024/wcp-service/actions/runs/47614803588) / [PR 47614807890](https://github.com/ripotala2024/wcp-service/actions/runs/47614807890) 各三Job均成功，PR Expression 47614807899通过（push路径未触发），PR实际checkout e0586e92a267ee2e273d066529dc574687f60fe5。两轮739 HTTP/集成、179 Chromium（工作台57、项目列表14、项目汇总26），FEE_NATIVE_MATRIX_SETTINGS_AND_SERVER_COMPOSITION及CURRENT_DETAIL_REOPEN_SCOPE_REJECT_RESTORE_AND_EXACT_RESOURCE_COLUMNS通过，四组明细校验Node纯机制测试通过，停止及临时存储清理PASS。实际视觉工件Push15972789160 SHA256 5faf263fff9e67496680c1877858cc58c618a9d0416651e1fcd91a09341b1de8、PR15973147692 SHA256 ade3e101b97d9728e0f1e041257d6b040c6104d920715fff69ca7680cd069718；后者独立下载并校验55唯一条目、27 PNG实际解码/尺寸/字节数/SHA256、27 sidecar及清单身份完全匹配。仍为15/17局部截图，不声明正式视觉验收。

依据§121原件实际报表树/纸面预览，本批实现复用ReportWorkspace的独立工程/项目报表目录，使用真实内容定位与焦点管理，不虚构行业模板或独立导出。单位工程目录按计算汇总、定额、工料机、实际冻结换算组织，未获得有效且核对过的明细时目录禁用；错误/本地未同步明确阻断导出，可返回造价书。预览复用§124当前明细校验（运行身份、数量/价格、资源完整成员、精确金额汇总），并验证冻结换算与已保存调整的项目/采用修订/规则/四系数、资源唯一成员、原始/有效耗量关联；不重新计算行业规则或换算乘数，不替代服务端授权/当前运行校验。未核对的响应不进入预览、不能触发下载。项目级目录区分当前纳入范围/已核对所选预览/历史冻结批次/冻结工程费报表/绑定当前冻结批次的二三部分参考试算；未加载或无可定位内容的目录禁用。保留已确认纳入、历史、未确认冻结记录、批量导出前核对、已有下载摘要/范围校验及参考输入状态，不因目录定位发新请求或改变业务状态。纸面样式为网页展示，不声明A4分页、打印、PDF、正式模板或完整项目总造价。新增两组纯机制校验及真实宿主浏览器异常换算读回拒绝、目录焦点/布局/不发请求、保留项目纳入及历史身份断言，待新候选双轮验证。真实授权源四组NOT_RUN、AC-03/06/11 PARTIAL、AC-14 BLOCKED、D-041与AD-002 PROPOSED、Draft及不合并main边界保持。

### 126. 报表双轮实测及关联文件、基础数据、顶层作用域收敛

固定9bd5ec2a24b0029890e1d1b1939dedf369190c22，Foundation [Push 47617456994](https://github.com/ripotala2024/wcp-service/actions/runs/47617456994)首次宿主145980736172在构建阶段连接maven.jeecg.com依赖超时，未进入应用验证；重跑宿主145981235899成功，core/frontend成功。[PR 47617462428](https://github.com/ripotala2024/wcp-service/actions/runs/47617462428)三Job均成功，PR实际checkout ee27892710106cd2cc1de1c85499be08c0f06c48，PR Expression47617462487成功。双宿主原始日志每轮739 HTTP/集成、181 Chromium（工作台58、项目汇总27），SECTION_REPORT_DIRECTORY_AND_INVALID_FROZEN_READBACK_REJECTED、PROJECT_REPORT_DIRECTORY_CURRENT_SCOPE_PRESERVED、XS_ADOPTION_BROWSER_REPORT_SAME_FROZEN_TRACE均PASS，清理/停止PASS，27截图15/17局部状态。工件Push15973839955 SHA256 7f58988512cc10368695cc424d223f046d0102983ce277985f5b3829b0af2ea6、PR15973879454 SHA256 526ccb806c706230d675d07a91b6df77e88066276cb79e466067bf502e13dc2a（平台元数据，未宣称独立下载本候选）。新六组明细/报表Node测试、应用严格类型及152固定vendor例外通过。原件关联文件和基础数据中心对应状态截图再次检查，固定原件不入仓库。

本批关联文件按原件总览/清单双表实现，复用一次已授权单位工程快照。上表列真实工程专业/阶段/配置/修订及价格、费率版本ID；下表保留按工程的实际独立引用（条数为关联关系数而非物理文件数），不推断归属、共享、版本切换、条目数或行业造价。读取拒绝时两表同时清除。基础数据分计价依据、定额调整类型、精度配置、工程类型四组；计价依据实际配置目录，工程类型组仅另列已授权配置声明专业阶段（明确非取费工程类型目录），其余未经授权/核定目录明确未接入，不复制原件13/29/115等未核定目录数字，不生成虚假行业条目；实际合成XS与精确十进制展示仍是研发能力而非行业配置。拒绝目录标记时不显示旧范围。

顶层项目管理、计价工作台、基础数据中心按真实打开面板区分，当前模块与项目级/单位工程级作用域可见。项目列表仅在项目管理模块挂载，筛选状态仍在父组件；工作台入口必须来自当前已授权显式属性选择/展开或既有打开项目/单位工程按钮，不默认进入、不记忆凭证。退出工作台切换顶层模块复用原有leave/volatileWork/closeWorkbench/relinquish流程；运行中禁止切换、仅内存草稿弹窗取消仍保留状态，持久草稿仍按身份保留，释放租约后才切换。清除会话仍独立确认；项目管理与其他模块不能并发创建项目。基础数据中心可进入既有来源参考页并返回重读配置，不默认查真实源或回退为合成。当前项目级汇总/关联文件仍沿用已有关闭行为及持久冻结意图；不启用未经批准的共享或行业数据。

新增浏览器断言：概况/清单实际绑定与撤权同步清除；四组及范围读取边界/错误标记清除；参考导航重开目录；顶层显式授权进入、退出释放并真实重开、内存草稿两种顶层切换取消及焦点恢复。待本候选双轮宿主原始日志和截图复核。D-041、AD-002 PROPOSED、AC-03/06/11 PARTIAL、AC-14 BLOCKED、四真实授权源NOT_RUN、Draft/未合并main均保持。

### 127. 关联与导航PR实测及前台隔离试用预备

02c45df0f21ad24acdf3a3ba1c4fa81c405e3c59 的[PR 47622806658](https://github.com/ripotala2024/wcp-service/actions/runs/47622806658)三个Job通过；实际checkout d25883d5bca856fb10031459f3610cd7f250e16a；host145997458581原始日志739 HTTP/集成、184 Chromium（工作台59、草稿17、费率来源浏览器8、项目汇总27），APPLICATION_NAV_AUTHORIZED_SCOPE_EXIT_RELEASE_AND_REOPEN、APPLICATION_NAV_VOLATILE_DRAFT_CANCEL_PRESERVES_WORKBENCH、BASE_DATA_REFERENCE_NAV_REOPENS_AUTHORIZED_CATALOG及关联拒绝/恢复全部PASS，临时存储清理/停止通过。PR Expression47622806611成功；[Push 47622803488](https://github.com/ripotala2024/wcp-service/actions/runs/47622803488) core/frontend成功、宿主仍运行（本节记录时），不继承双轮完整PASS。PR工件15976502041独立下载ZIP SHA256 1b94e8abf11b2527e13fdff6c7b87ee70c43788c0b968ba17573c1dc1cffa725，55项唯一、27 PNG实际解码/尺寸/长度/摘要、27 sidecar和清单候选/checkout/run/attempt均核对；15/17局部态。实际关联双表、基础数据四组生效；行业目录仍未接入。上一个报表工件15973879454亦完成独立下载及同等校验（§126平台元数据之后补做），报表目录/纸面样式真实可见，非正式视觉验收。

为不取消实施分支仍运行的Push，前台试用候选先在prep/mvp-01-foreground-trial单独验证，未推进PR #2。复用实际隔离运行路径增加显式--trial和CI专用--trial-check，默认verify不缩减原回归。试用拒绝真实来源、工件目录、远程Docker、非专用端口/已有同名容器、非固定工具链或旧JAR构建SHA；所有服务仍仅loopback。随机合成账号仅私人TTY显示，启动后保持前台，Enter停止和清理，无持久业务库；不自动开放公网、不启用正式数据。容器先create记录本次ID再start，以便失败时定向清理；MySQL探测密码走继承环境不放docker argv。新增实际CI试用启动/浏览器首链、跨租户、真实报表摘要及停止/清理，仍须原始日志，不能用脚本语法或准备代码冒充通过。完整命令见backend/host/README.md，人工交互未运行，本会话容器缺Docker/Maven，真实源/G05/正式部署仍按原门禁。D-041/AD-002 PROPOSED、AC-03/06/11 PARTIAL、AC-14 BLOCKED保持。

### 128. 首批真实目录从数据包到暂存 SQL 的逐行核对

服务端基线 `7eb1c936b3b6e6774eda5a69ccebe06cc8f4197f` 的 Foundation [push](https://github.com/ripotala2024/wcp-service/actions/runs/47654418038) 和 [PR](https://github.com/ripotala2024/wcp-service/actions/runs/47654422605) 各三个 Job 成功，[PR Expression](https://github.com/ripotala2024/wcp-service/actions/runs/47654422642) 成功；PR 实际 checkout 为 `629d9625417cb06c4af6056362a8f9317c603515`。双宿主合成 MySQL 均完成 38 份文件元数据、97,866 行目录的全量回读及同版重放，日志内四组真实来源均为 NOT_RUN。

真实包由 wcp-docs 提供，ZIP SHA-256 为 `9765bdca057a2b681df6045e3aa52c9ee7439891ef1b20df3051e371cfbdac9a`。打包工具的标准库校验证据见[对应数据包提交](https://github.com/ripotala2024/wcp-docs/commit/dda42d6040839970fbf46a1a463bdfd2db36857d)。服务端在私有临时环境用自身固定的源清单独立复核：38 个文件、18,844,511 字节、152,825 条数据；清单规范摘要 `cd085813744755050106162ba7381d59737e0af2d5eff2c8aa116acd49e65ec5`。七表包含工料机库 3、定额库 6、定额章节 1,085、定额目录 8,091、工料机类型 29、工料机 9,202、标准消耗 79,450 条。关系检查未发现空键、重键、缺失引用或层级环。

使用上述基线原生成器生成事务 SQL，同时从真实 ZIP 重新解析原文进行独立比对。38 份文件元数据及 97,866 条目录记录的文件身份、序号、复合键、完整 UTF-8 字段、规范负载和摘要全部相符。租户 91001、版本 `v0-candidate-disabled` 时，SQL 为 102,540,702 字节，SHA-256 为 `4a7b7b7f6021b5d9019ed3f349b3f3a9173efaedb2b9246608f86f9a2d5f0a74`。原始行与 SQL 未入库或上传。本轮私有执行环境无本地 Docker daemon，真实包的 MySQL 提交、重放、只读抽查仍待专用宿主回执。命令见[私有演练说明](../../../backend/host/tools/bootstrap-staging.md)。其余 CSV 的业务映射、四组授权源业务运行、独立 G05、正式计价另行验收。

导入顺序第 25 组先核对船机台班组成。上述真实包覆盖 3 个工料机库，4,015 条组成记录全部通过同库工料机引用及库内来源唯一性检查。发现 1 个船机编号跨库复用；两张源表的基价字段有 4,014 条文本相同，1 条十进制值不同。两处值均保留，待核定价字段用途。该轮只读预检未向数据库写入船机组成。

### 129. 计算补充第 25 组的真实来源关系

依据[固定来源的计算链补充关系](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/业务与表关系梳理/24-计算链补充表关系.md)，在 §128 同一真实 ZIP 上运行 `bootstrap-preflight.py --group25`。十二表 15,745 条全部完成逐表行数与关系核对。源数据仅在私有环境读取。七表 MySQL 暂存与这十二表的来源核对是不同验收项。

| 来源 | 记录 | 实测和边界 |
| --- | ---: | --- |
| 精度方案、默认项、工料机精度 | 15 | 1 个方案、3 条默认项、11 条工料机精度。工料机精度按库、专业、类型、单位定位；11 个资源编号为空，7 个单位为空。舍入方式及项目覆盖仍待业务核定。 |
| 工料机子类 | 702 | 573 条直接连到同库上级子类，129 条止于同库类型根。9,202 条工料机记录中共有 16,236 个子类引用，16,232 个命中。其余 4 个单值引用涉及两个不同的库内键，单列待核。 |
| 船机台班组成 | 4,015 | 同库工料机全部命中。两表基价不同的记录位于船机台班组成第 3,826 条与工料机第 1,923 条（均从首条数据算起，不含标题）。 |
| 混凝土配合比、输送距离、现拌改商品 | 7,345 | 7,254 条配合比、56 条输送距离、35 条现拌改商品的资源引用均在同库命中。56 条输送距离含 28 个重复范围，14 个范围中有多种系数原文，保留各自来源行。 |
| 疏浚工况、标准岸管、排泥管线、船机替换 | 3,668 | 441 个章节及 1,240 个岸管定额引用拆分后全部命中。排泥管线有 1,431 条命中定额，另 9 条涉及 3 个缺失的库内定额键，来源均标明“不参与计算”及原因。40 条待拆行岸管的资源库与资源编号同时为空；2,074 条船机替换的原、替换船机均可定位。 |

此处核定源文件身份、关系和值的忠实呈现。来源缺项保留原状。第 25 组未写入业务库，台班价的用途、距离系数选择、疏浚调整次序、采用和计算权限继续按原验收项办理。

上一批实施候选 `af1ba9e21373d2151bcb591ee1b47455a87b616f` 的[分支宿主](https://github.com/ripotala2024/wcp-service/actions/runs/47657102803/job/146105953290)、[PR 宿主](https://github.com/ripotala2024/wcp-service/actions/runs/47657106456/job/146105963944)以及其余核心、前端和[表达式作业](https://github.com/ripotala2024/wcp-service/actions/runs/47657106477)共七项通过。两轮独立 MySQL 8.4.13 演练均以 38 份合成文件元数据和 7 条目录记录完成同版重放、只读抽查与容器清理。两轮全规模宿主另完成 97,866 条合成目录全量回读和七表首尾 14 条独立索引复核。真实包 MySQL 待在具备本地 Docker 的私有环境实际运行。

### 130. 计算补充的独立禁用暂存和同版重放

在同一服务端清单下，`bootstrap-rehearse.py --authorized-local-use <zip> --group25` 从一次验过的归档中取得七表和第 25 组原字节。补充事务只接受已存在的同租户、同包、同版本、同清单且禁用的父候选。持有父记录锁期间复用原七表的文件元数据、复合键及原文字段回读；随后把十二表按文件身份、记录序号、原文 JSON 和 SHA-256 写入独立的禁用表，同一事务内逐行复核后才给出回执。同一候选的补充重放只校验，资料冲突或篡改触发回滚。保留排除原因、待拆行和未命中引用；七表的独立读取及重放仍按原契约执行。

真实包的候选暂存映射覆盖 19 份 CSV、113,611 条记录（七表 97,866 条、补充十二表 15,745 条）。另外 19 份 CSV 共 39,214 条，仅记录文件元数据。实包已经过私有校验和 SQL 生成；以租户 91001、版本 `v0-candidate-disabled` 生成补充事务（含父候选完整核对）为 117,220,350 字节，SHA-256 `8a117737ee1017775241e4c17db8650ee70cf805e4826adf7cc415cf2028bf2e`。真实包 MySQL 提交及重放仍待专用 Docker 主机，行业计价和 G05 各自独立验收。命令及回执字段见[暂存说明](../../../backend/host/tools/bootstrap-staging.md)。

前一实施候选 `c1d68042a109c6b31da1155d2ebc55d8ab39be24` 完成[分支 Foundation](https://github.com/ripotala2024/wcp-service/actions/runs/47657924318)、[PR Foundation](https://github.com/ripotala2024/wcp-service/actions/runs/47657927904) 及 [PR Expression](https://github.com/ripotala2024/wcp-service/actions/runs/47657927884)，七项作业均成功。该候选验证了完整第 25 组只读审计；本节的补充写入与并发重放由后续候选自己的 MySQL 测试单独验证。

私有环境随后独立从 ZIP 逐条解析并解码该 SQL。38 份元数据、97,866 条父记录及键、12 份补充表的 15,745 条原文字段、序号及摘要均相符。补充数据分 79 个 SQL 批次，包括 9 条“不参与计算”及其原因、112 条“待拆行”。全部补充行的独立解码帧摘要为 `a955b4370ed040bd875f37007dd41bc9d68d20a39fc798508a06bc87f1be2217`。SQL 和原行未提交仓库。

### 131. 同一父候选下的完整规模演练

专用合成夹具按逐表数量生成 38 份 CSV，与真实包一样包含 152,825 条记录；七张基础目录 97,866 条、十二张补充表 15,745 条、十九份仅登记元数据的文件 39,214 条。所有字段值从本地作者夹具生成，未读取业务库或私有 ZIP。小型夹具继续用于数据库并发、回滚和逐字段的定向用例。完整规模夹具用于同一 MySQL 中的七表和补充暂存、全量回读、两次重放及容器回收。

在租户 91001 和版本 `private-rehearsal-v1` 下，独立本地测量合成七表 SQL 为 103,885,598 字节，真实包为 102,540,698；补充事务含父数据复核的合成 SQL 为 117,781,278 字节，真实包为 117,220,346。条数与生成语句体量均可用于本次容量演练。两者的字段分布和压缩率不同。真实 ZIP 的独立 MySQL 回执见 §132。

### 132. 真实候选 ZIP 在 Mac Podman 上的禁用暂存验收（2026-12-06）

操作者在本机 Mac 使用 Podman 5.8.5 和 MySQL 8.4.13，执行 `bootstrap-rehearse.py --engine podman --authorized-local-use <zip> --group25`，回传了脚本汇总 JSON 和退出码 0。[服务提交](https://github.com/ripotala2024/wcp-service/commit/97d52bc5e9703767f740c49d7930ac7a7c471f4b)为 `97d52bc5e9703767f740c49d7930ac7a7c471f4b`，[数据包提交](https://github.com/ripotala2024/wcp-docs/commit/dda42d6040839970fbf46a1a463bdfd2db36857d)为 `dda42d6040839970fbf46a1a463bdfd2db36857d`。

| 回执项目 | 本机实测值 |
| --- | --- |
| 引擎与输入 | `podman`，`PINNED_PRIVATE_ZIP` |
| ZIP SHA-256 | `9765bdca057a2b681df6045e3aa52c9ee7439891ef1b20df3051e371cfbdac9a` |
| 两层候选 ID 与清单 SHA-256 | `"1"`，`cd085813744755050106162ba7381d59737e0af2d5eff2c8aa116acd49e65ec5` |
| 整包 | 38 份文件元数据，152,825 条来源记录 |
| 七表目录 | `CATALOG_STAGED_DISABLED`，97,866 条，独立抽查各表首末共 14 条 |
| 第 25 组 | `GROUP25_STAGED_DISABLED`，12 份文件，15,745 条 |
| 同版重放、采用及计算 | 两层均为 `replayMatched=true`、`adoptionAllowed=false`、`calculationAllowed=false` |
| 临时容器 | `disposableContainerRemoved=true` |

本次在隔离 MySQL 中实际暂存并核对了 19 份 CSV 的 113,611 条记录，另 19 份 CSV 的 39,214 条计入整包总数，仅登记文件元数据。至此 §128–131 的真实包暂存、重放与清理已通过。行业规则采用、G05 真实工程对账及正式发布各有独立验收条件。

同一服务提交还在 Linux 上完成两次 Podman 合成数据演练。[分支作业](https://github.com/ripotala2024/wcp-service/actions/runs/47663176370/job/146125207417)和 [PR 作业](https://github.com/ripotala2024/wcp-service/actions/runs/47663180722/job/146125218359)均回报暂存、重放与清理通过。

### 133. 第 30 组标准换算的只读预检

[数据包导入顺序](https://github.com/ripotala2024/wcp-docs/blob/dda42d6040839970fbf46a1a463bdfd2db36857d/WCP开箱即用数据包/导入顺序与数据映射.md)将标准换算列为第 30 组。[固定来源汇总](https://github.com/ripotala2024/wcp-docs/blob/dda42d6040839970fbf46a1a463bdfd2db36857d/WCP开箱即用数据包/source-additional-audit-1.json)登记 5,821 条条件、14,078 条作用域、11,768 条动作、949 条分段、104 条区间替换，共 32,720 条。它们属于 §132 中仅登记文件元数据的 19 份 CSV。

私有包预检新增 `--group30`。它按库检查作用域的条件和定额，按来源标识核对动作、分段和替换，分别统计未解析条件、挂在已排除条件下的动作和缺失父条件的动作。合成回归覆盖同库关联、错库引用、排除状态与原因、清单成员身份和两组联合预检。真实包首次运行的回执及后续隔离处理见 §134。运行方法见[暂存说明](../../../backend/host/tools/bootstrap-staging.md)。

### 134. 第 30 组真实预检发现的六条跨库动作

操作者在 Mac 对服务提交 `1467895dd50e8d19fe8dd1da16442bae4e7b7a6c` 执行 `bootstrap-preflight.py --group30`。使用 §132 已校验的真实 ZIP，目录核对通过。退出码为 1，顶层为 `PREFLIGHT_BLOCKED`，第 30 组为 `GROUP30_RELATION_BLOCKED`，数据库写入、采用和计算标志均为 false。五表共 32,720 条，5,802 个条件有有效作用域，14,078 条作用域和 104 条区间替换均找到引用。

| 动作与条件的来源关系 | 真实回执对应的动作数 |
| --- | ---: |
| 同库，父条件可发布 | 11,710 |
| 同库，父条件已排除，动作已排除 | 49 |
| 全部库都找不到父条件，动作已排除 | 3 |
| 其他库存在父条件，同库无法建立关系 | 6 |
| 合计 | 11,768 |

[固定来源关系 R-017](https://github.com/ripotala2024/wcp-docs/blob/dda42d6040839970fbf46a1a463bdfd2db36857d/业务与表关系梳理/00-全量关系索引.md#L484)分别登记了缺失条件和跨库引用。旧预检以同库查找结果解释来源列“条件存在”，导致六条跨库动作同时触发 `ACTION_CONDITION_EXISTS_FLAG_MISMATCH`、`ACTION_CONDITION_LIBRARY_MISMATCH` 和 `ACTION_REQUIRES_EXCLUSION`。旧回执中的 949 条分段均关联到源标为可发布的动作，其中依赖这六条动作的数量需按动作键复核。

修订后的预检分别核对全包条件标识及同库引用。对于 §132 固定清单中的已知六条跨库动作，保留其来源字段，并将其及直接依赖的分段从同库匹配计数中隔离。其他候选中出现跨库动作，或任一组存在其他关系错误时，预检继续阻断。§135 记录了修订后真实包的隔离动作和分段数。该项只读验证保持采用和计算禁用。

### 135. 真实候选 ZIP 的第 30 组只读预检通过，六条动作隔离

操作者在 Mac 的独立工作树运行 `bootstrap-preflight.py --group30`，使用[服务提交](https://github.com/ripotala2024/wcp-service/commit/f4de7499dc8ba99de3080c55fef5670e087b5578) `f4de7499dc8ba99de3080c55fef5670e087b5578` 和[数据包提交](https://github.com/ripotala2024/wcp-docs/commit/dda42d6040839970fbf46a1a463bdfd2db36857d) `dda42d6040839970fbf46a1a463bdfd2db36857d`。已复核 ZIP SHA-256 为 `9765bdca057a2b681df6045e3aa52c9ee7439891ef1b20df3051e371cfbdac9a`。

退出码为 0，顶层回执为 `PREFLIGHT_PASS_WITH_QUARANTINE`，组回执为 `GROUP30_AUDITED_WITH_QUARANTINE`，`issues={}`。以下为本机回传的五表汇总。

| 来源 | 记录数 | 实测核对结果 |
| --- | ---: | --- |
| 换算条件 | 5,821 | 5,802 个条件有有效作用域，另 19 个按来源排除 |
| 换算作用域 | 14,078 | 4 种展开方式，14,078 条均匹配同库定额 |
| 换算动作 | 11,768 | 11,710 条匹配同库可发布条件，49 条挂在已排除条件下，3 条引用同一个缺失条件，6 条跨库动作隔离 |
| 换算分段 | 949 | 类型 4 共 802 条，类型 5 共 147 条。949 条关联到有效动作，依赖隔离动作的分段为 0 条 |
| 换算区间替换 | 104 | 104 条均关联到可发布条件 |

本次只读预检核对 32,720 条来源记录。`databaseWritten`、`adoptionAllowed`、`calculationAllowed` 均为 false。六条跨库引用继续隔离，§132 的真实 MySQL 暂存数仍为 113,611 条。

### 136. 第 35 组辅助定额的只读预检

[固定数据包来源汇总](https://github.com/ripotala2024/wcp-docs/blob/dda42d6040839970fbf46a1a463bdfd2db36857d/WCP开箱即用数据包/source-additional-audit-2.json)登记了 2,573 条辅助定额定义、412 条分段规则和 131 条疏浚特殊辅助，共 3,116 条。按[辅助定额关系](https://github.com/ripotala2024/wcp-docs/blob/dda42d6040839970fbf46a1a463bdfd2db36857d/业务与表关系梳理/22-辅助定额表关系.md)，定义的主子目与辅助子目均须在同库目录中定位。分段按同库的主、辅子目组合关联定义。来源登记其中 410 条命中，另 2 条明确标记为“不参与计算”。

疏浚特殊辅助单独关联目录。来源登记 91 条单值和 40 条“待拆行”选项，后者展开应有 955 次引用、191 个不同的同库编号。整格存在标志与拆开后的逐项引用分开核对。[来源差异说明 §2.2](https://github.com/ripotala2024/wcp-docs/blob/dda42d6040839970fbf46a1a463bdfd2db36857d/业务与表关系梳理/26-数据差异与待核项.md)

服务入口为 `bootstrap-preflight.py --group35 <zip>`，输出三表来源核对汇总。辅助定额次数、分段系数和特殊选项的业务计算均保持禁用。上述数值来自固定来源文档。§137 记录了真实 ZIP 的首次本机回执及后续检查。[命令说明](../../../backend/host/tools/bootstrap-staging.md)

### 137. 第 35 组首次真实回执与主定额列表的分隔符

操作者在 Mac 对[服务提交](https://github.com/ripotala2024/wcp-service/commit/2609af0fbb8732351e32a10042ab8cf2ff5ae741) `2609af0fbb8732351e32a10042ab8cf2ff5ae741` 执行 `bootstrap-preflight.py --group35`。使用[数据包提交](https://github.com/ripotala2024/wcp-docs/commit/dda42d6040839970fbf46a1a463bdfd2db36857d) `dda42d6040839970fbf46a1a463bdfd2db36857d`，已复核 ZIP SHA-256 为 `9765bdca057a2b681df6045e3aa52c9ee7439891ef1b20df3051e371cfbdac9a`。退出码为 1，目录核对通过，顶层为 `PREFLIGHT_BLOCKED`，组回执为 `GROUP35_RELATION_BLOCKED`。唯一错误码为 `SPECIAL_SPLIT_HOST_QUOTA_MISSING`，出现 40 次。写库、采用和计算均为 false。

| 来源 | 本机回执 |
| --- | --- |
| 2,573 条辅助定额 | 2,573 个主定额引用和 2,573 个辅助定额引用均在同库命中。来源标为有分段的定义共 416 条，取整方式 4 的 134 条继续待核。 |
| 412 条分段规则 | 410 条匹配定义，2 条按来源排除。规则类型 2 共 208 条，类型 3 共 204 条。 |
| 131 条疏浚特殊辅助 | 131 个辅助定额引用和 91 个单值主定额命中。40 条待拆记录共查到 955 次同库主定额引用，涉及 191 个不同编号。 |

[来源关系 R-021c](https://github.com/ripotala2024/wcp-docs/blob/dda42d6040839970fbf46a1a463bdfd2db36857d/业务与表关系梳理/00-全量关系索引.md#L492)登记的有效引用也是 955 次、191 个编号。旧版将每条记录按逗号拆开，去除各项外侧空白，随后将每一项都送入目录查找。因此本机旧回执只能确定 995 项中 955 项命中、40 项未命中。额外 40 项的内容及位置需由新版真实回执确定。

新版只读检查分别计数首尾空项、内部空项及同库缺失的非空编号，并单列其中只在其他库出现的次数。合法列表边缘的分隔符不计作定额引用。列表结构不完整、真实缺号和跨库引用均会阻断。§138 记录了同一 ZIP 的复核结果。

### 138. 第 35 组真实 ZIP 复核通过

操作者在 Mac 的独立工作树使用服务提交 `a93d08684c23f53ad9c7d26790d549b01f1e0843`，对 §137 的相同固定 ZIP 重新执行 `bootstrap-preflight.py --group35`。退出码为 0，标准错误为空。顶层为 `PREFLIGHT_PASS`，目录为 `CATALOG_RELATION_PASS`，本组为 `GROUP35_STRUCTURE_AUDITED`，`issues` 为空。回执覆盖 3 个文件、3,116 条记录。[服务提交](https://github.com/ripotala2024/wcp-service/commit/a93d08684c23f53ad9c7d26790d549b01f1e0843)

40 条待拆记录共出现 40 个尾部空项。首部空项、内部空项、同库未命中的非空编号、仅在其他库出现的编号均为 0。全部 955 次有效主定额引用在同库命中，涉及 191 个不同编号。§137 的其他计数复核一致，包括匹配定义的 410 条分段和按来源排除的 2 条分段。134 条取整方式 4 的定义仍待业务核定。本次只读执行的写库、采用、计算标志均为 false。

### 139. 全部 38 个来源的统一只读预检

`bootstrap-preflight.py --all-sources` 在同一份已校验的清单和 ZIP 上核对目录、第 25、30、35 组及下表的其余 11 个文件。表内行数来自固定数据包的来源汇总。完整包共有 152,825 条，其中候选禁用来源 35 个文件、152,665 条，仅供参考来源 2 个文件、118 条，仅供诊断来源 1 个文件、42 条。

| 回执 | 固定来源 | 文件数 | 来源行数 |
| --- | --- | ---: | ---: |
| `group40Audit` | 计价依据、依据关联、工程类别、费用项 | 4 | 209 |
| `group41Audit` | 费率标准、费率单元、费率项目、费率条件组 | 4 | 3,009 |
| `group90Audit` | 构件钢筋含量参考表、钢筋加工定额资源对照 | 2 | 118 |
| `diagnosticAudit` | 未参与计算清单 | 1 | 42 |

各组按自己的来源计数，跨组查用的目录、工程类别和费率标准只计入所属组。取费阶段、费用表达式、费率维度和钢筋含量均保留来源口径，本轮只验证结构及可核实的关联。[取费关系说明](https://github.com/ripotala2024/wcp-docs/blob/dda42d6040839970fbf46a1a463bdfd2db36857d/业务与表关系梳理/27-工料机消耗与取费导入.md) · [钢筋含量参考说明](https://github.com/ripotala2024/wcp-docs/blob/dda42d6040839970fbf46a1a463bdfd2db36857d/导入数据/钢筋含量参考/说明.md)

第 30 组的六条隔离动作仍按 §135 处理。第 35 组本机通过的范围见 §138。§140 记录全部 38 个文件的本机预检回执。[执行说明](../../../backend/host/tools/bootstrap-staging.md)

### 140. 固定真实 ZIP 全量只读预检通过

操作者在 Mac 独立工作树使用服务提交 `f5eef54ed61d3ae05084bb0ff3211fdee8b96f19`，运行 `bootstrap-preflight.py --all-sources`。数据包提交为 `dda42d6040839970fbf46a1a463bdfd2db36857d`，ZIP SHA-256 为 `9765bdca057a2b681df6045e3aa52c9ee7439891ef1b20df3051e371cfbdac9a`。退出码为 0，标准错误为空，顶层为 `PREFLIGHT_PASS_WITH_QUARANTINE`。写库、采用、计算标志均为 false。[服务提交](https://github.com/ripotala2024/wcp-service/commit/f5eef54ed61d3ae05084bb0ff3211fdee8b96f19) · [数据包提交](https://github.com/ripotala2024/wcp-docs/commit/dda42d6040839970fbf46a1a463bdfd2db36857d)

35 个候选禁用文件合计 152,665 条，2 个仅供参考文件合计 118 条，1 个诊断文件 42 条，总计 38 个文件、152,825 条。目录和第 25、35 组检查通过。第 30 组隔离 6 条跨库动作，受牵连分段数为 0，各组均未报告关系错误。

| 来源组 | 本机回执 |
| --- | --- |
| 40 · 计价依据和费用项 | 4 表 209 条。40 条依据关联均能定位依据。6 条定额库关联和 3 条费率标准关联可发布，10 条定额库关联排除，9 条项目表关联及 12 条阶段关联保留。87 条工程类别均为根，79 个费用项中 32 个为根、47 个命中父项、50 个有表达式。 |
| 41 · 费率 | 4 表 3,009 条。46 个项目均命中标准，其中 18 个根、28 个命中父项。2,942 个单元及 18 个条件组均命中项目。全部单元的工程类别可识别，1 个标准无条件组。 |
| 90 · 钢筋参考 | 2 表 118 条。102 条含量参考含 69 个单值和 33 个范围。16 个加工子目命中目录，核对 143 条标准消耗和 143 次关键资源引用。 |
| 诊断清单 | 1 表 42 条。42 条均有键和上下文，其中 40 条可唯一对应包内来源文件，2 条保留为来源文件待识别。 |

以上为只读预检证据。§132 的真实 MySQL 暂存证据覆盖其中 113,611 条。

### 141. 同一禁用候选下的 38 个来源暂存与重放

`bootstrap-rehearse.py --all-sources` 在本机一次性 MySQL 中分三批准备目录 7 表、第 25 组 12 表、其余来源 19 表。每批使用相同租户、候选和清单。最后一批在持有候选行锁的同一事务内复核前两批、写入其余来源并逐行回读比对。重放再次检查行号、完整字段原文、摘要、来源角色和隔离标记。第 30 组按固定清单和已核对的引用关系定位隔离行，参考和诊断角色随行保存。

对 §140 固定包，三批分别应有 97,866、15,745、39,214 条。最后一批预期含 39,054 条候选禁用记录、118 条参考、42 条诊断，6 条隔离动作已包含在候选禁用记录内。三批重放和容器清理的本机实测见[§142](#142-真实包全量-mysql-暂存验收通过)。[操作与验收字段](../../../backend/host/tools/bootstrap-staging.md)

### 142. 真实包全量 MySQL 暂存验收通过

操作者在 Mac 的独立工作树使用服务提交 `5cca34b6e401c172dfbdfda877e3e374448d61af` 和数据包提交 `dda42d6040839970fbf46a1a463bdfd2db36857d`，在本机 `Sirius-Podman-Machine` 运行 `bootstrap-rehearse.py --engine podman --podman-machine Sirius-Podman-Machine --authorized-local-use "$ZIP" --all-sources`。输入为 `PINNED_PRIVATE_ZIP`，ZIP SHA-256 核对为 `9765bdca057a2b681df6045e3aa52c9ee7439891ef1b20df3051e371cfbdac9a`。MySQL 版本为 8.4.13，退出码为 0，标准错误为空。[服务提交](https://github.com/ripotala2024/wcp-service/commit/5cca34b6e401c172dfbdfda877e3e374448d61af) · [数据包提交](https://github.com/ripotala2024/wcp-docs/commit/dda42d6040839970fbf46a1a463bdfd2db36857d)

预检回执为 `PREFLIGHT_PASS_WITH_QUARANTINE`，最终回执为 `ALL_SOURCES_STAGED_DISABLED`。全部 38 个文件的 152,825 条记录均已写入一次性 MySQL，`stagedRecords` 与 `packageRecords` 相等。

| 暂存批次 | 来源文件 | 实际写入 | 本机核对 |
| --- | ---: | ---: | --- |
| 基础目录 | 7 | 97,866 | 抽查各表首末共 14 条，顶层重放一致。 |
| 第 25 组 | 12 | 15,745 | `GROUP25_STAGED_DISABLED`，重放一致。 |
| 其余来源 | 19 | 39,214 | `REMAINING_STAGED_DISABLED`，重放一致。候选禁用 39,054 条、仅供参考 118 条、仅供诊断 42 条。 |

三层的 `candidateId` 均为 `"1"`，`manifestSha256` 均为 `cd085813744755050106162ba7381d59737e0af2d5eff2c8aa116acd49e65ec5`。第 30 组 6 条跨库动作保留隔离标记，依赖分段为 0。三层的 `adoptionAllowed`、`calculationAllowed` 均为 false。工程采用、行业计价及 AC-14 的 G-05 真实工程独立对账仍依各自条件验收。

回执含 `disposableContainerRemoved=true`。操作者确认本次临时容器和两个临时工作树均已清理，原有 17 个容器及原工作区保留，真实 ZIP 与业务明细仅留在本机。

### 143. 暂存后的沿海参考映射与 G-05 工程筛选

沿海参考入口将定额 10248 的五份来源和取费的十一份来源交给已有的定额映射、取费结构检查及费率映射程序。在包含固定发布目录的 wcp-docs 独立工作树上运行以下命令。`WCP_DOCS_TREE` 指向数据包提交 `dda42d6040839970fbf46a1a463bdfd2db36857d` 的工作树。

```sh
node backend/host/tools/pinned-reference-summary.mjs --authorized-local-use "$WCP_DOCS_TREE/发布数据/标准规则-v0"
```

这 16 个文件的 blob 与 §142 固定包中对应成员相同。只读回执汇总目标子目、普通资源、排除的基价伪行，以及沿海费用项、费率项目、条件、类别和费率单元的数量。此步骤验证参考映射。实际宿主参考运行还需要对应的授权场景和数据库，工程金标另需独立期望及正式报表。

G-05 针对固定文档提交中四份不同的非空旧工程快照提供本机只读筛选。它按同一子目统计资源、唯一费用明细、地区距离和费率文件全部命中的数量。无法判定的副本单列，避免把缺列或读取错误计成零。命中仅确定下一步应查看哪份旧工程。§142 演练本身未执行上述两项检查。[旧工程筛选命令与独立验收条件](g05-intake.md)
