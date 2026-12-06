# G-05 沿海预算真实样本采集候选协议

状态：开发准备；不改变 D-041、AD-002、OQ-02/03/04/16/17/19 或 AC-14。依据固定 wcp-docs@d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc《19-计算验收样例与黄金数据目录》§4–7、9–11。现有源说明 G-05 尚未建立，不能用内河估算、合成或仅标准基价参考代替。

## 1. 先找实际工程

在已有授权的本地隔离环境，对已完全关闭旧软件并独立冻结的 SQLite 副本运行：

```sh
python3 backend/host/tools/g05-intake.py inventory /authorized/frozen/project.db
````

输出仅文件哈希、阶段/专业匹配数、相关表缺失数、保存子目及关联资源/费用/上下文的结构计数。禁止在正在写入或带 WAL/journal 的原件上使用；结果仅用于找候选，既不检查所有费率命中，也不判定行业正确。没有候选时，客户授权编制人员应在旧软件建立一条真实沿海预算普通子目，并保存明确的所在地/施工距离、适用类别、市场价、费率、舍入及报表结果；不能在新系统倒推生成独立期望。

### 1.1 固定文档仓库的四份旧工程副本

对于已经授权在本机读取的旧工程，可在服务工作树执行下列命令。`WCP_DOCS` 指向本机 wcp-docs 仓库，Git 对象库须具备提交 `dda42d6040839970fbf46a1a463bdfd2db36857d` 及其对应对象。命令直接读取固定提交中的工程目录，工作区可以位于其他分支。它按 Git blob 和字节数核对四个不同的非空 SQLite 快照，忽略空占位文件，每次只在私有临时目录还原一份，读取后删除。

```sh
python3 backend/host/tools/g05-intake.py inventory-repository --authorized-local-use "$WCP_DOCS"
```

筛选条件取自工程字段关系和程序枚举。计价类型 1 为预算，专业模块 2 为沿海，`IsTwoAndThree=0` 并使用沿海计价依据。单库和批量回执的 `rowsMeetingAllInventoryChecks` 只计同一工程的同一条已保存子目同时具备非空子目标识、关联资源、唯一沿海费用明细、价格文件标识、地区、距离及匹配的费率文件。该计数用于挑选后续人工复核对象。[工程字段关系](https://github.com/ripotala2024/wcp-docs/blob/dda42d6040839970fbf46a1a463bdfd2db36857d/业务与表关系梳理/04-工程实例概念框架.md) · [修正后的计价阶段枚举说明](https://github.com/ripotala2024/wcp-docs/blob/dda42d6040839970fbf46a1a463bdfd2db36857d/水运工程造价-冬月/outputs/开发数据-P0修正版/README.md)

全部快照可判定时，退出码为 0，顶层为 `PROJECT_INVENTORY_COMPLETE`。即使全部计数为零，结果仍然有用，表示这四份固定副本未找到符合上述结构条件的子目。若个别快照缺表或读取失败，程序继续检查其他快照，返回退出码 1 和 `PROJECT_INVENTORY_INCOMPLETE`。已读卷的合计仅覆盖可判定的子目，无法判定的卷记入 `unassessableSnapshots`。回执只输出摘要、计数和错误码，`g05Status` 保持 `BLOCKED`。如有命中，仍需按下节独立冻结输入、旧软件结果、报表和审阅依据。

## 2. 冻结授权证据包（存仓库之外）

本协议只覆盖首条普通子目：无已采用调整、费率系数1、非零专项/设备费用不适用；具体适用性须专家核定。目录下 manifest.json 与其引用的七种证据文件必须为普通文件，使用不同安全英文文件名（不含路径）。真实文件不提交服务仓库、不放普通CI、不公开日志。由获授权操作者保管原件与 SHA256，独立期望由旧软件重新运行或规范/专家独立核定取得，留实际批准与权限证据，而不是写一个标签。

| 角色 | 内容 |
|---|---|
| project_snapshot | 冻结原项目/工程原件 |
| standard_source_manifest | 实际标准、价格、费率、规则、舍入和报告版本及原文件指纹 |
| independent_expectation_evidence | 独立旧程序运行或规范核定的实际逐项来源 |
| approval_record | 客户权限、专家裁决及样本范围的实际证据 |
| input_snapshot | 结构化明确输入 JSON |
| expected_metrics | 独立期望逐项 JSON |
| legacy_report | 对应明确范围的实际旧报表 |

manifest 顶层 schemaVersion=WCP-G05-INTAKE-1、sampleId=G-05-开头稳定身份、sampleKind=e2e_golden、scope、versions、source、files。scope 精确包括 professional=COASTAL、stage=BUDGET、priceRule=CN.19Water.Coastal.JJB、sectionId、itemId、quotaId、feeType、regionCondition、distanceCondition、reportTemplateId。versions 精确包括 sourceRevision（上述固定源）、quotaVersion、priceVersion、rateVersion、ruleBundleVersion、roundingPolicyVersion、referenceEngineVersion、reportTemplateVersion。source 含 authorizationRef、approvalRef、independentExpectationRef、capturedAt（带时区ISO）、referenceKind（LEGACY_RERUN 或 INDEPENDENT_NORMATIVE_REVIEW）。files 按表中角色各含 name、sha256。不得以空字符串、占位符充作实际授权或审批。

input_snapshot 顶层 scope、versions、quantity、unit、basis、resources、excludedRows、rates、amountScale、rateCoefficient、otherRegulatoryAmount、specialTaxAmount、equipmentAmount、adjustmentSelections。所有业务数值用非负十进制字符串；位数为整数。resources 每行 id/sourceRef/role(LABOR/MATERIAL/MACHINE)/consumption/basePrice/marketPrice；excludedRows id/sourceRef/reason=BASE_PRICE_PSEUDO_ROW（明确不参加算术）；rates 按11项 feeCode，state=APPLIED 或 NOT_COUNTED，percentage（后者必须null）、sourceRef、conditionEvidenceRef。须实际核对区域项 Dyjye 和距离项 Qygl/Sgjtc 的条件与费率。所有字段均从实际独立来源采集，不自动补0。更宽业务需独立扩充协议。

expected_metrics 顶层 scope、versions、inputSha256、metrics。每项 kind/objectId/field/value/unit/comparison/precision/rounding/sourceLocation。精确指标必需：每普通资源 amountQuantity/baseAmount/marketAmount；每11个费率项 basis，计取项 percentage；每11个费率项及 Qtzj/Qtgf/Gf/SqJaf 的 amount；子目 effectiveBase/effectiveMarket/otherDirect/management/profit/regulatory/preTax/vat/specialTax/equipment/buildFee/unitPrice；指定 reportTemplateId 的 buildFee。kind 分别为 resource/fee/total/report，objectId 使用对应稳定身份。非报表的必需指标必须 EXACT_DECIMAL；报表可 DISPLAY_TEXT（精确小数位及文本）。允许其他已核定期望字段，候选须完整对账。逐项来源位置不可缺失。

```sh
python3 backend/host/tools/g05-intake.py check /authorized/g05-bundle
````

