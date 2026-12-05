# WCP 蓝图原生校验与兼容性诊断 · 2026-12-05

## 1. 证据范围

- 原始 WCP 主分支：`cd102496dbba19fd5d92542251e2f3914d3d91bc`，包含已提交的 2026-12-04 收尾产物。旧收尾记录中“本轮未提交”描述的是当时生成阶段，后来提交已发生，不重写历史证据。
- 方法：`lingmiao-marketplace@bd00c65fb1502378430804a895d3fe15a4a74034`。五个原生脚本/依赖文件均经 CI 的 git hash-object 校验匹配固定源 blob。
- 审计分支：`audit/wcp-blueprint-20261205`；临时脚本与 CI 不应进入业务主分支。以下结果为实际 GitHub Actions 日志，不是独立语义评审或产品运行证据。
- 运行环境：GitHub Actions Ubuntu 24.04；首次原生日志记录 Node v22.23.5。

## 2. 实际执行及缺陷

| CI / 输入提交 | 原生观察 |
| --- | --- |
| [47464245556](https://github.com/ripotala2024/wcp-service/actions/runs/47464245556) · be2355da | manifest PASS；set 非零退出，原 shell errexit 提前终止，后续 NOT_RUN |
| [47464512807](https://github.com/ripotala2024/wcp-service/actions/runs/47464512807) · bb22cd48 | 修复诊断捕获，manifest PASS / set FAIL / architecture FAIL / mvp PASS |
| [47464669244](https://github.com/ripotala2024/wcp-service/actions/runs/47464669244) · 856ce81e | 结构修订后 manifest PASS / set PASS / architecture FAIL / mvp PASS |
| [47464773642](https://github.com/ripotala2024/wcp-service/actions/runs/47464773642) · 40a24596 | 上述原生结果不变；实际历史四文档稳定 ID 校验 PASS；独立兼容性候选回归 9/9 PASS，候选架构 13 项 PASS；CI 总体 FAIL（保留原生架构失败） |

原生 `blueprint-set-mechanics` 最终报告：UJ 9、FR 27、RULE 11、SM 8、OQ 19、FEAT 17、AD 13，issues 为空。稳定 ID 检查传入由原始提交 cd102496 检出的四个历史文档，并非以 create 冒充 update。

旧固定版本原生架构门禁报告（历史）：13 个 INVALID_DECISION_ID（补零 ID）和 NO_ARCHITECTURE_DECISIONS，decisionCount 为 0。原生 MVP 门禁附实际 architecture.md 与 prototype-baseline.json，issues 为空、hostVerification NOT_RUN。

## 3. 文档修订与兼容修复

- 功能地图：17 个 FEAT 仅在能力目录声明；其他三张表明确为关联视图。主目录的既有交付状态显式标注并链接验收证据；未新增功能或验收通过状态。
- PRD：补 19 个 OQ 主题索引；open-questions.md 仍为唯一问题责任、状态、证据及阻塞范围台账。已批准产品需求不变。
- 总体架构：按原 ID 顺序组织条目，AD-005 诊断配套标题改为引用；标准化 AD-002 Rule 字段形式，候选含义、审批、证据、AD-001 至 AD-013 均保留。
- 清单：正式目标改为 dev-mvp，保持 DRAFT；本次未采纳新技术路线。
- 兼容性：原生正则拒绝前导零，候选只允许正整数的前导零，保留原数字安全/唯一/升序等全部校验；不把 AD-001 改名为 AD-1，不替换固定校验器。候选脚本与回归测试保存在独立审计提交 40a24596。当时的上游修复提案 [lingmiao-marketplace PR #86](https://github.com/ripotala2024/lingmiao-marketplace/pull/86)，提交 0704eb1a；该阶段为草稿，后续正式合并和采用结果见 §5。

## 4. 安全交接与剩余阻塞

现有产品级批准与 D-040 有效，尚缺独立语义评审与整套蓝图批准。本轮仅作者自查，不声称独立评审、完整 dev-debug/v2 回执、生产安全或宿主验收通过。真实沿海预算黄金数据、实际构建版本、迁移、页面、计算、持久化、试用等仍按既有实施契约和唯一 OQ 台账处理。不能因机制联通而放行未经核定真实业务结果。

该阶段的接续计划：评审并采用上游兼容修复，固定准确版本并对合并后实际文档运行原生全套校验（含原型、历史基线及 MVP）；实际复验见 §5。仍需必要独立评审并由决策者批准后更新 manifest 状态。期间可继续首链数据来源/映射与独立期望准备，既有功能优先顺序不变，不重开复杂权限专项。不在本记录创建另一套任务或 OQ 台账。

## 5. 主干修复后原生复验（2026-12-05）

[Harness PR #86](https://github.com/ripotala2024/lingmiao-marketplace/pull/86) 已合并到主干 `b7b1f6fb743d6cfbe3339b5046d402001e2c9663`。与此前主干相比仅改动架构校验器、架构测试及验证命令说明；本次采用该精确提交作为 WCP 蓝图及 MVP 机械校验版本，历史生成与实验来源保持不变。

- 原生架构脚本 Git blob：`c5e5bc385031bc6cb334a4b5e02e2f95e36bd84c`；上游原生架构测试 blob：`534ab198e54fc5b0635eb2ba6953762ca46c0c32`。其余四个脚本/依赖与此前固定版本一致；CI 核对全部字节，未使用候选兼容脚本。
- [WCP CI 47465592934](https://github.com/ripotala2024/wcp-service/actions/runs/47465592934)，审计提交 `3cebfc9172b60b23c4ffaf6931f987ec135592cf`，completed/success。manifest、set（含固定原型）、architecture（decisionCount 13，issues 空）、mvp、stable_ids（实际历史四文档）均 PASS / exit 0；原生架构测试 4/4 PASS / exit 0。WCP 原生机械门禁已闭合。
- Harness 主干全量 [CI 47465443961](https://github.com/ripotala2024/lingmiao-marketplace/actions/runs/47465443961) 仍为 failure：Node 20/22 在项目运行规则阶段报告 Unsupported schema keyword: uniqueItems，两个 Context Mode 作业成功。该问题在旧主干 CI 已存在。此次仅接受已合入且在 WCP 实际复验成功的蓝图校验修复，不声称完整工具链通过，不扩大修复范围。
- WCP 仍为 DRAFT：必要独立语义评审及整套蓝图批准未完成，所有 hostVerification 仍 NOT_RUN，不改变 AD-002 等候选/已确认状态，也不把合成 PoC 当真实沿海业务验收。下一正式目标 dev-mvp；此前可进行不改变批准范围的首链实施准备。

## 6. 语义自查与首链实施准备（2026-12-05）

自查输入固定为 WCP PR #1 提交 `21f929d076263030982ae67c8c19914ae887f662`，领域来源仍为 wcp-docs@d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc，方法固定 b7b1f6fb。交叉读取产品简报、PRD（UJ/FR/RULE/SM）、功能地图、总体架构、原型基线（9 PAGE/17 STATE/10 EVENT）、MVP 契约、逻辑模型以及领域来源 18/19 号文档、专业适用矩阵和标准规则 v0 的小范围数据。原型只是静态检查，未运行浏览器。本次为同一作者/上下文的语义自查，非独立冷评审；当前执行渠道无独立评审代理，保留该门禁 NOT_RUN，不伪造评审人、批准或第二套问题台账。

| 发现及出处 | 处置（既有决策不变） | 影响范围 |
| --- | --- | --- |
| 首链范围原遗漏登录归属、项目创建、配置条件、固定标准及占用相关 FR（实施契约 §1；PRD FR-01/03/05/20/26，FEAT-01 等） | V0.2 补精确映射及首链子集/后置范围；保留基本隔离与多人试用前占用门禁 | 首链定义、真实多人试用；不复开完整权限专项 |
| 首链接口缺项目列表、配置查询、定额详情；重开响应未明示采用价格/费率与结果入口（PRD FR-02/05/06/17/22，原型 projects/book/glj/fee） | 在唯一 MVP 契约 §6 补候选读取接口与响应边界 | 首链前后端联通；尚未实现 |
| 套额/核价及创建操作的重试键与修订未明确；旧失败可能错误影响新运行状态（RULE-08/10、AD-010/011） | 补作用域幂等、撤权重放拒绝、旧成功/失败晚到达反例；保留同快照并发实现细节待核 | 保存重试、结果发布、权限负例 |
| 沿海标准规则包 v0 明确未可出具；普通资源中存在基价伪行；Lr/Sj 等表达式仅给基数且存在费用/费率同名（费用项.csv 来源 7377/7382，领域 18 号 §4.4–4.5） | MVP §4.1 选定标准数据候选 10248，以源键及定额/资源基价独立算术核对；§4.2 明确类型、费率命名空间、BaseNumType、舍入及未核定阻断 | OQ-02/03/04/16/17/19；真实费用放行待核，机制开发可独立推进 |
| 产品简报历史尾句仍称未执行正式校验 | 补当前审计入口，保留原始文档来源及产品批准 | 防接手误判；无需求变化 |

自查结论：既有模块化单体、自主领域模型、集团专属部署、独立计算内核、标准组件版本、输入与结果分离、功能优先和三阶段范围相互支持，未发现需推翻已采纳总体方向的证据。AD-002 仍 PROPOSED；PC 优先仅首链实施建议，实际终端范围按 OQ-12；不能把文档自查、受控算术或数据包外键通过当业务运行证据。正式语义评审及整套蓝图批准仍待完成；后续按既有 OQ 管理，不追加宽泛的设计工作。V0.2 候选接口、状态和验收需实施前审查，不自动视为已批准的新产品决策。

## 7. 开发基线批准与 dev-mvp 交接（2026-12-05）

- 决策权威：[discovery-record.md](../../product/wcp/discovery-record.md) D-041。用户在明确询问是否批准现有蓝图作为 WCP 开发基线后，明确回复「批准」。批准对象：PR #1 提交 `6cc98f61878edd36e04a6ce1b74483935273616f`，包含 MVP V0.2；[CI 47466521122](https://github.com/ripotala2024/wcp-service/actions/runs/47466521122) 对应审计提交 e2fbd9a8，原生清单、整套、架构、历史 ID、MVP 契约全部 PASS，架构测试 4/4 PASS；21 份 docs/README blob 与批准对象一致。
- 允许候选 JEECG 开发底座验证，AD-002 保持 PROPOSED；D-040 功能优先，沿海预算先行，三阶段目标不缩减；基本企业、项目隔离保留，复杂权限专项后置；真实造价正确性经专业规则核定及独立期望验证方可放行。
- 语义自查结果见 §6。独立冷评审渠道不支持，NOT_RUN；用户在知悉此限制后批准开发基线。按固定 Harness dev-blueprint 的条件性独立评审规则记录限制和决策者批准，不伪造独立通过。历史各阶段 DRAFT/未批准记录保留，此节为最新交接权威。全量 Harness CI 的既有 uniqueItems 缺陷仍保留，实际 hostVerification、真实数据及产品验收未执行。
- [blueprint-set.json](../../product/wcp/blueprint-set.json) READY，sourceCommit 指向获批内容，下一阶段 dev-mvp；该状态仅开发准入。依据 [mvp-base.md](../mvp-base.md) V0.2 收敛实际可重复构建依赖、最小可运行宿主、真实 MySQL 迁移及身份/租户写读，再接通首个沿海预算业务闭环。具体实现与运行检查继续按 Harness dev-mvp，保留已有 OQ、验收及生产放行边界。
