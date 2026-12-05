# G-05 沿海预算真实样本采集候选协议

状态：开发准备；不改变 D-041、AD-002、OQ-02/03/04/16/17/19 或 AC-14。依据固定 wcp-docs@d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc《19-计算验收样例与黄金数据目录》§4–7、9–11。现有源说明 G-05 尚未建立，不能用内河估算、合成或仅标准基价参考代替。

## 1. 先找实际工程

在已有授权的本地隔离环境，对已完全关闭旧软件并独立冻结的 SQLite 副本运行：

```sh
python3 backend/host/tools/g05-intake.py inventory /authorized/frozen/project.db
````

输出仅文件哈希、阶段/专业匹配数、相关表缺失数、保存子目及关联资源/费用/上下文的结构计数。禁止在正在写入或带 WAL/journal 的原件上使用；结果仅用于找候选，既不检查所有费率命中，也不判定行业正确。没有候选时，客户授权编制人员应在旧软件建立一条真实沿海预算普通子目，并保存明确的所在地/施工距离、适用类别、市场价、费率、舍入及报表结果；不能在新系统倒推生成独立期望。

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