## 3. 未来真实执行后逐项比较

独立于期望值，真实执行器/报表回读采集 observed JSON：scope、versions、inputSha256、candidateSha、runId、reopenedRunId、reportSha256、reopenedSha256、metrics（同上但无 sourceLocation）。observed 必须来自确实运行的候选及重开、报表验证，不能手工复制期望假装执行；当前还没有已批准真实沿海预算执行器，本步骤尚未执行。观察记录的版本、报告指纹及运行ID还必须由独立审查核实。调用：

```sh
python3 backend/host/tools/g05-intake.py compare /authorized/g05-bundle /authorized/observed.json --candidate <40位实际代码SHA> --report /authorized/generated.xlsx --reopened /authorized/reopened.json
````

重开 JSON 由独立授权读取获得，字段严格为 scope、versions、inputSha256、candidateSha、runId、metrics（全部非 report 指标）。机械检查实际生成报表文件和实际重开 JSON 的 SHA256，分别核对候选、输入、运行身份及所有非报表指标；不从声明的编号推定重开成功。实际报表字段提取仍须独立验证，不能仅凭哈希证明其内容正确。比较机械验证绑定、指标完整、单位/精度/舍入元数据及精确十进制或显示文本，不使用浮点容差。默认仅输出计数，不打印工程身份、费率、金额、原文件路径。MECHANICALLY_COMPLETE_ONLY 或 MECHANICAL_MATCH_ONLY 都不代表旧软件正确、授权真实、完整运行或 AC-14通过。差异必须保留独立期望并依据专家裁决解释；不修改期望凑通过。原生源回读仍按现有 WCP_VERIFY_PINNED_REFERENCE=1 与授权目录命令执行。普通CI仅作者构造机制反例。

证据物理隔离：源包 manifest 与七类源文件必须为不同实际文件（拒绝同一 inode 的硬链接）；observed、generated report、reopened 三者也须不同且不得复用任一源文件。独立复制后内容相同并不自动拒绝，因为真实输出可能相同，但仍须独立实际运行证据。输入、期望及重开 JSON 以本次解析的同一字节校验已声明 SHA256；所有哈希读取核查有界普通文件身份、长度和读前后元数据。仍要求操作者提供冻结、受授权的本地目录；此不是恶意并发篡改/硬件取证防护或独立来源真实性证明。

## 4. 已实现参考路径的非验收诊断

V013 已支持固定普通定额 10248 的参考来源选择与双内核执行，但不具备独立专业金标、行业单价/报表输出等全部G05契约。明确分开诊断和验收：`g05-reference-diagnostics.py` 不产生 G05 observed.json，不调用正式 compare，不推导缺少的 unitPrice、专项/设备费输出或旧报表内容，不以参考引擎输出替代独立期望。

先按候选宿主 README 的授权来源场景与私有证据留存流程获得真实 `WCP-SOURCE-REFERENCE-EVIDENCE-1`。必须独立取得完整本协议源包（包括旧报表、独立期望、授权/审批）。授权操作者另在仓库外创建映射 `WCP-G05-REFERENCE-CROSSWALK-1`，用独立核对的原始身份绑定旧工程和固定参考运行。顶层严格字段：

- schemaVersion、inputSha256（实际G05输入文件）、evidenceSha256（实际来源参考证据文件）、candidateSha（实际构建提交）、scopeReviewRef（与原授权来源场景一致）、mappingReviewRef（实际逐项映射审阅证据）、moneyUnit（本窄范围只支持元）。
- resources、excludedRows：覆盖 G05 对应全部行，每行 id、sourceRef（保留G05原值）、hostSourceId（实际 consumptionSource.sourceId）、hostConsumptionSource、hostResourceSource（实际对象含 file/sourceId）。不得按行号/名称猜测；明确资源与伪行分别对应。
- rates：覆盖全部11费项，每行 feeCode、sourceRef、conditionEvidenceRef（原G05输入）、hostSourceId（实际APPLIED选中V011原行ID；NOT_COUNTED为null）、reviewRef（与原授权场景对应行一致）。实际适用范围、精度、版本及对应关系由独立授权者核定；映射工具不声称核实审批真实性。

```sh
python3 backend/host/tools/g05-reference-diagnostics.py /authorized/g05-bundle \
  /authorized/evidence/<sha256>.json /authorized/crosswalk.json \
  --candidate <实际构建提交SHA> --evidence-sha256 <证据摘要> \
  --crosswalk-sha256 <映射文件独立摘要> --detail-dir /authorized/private-diagnostics
