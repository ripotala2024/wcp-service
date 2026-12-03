# WCP 原型复核与视觉交互契约（设计基线已批准）

> 2026-12-03 · APPROVED（设计承接）· 用户明确批准沿用现有原型；浏览器与状态验收仍 NOT_RUN。
> 机器可读基线：[prototype-baseline.json](prototype-baseline.json)。产品战略见[产品简报](../../product/wcp/product-brief.md)；范围与问题见[未决事项](../../product/wcp/open-questions.md)。

## 1. 原型采用决策

问题：是否沿用现有三入口、高密度计价工作台和项目/单位工程双作用域组织？采用已有原型即可评审此问题，无需新造竞争性版本。已确认保留根目录版，按沿海三阶段 MVP 边界约束实现。用户明确表示认可，并强调原型已长期打磨、希望以它为准。

批准采用的来源：[index.html](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/index.html)，blob 53a8ec81f9bb991b05afc16e5863c369a494d6df，9,932 行；固定 source commit d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc。历史冻结版[水运造价原型(3).html](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/水运工程造价-冬月/水运造价原型%283%29.html)，blob 4f9f057ff362a2ca38ddf108ffb14e90ef9e7b64，8,871 行。两者非同一字节版本；根目录[CHANGELOG](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/CHANGELOG.md) 记录施工取费乘系数更新。本固定版本已经用户明确批准为产品设计基线；历史冻结版本仅追溯。

## 2. 页面与导航

全部由单文件内 S.view / S.secTab / S.projTab 切换，不是独立 URL；实际使用者以造价编制人员为主。页面 ID 在后续原型修订中保持稳定。

