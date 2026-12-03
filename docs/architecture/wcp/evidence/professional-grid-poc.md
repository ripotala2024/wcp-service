# 专业造价书表格 PoC：VTable / AG Grid Enterprise

日期：2026-12-03。决策：D-032 暂定 VTable，AG Grid Enterprise 为备选。未通过完整生产验收。

## 试验契约

固定实验代码 [63531fe](https://github.com/ripotala2024/wcp-service/tree/63531feeb88c54a50a4dd0e7659d6e76449a7555/experiments/professional-grids)，独立实验分支 poc/professional-grids。React 19.1.1、Vite 7.1.2、TypeScript 5.9.2（Vite 转译，非完整 tsc 检查）、VTable 与 editors 1.26.8、AG Grid Enterprise/React 36.3.0、Playwright 1.56.1、Node 22、Chromium。仅开发环境评估商业功能，未购买、未移除许可证提示。依赖直接版本固定，传递依赖 lock 由 CI 生成。使用构造数据：500/5000 叶子行，分别加 10/50 个分组，无客户数据。

- [首次 CI 47120970054](https://github.com/ripotala2024/wcp-service/actions/runs/47120970054) 依赖安装成功，Ubuntu 26.04 不受此 Playwright 版本支持，浏览器测试未执行。
- [首次有效浏览器运行 47121140795](https://github.com/ripotala2024/wcp-service/actions/runs/47121140795) 固定 Ubuntu 24.04，两个任务完成；VTable job 144305165700（failure），AG Grid job 144305166397（success）。已读取原始日志。

| 测试（两种规模各一次） | VTable | AG Grid |
| --- | --- | --- |
| 显示行数 | 2/2 | 2/2 |
| 展开、折叠 | 4/4 | 4/4 |
| 点击明细联动 | 0/2 | 2/2 |
| 编辑器打开并键盘输入提交 | 0/2 | 2/2 |
| 局部数据 API 更新 | 2/2 | 2/2 |
| 真实浏览器剪贴板粘贴 | 0/2 | 2/2 |
| 滚动 API | 2/2 | 2/2 |
| 合计 | 10/16 | 16/16 |

VTable 失败：LINK/PASTE 的 mouse.click Invalid parameters、EDIT 的 editor 回调读取未定义 table。查阅固定版 [Rect](https://github.com/VisActor/VTable/blob/v1.26.8/packages/vtable/src/tools/Rect.ts) 与 [列编辑器类型](https://github.com/VisActor/VTable/blob/v1.26.8/packages/vtable/src/ts-types/list-table/define/basic-define.ts) 后，确认试验代码将 Rect 当作 x1/x2/y1/y2、editor 当作多位置参数而非单对象参数，修正为相对单元格矩形 left/right/top/bottom 与 editor({col,row,table})。此为测试适配错误，不证明组件不具备功能。复测 commit [f5ee657](https://github.com/ripotala2024/wcp-service/commit/f5ee657e7b9ad802730cee37956d79ec87931edd)，复测结果已核实，见下。

日志初始化观测（500/5000，毫秒）：VTable 224.5/238.3，AG Grid 200.5/212.2。仅独立 runner 初始事件时间，非对等性能基准或首屏完成时间保证。未验证操作延迟 SLA、真实 IME、读屏、完整键盘导航、跨浏览器、子目复杂移动/撤销、实际后端写读与网络恢复、真实规则计算及既有原型视觉验收。后续 OQ-12/18。AG Grid 此次 16/16 证明候选适配可运行，不代表完整专业能力或已许可生产部署。

## 当前选择

用户认可暂定 VTable；优先 MIT 开源方案、中文生态及自主管控，使用表格适配接口降低更换成本。若修正后仍存在关键交互不能满足或适配成本过高，依据实测复评 AG Grid Enterprise 及许可，必要时比较 TanStack Table/Virtual。实验代码不合并 main，不冻结正式版本。

## 修正后的实际复测

[CI 47121894967](https://github.com/ripotala2024/wcp-service/actions/runs/47121894967)，固定 commit f5ee657e7b9ad802730cee37956d79ec87931edd；VTable job 144307816469、AG Grid job 144307815588，均 completed/success，已读取原始日志。仅修正 VTable 的坐标及编辑器回调，保留相同测试、数据规模、版本、运行环境及评价条件。

| 验证 | VTable 500 / 5000 | AG Grid 500 / 5000 |
| --- | --- | --- |
| 显示 510 / 5050 行（含分组） | 通过 / 通过 | 通过 / 通过 |
| 折叠与展开 | 通过 / 通过 | 通过 / 通过 |
| 点击 r1 与明细标签联动 | 通过 / 通过 | 通过 / 通过 |
| 编辑器 API 打开后键盘提交 12.345 | 通过 / 通过 | 通过 / 通过 |
| 局部更新 987.65 | 通过 / 通过 | 通过 / 通过 |
| 浏览器真实剪贴板粘贴 23.456 | 通过 / 通过 | 通过 / 通过 |
| 滚动 API | 通过 / 通过 | 通过 / 通过 |
| 合计 | 16/16 | 16/16 |

初始化事件观测（500/5000）：VTable 304.6/245.0 ms，AG Grid 312.7/314.4 ms。非受控性能基准，不能判定性能胜负。剪贴板仅单格，点击联动仅选中记录标签；编辑采用公开 API 打开后键盘提交，不代表自然完整键盘导航/双击/IME 已验证。真实后端写读、自动保存恢复、撤销、复杂树移动、中文输入法、浏览器及辅助技术、设计视觉契约仍未验收。

结论：暂定 VTable 的决定获得基础功能实际证据支持。AG Grid 为商业备选，未采购、未授权生产。后续仅当真实专业交互或可维护性出现不能解决的阻塞才复评；不提前冻结生产组件版本。AD-007 / OQ-18。