```

校验原G05包完整性、所有文件不同inode、实际Node证据验证器及同摘要字节、身份交叉映射、相同数量/基数/耗量/基价/市场价/明确费态和源百分数，后从实际创建响应及独立重开响应分别提取资源数量/金额、11费项基数/计取百分数、15费项金额和9项已返回总计。只比较相同单位（资源量用原资源单位、金额元、百分数%）与 EXACT_DECIMAL 的原值，单位/模式不一致单独报告；未返回指标及所有报表项保持 UNSUPPORTED，不抄期望、无浮点容差。不验证行业舍入/精度元数据或版本适用性，所有结果标为 REFERENCE_PARTIAL_DIAGNOSTIC_ONLY / G05 BLOCKED。默认只输出聚合；可选仓库外本人0700私有目录，按摘要不覆盖发布0400明细，含双方原值和实际元数据；禁止将真实细节上传普通CI或仓库。数值/单位差异返回非零，支持项无差异也绝非验收。普通CI仅作者机制反例。

## 5. 参考明细工作簿证据（非正式报表）

V013 已冻结参考运行可导出 WCP-ORDINARY-REFERENCE-XLSX-1，七表包含实际冻结值及逐项来源。真实授权运行脚本下载实际文件并独立解析其OOXML与历史响应逐行比较；私有证据升级为 WCP-SOURCE-REFERENCE-EVIDENCE-2，新增 referenceReport（格式、运行、回执绑定及实际字节/摘要），旧版1仍可校验且明确无工作簿。离线验证再次读取报表全行，不仅校验文件哈希。该参考工作簿不是批准的 G05 行业模板、没有正式单价/行业输出，不能将其中参考合计复制为 G05 正式报表观察；现有 G05 部分诊断继续将所有正式报表指标标为 UNSUPPORTED。原独立 G05 compare 契约不变。

## 6. 独立正式报表单元格回读门禁（待真实报表）

固定 wcp-docs《报表取数映射说明-施工取费明细表》与《报表与验收闭环规则》要求同结果版本逐项取数而非在导出端重算；已有角色141/yhA54的真实映射基准是内河估算，不得直接视为沿海预算已核定。正式沿海G05仍需真实核定的模板、范围、取数及舍入。

原 compare 仅核对实际报告文件SHA与声明指标，新增 `g05-report-readback.py` 独立读取获授权实际生成的 XLSX 原字节及明确审阅的单元格映射。严格 WCP-G05-XLSX-READBACK-MAP-1 顶层：schemaVersion、scope、versions、inputSha256、candidateSha、runId、reportSha256、mappingReviewRef、metrics。每个 metrics 行覆盖实际 observed 全部 report 指标：objectId、field、sheet、cell（A1）、cellType（TEXT/NUMERIC）、unit、comparison、precision、rounding、anchors（同页至少一个独立已核对的文字锚点 cell/text，不使用目标数值自身作为锚）。不同指标不得复用同一个格；单位/比较/精度/舍入声明须与 observation 一致，映射及批准仍由独立操作者提供。

```sh
python3 backend/host/tools/g05-report-readback.py /authorized/g05-bundle \
  /authorized/observed.json /authorized/generated.xlsx /authorized/reopened.json /authorized/report-map.json \
  --candidate <实际构建SHA> --mapping-sha256 <独立映射摘要> \
  --observed-sha256 <独立观察摘要> --report-sha256 <实际报告摘要>