| 页面 ID | 名称 | 候选作用域 | 关键行为 | 源码 |
| --- | --- | --- | --- | --- |
| PAGE-projects | 项目管理 | S.view=projects | 项目与单位工程同树；新建、筛选、归档/恢复、右侧属性；新建项目或单位工程 | [L4185–4247](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/index.html#L4185-L4247) |
| PAGE-book | 造价书 | S.view=section; S.secTab=book | 单位工程高密度造价书、右侧库、底部工料机/换算/调整列表；套额、工程量、子目调整 | [L5486–5559](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/index.html#L5486-L5559) |
| PAGE-glj | 工料机单价 | S.view=section; S.secTab=glj | 本单位工程资源价格汇总与批量刷价；调整价格 | [L5731–5865](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/index.html#L5731-L5865) |
| PAGE-fee | 施工取费 | S.view=section; S.secTab=fee | 单位工程施工取费与费率设置；逐项或批量调整费率 | [L6111–6401](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/index.html#L6111-L6401) |
| PAGE-section-report | 单位工程报表 | S.view=section; S.secTab=report | 单位工程报表树、预览与输出入口；选择并预览报表 | [L6672–6787](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/index.html#L6672-L6787) |
| PAGE-part23 | 二三部分费用 | S.view=project; S.projTab=part23 | 项目级其他费用及预留费用；录入项目级费用 | [L5158–5212](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/index.html#L5158-L5212) |
| PAGE-project-report | 项目报表 | S.view=project; S.projTab=report | 独立项目级报表树与汇总输出；选取并预览项目报表 | [L6672–6787](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/index.html#L6672-L6787) |
| PAGE-files | 关联文件 | S.view=project; S.projTab=files | 价格/费率等关联文件视图；查看与选择关联文件 | [L5340–5364](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/index.html#L5340-L5364) |
| PAGE-basedata | 基础数据中心 | S.view=basedata | 计价依据、调整类型、精度配置、取费工程类型；查看依据和规则 | [L4635–4712](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/index.html#L4635-L4712) |

主导航三入口，计价工作台内单位工程层（造价书、工料机单价、施工取费、报表）与项目层（二三部分费用、项目报表、关联文件）分组。项目管理同一棵树展示项目/工程；双击进入造价书，选中行切右侧抽屉。造价书使用右侧定额/工料机库和底部工料机或工作内容、换算、调整记录三栏联动。具体见 [导航](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/index.html#L3890-L3985)、[底部详情](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/index.html#L7383-L7441)。

隐藏的单位工程列表、项目汇总、三级签署、独立船机台班、清单、审核对比等不因代码存在自动纳入 MVP；项目汇总业务仍须在相应页面完成。

## 3. 源码所见与待验证

| 事项 | 静态证据及风险 | 后续处理 |
| --- | --- | --- |
| 沿海三阶段 | [阶段、模块字典](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/index.html#L3019-L3034) 包含三阶段、三专业；原型项目阶段选择按下属工程依据交集（[L4734–4755](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/index.html#L4734-L4755)）。界面支持不等于三个阶段计算验收 | 保留已确认沿海三阶段目标，分别建立验证矩阵 |
| 混合项目 | 已有项目/工程双层；工程依据独立，[L4051–4054](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/index.html#L4051-L4054)。newSection 有未知规则回退内河路径 [L3172–3189](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/index.html#L3172-L3189) | 不支持专业或依据应明确不可计价，不允许静默回退；局部汇总明确范围；PRD 核定 |
| 首次进入 | [boot](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/index.html#L9890-L9927) 载入 seed、默认造价书，非用户实际首次登录 | 真实用户应有登录、空项目和新建/恢复入口；流程待确认 |
| 造价书 | 右侧库、底部工料机/工作内容、标准换算、配合比、标准辅助、自定义辅助、调整列表；[部分粘贴按钮禁用](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/index.html#L5493-L5505) | 保留核心布局，补真实数据、键盘与高频操作证据；按沿海试用需要优先补齐 |
| 报表 | [项目/工程预览](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/index.html#L6672-L6728) 有空态、失败提示；[rpExport](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/index.html#L9188-L9193) 仅 toast；[exportReport](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/index.html#L9862-L9887) CSV 而非原生 XLSX，PDF 为提示；批量校验快照文字不等于持久化 [L7285–7338](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/index.html#L7285-L7338) | PRD 明确沿海三阶段的实际模板、试用输出、正式出具门禁与冻结版本；不能宣称现有导出可生产使用 |
| 基础数据中心 | [L4635–4712](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/index.html#L4635-L4712) 规则只读展示；[dlgImport](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/index.html#L9694-L9713) 是固定拒绝示例，非真实文件导入 | 明确只读查询和授权导入管理需求；不自动增加发布后台 |
| 数据持久化与安全 | S 为内存状态（[L3305–3348](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/index.html#L3305-L3348)），未找到 localStorage/sessionStorage/IndexedDB 持久化；JSON 导入导出不等于在线保存。页面状态及头像不构成真实认证 | 后续 PRD/架构定义真实认证、企业隔离、草稿保存、恢复、计算版本；不沿用演示成功提示 |
| 原型数据 | [页脚](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/index.html#L1606-L1610) 明示定额子目与工料机为演示数据，不得作为造价成果 | 不将内嵌数据或 JS 当生产规则，不复制原型中的原始数据到本仓库 |

历史缺口清单：[10-原型功能缺口对照表](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/水运工程造价-冬月/10-原型功能缺口对照表.md)；[20-原型操作数据链路](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/业务与表关系梳理/20-原型操作数据链路与表影响矩阵.md)。二者针对早期版本，不能机械认定每项缺口仍存在。设备、材料价差、专项费用等按沿海适用规则和试算范围进一步复核。

## 4. 视觉与交互契约（候选）

- 色彩：主色 #2261d9、背景 #f5f7fb、文字 #17263e、成功 #20917b、警示 #ab8d52、错误 #d54949；字体 Inter / 苹方 / 微软雅黑，13px 基础字号。见 [CSS](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/index.html#L10-L40)。优先继承，未批准为最终设计系统。
- 页面层级：顶部主导航、作用域明确的二级导航、面包屑/摘要、主工作区、联动抽屉。尽量保持专业人员熟悉的高密度编辑体验，而不是将表格拆散成大量卡片。
- 弹层：已有自定义 dialog、confirm、库/详情 drawer、上下文菜单、toast、内联错误提示。未建立可复核的全局错误/网络恢复处理。原生浏览器 alert/confirm/prompt 禁止；当前源码静态搜索未找到直接调用。
- 状态和事件候选见 JSON：空/填充/编辑/确认/校验失败等仅源码可见，加载、权限、重复提交、陈旧版本、弱网、错误恢复等服务态未证明。点击、键盘、焦点回归、读屏均需实测。
- 响应式：CSS 存在 1500、1280、1240、1180、1100、1020、980px 等断点；不等于移动端验收。建议 PC 高密度编制优先，移动 Web 的查看或编制范围尚未确认，小程序本轮不评估（不是产品永久排除）。

## 5. 复核与批准

本轮完成：Git 版本识别、主导航/九页面、候选状态事件、视觉令牌、差异和风险的静态盘点。未运行原型、截图、浏览器审计或正式校验器，无运行证据；设计承接 APPROVED，运行验收 NOT_RUN。

可复现的后续步骤：在有权访问的环境检出 wcp-docs 固定 commit，打开 index.html；以真实允许的测试夹具验证新建→造价书→调整→取费→项目汇总→报表的交互以及异常恢复。按 Harness browser-audit 指南，在取得本地运行环境后执行 `node <plugin-root>/contracts/ui/validate-prototype.mjs --input docs/prototypes/wcp/prototype-baseline.json` 和 `node <plugin-root>/skills/dev-prototype/scripts/prototype-audit.mjs --url <local-url> --out <evidence-dir>`，分别记录机械检查与渲染证据；未运行不等于通过。

已确认：以根目录版及现有信息架构作为承接基线（D-017 / OQ-08 已解决）。批准授权继承既有信息架构、布局及核心交互，不证明完整业务支持、状态级视觉验收或三阶段计算正确。其他问题复用产品 open-questions 中 OQ-03、06、07；进入 dev-blueprint 的 PRD 讨论，运行及机械门禁仍 NOT_RUN。未经产品确认不另行改版。
