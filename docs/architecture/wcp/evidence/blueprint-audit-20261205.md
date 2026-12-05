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

原生架构门禁报告：13 个 INVALID_DECISION_ID（补零 ID）和 NO_ARCHITECTURE_DECISIONS，decisionCount 为 0。原生 MVP 门禁附实际 architecture.md 与 prototype-baseline.json，issues 为空、hostVerification NOT_RUN。

## 3. 文档修订与兼容修复

- 功能地图：17 个 FEAT 仅在能力目录声明；其他三张表明确为关联视图。主目录的既有交付状态显式标注并链接验收证据；未新增功能或验收通过状态。
- PRD：补 19 个 OQ 主题索引；open-questions.md 仍为唯一问题责任、状态、证据及阻塞范围台账。已批准产品需求不变。
- 总体架构：按原 ID 顺序组织条目，AD-005 诊断配套标题改为引用；标准化 AD-002 Rule 字段形式，候选含义、审批、证据、AD-001 至 AD-013 均保留。
- 清单：正式目标改为 dev-mvp，保持 DRAFT；本次未采纳新技术路线。
- 兼容性：原生正则拒绝前导零，候选只允许正整数的前导零，保留原数字安全/唯一/升序等全部校验；不把 AD-001 改名为 AD-1，不替换固定校验器。候选脚本与回归测试保存在独立审计提交 40a24596。上游修复提案 [lingmiao-marketplace PR #86](https://github.com/ripotala2024/lingmiao-marketplace/pull/86)，提交 0704eb1a，草稿，尚未采用或升级方法版本。

## 4. 安全交接与剩余阻塞

现有产品级批准与 D-040 有效，尚缺独立语义评审与整套蓝图批准。本轮仅作者自查，不声称独立评审、完整 dev-debug/v2 回执、生产安全或宿主验收通过。真实沿海预算黄金数据、实际构建版本、迁移、页面、计算、持久化、试用等仍按既有实施契约和唯一 OQ 台账处理。不能因机制联通而放行未经核定真实业务结果。

接续：评审并采用上游兼容修复，固定准确版本并对合并后实际文档运行原生全套校验（含原型、历史基线及 MVP），必要独立评审并由决策者批准后更新 manifest 状态。期间可继续首链数据来源/映射与独立期望准备，既有功能优先顺序不变，不重开复杂权限专项。不在本记录创建另一套任务或 OQ 台账。