```

有界ZIP/XML、实际工作簿关系与sheet、精确A1、literal inline/shared text 或无公式的十进制数值；DISPLAY_TEXT 必须已渲染的实际文字，不猜Excel数值样式、公式缓存或科学计数、不重算；宏/外链/引用参考工作簿标记、缺格/歧义/锚点不匹配均拒绝。再调用原完整G05 compare，对实际文件及观察前后摘要核对。即使全部机械匹配也仅 MECHANICAL_MATCH_WITH_XLSX_READBACK_ONLY，G05 BLOCKED，不能证明审批、专业模板映射、Office显示、真实运行来源真实性。普通CI只作者文件机制测试；正式报表生成、真实映射与真实独立期望仍NOT_RUN。

### 6.1. XML 歧义防错边界

只支持 UTF-8 XML（可含 UTF-8 BOM），拒绝其他编码、DTD/ENTITY、重复关系 ID、重复或大小写冲突的工作表名/ID、重复 sheets/sheetData、未明确或重复的行号、单元格 A1 与所在行不一致、重复/混合/嵌套单元格载荷。各报表目标格不允许互为独立文字锚。其他合法但超出窄支持范围的 OOXML（例如省略行号或非 UTF-8 编码）需先提供已授权实际模板并扩展测试；拒绝不代表原模板业务错误。此处不验证 Office 渲染、行列可见性、模板审批或来源真实性。完整外层 readback+compare 的作者夹具须验证观察/期望机械匹配但实际报告值不同返回 DIFFERENCE。真实正式 G05 仍未执行。
