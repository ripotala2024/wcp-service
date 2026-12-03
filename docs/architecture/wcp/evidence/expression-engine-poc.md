# 表达式组件 PoC：EvalEx 与 QLExpress 4

日期：2026-12-03。状态：实际双路线执行通过；选型建议待批准；不等于计算内核、完整业务或安全验收通过。

## 测试方法与证据

- 用户请求两个子代理分别运行。当前聊天没有子代理调度能力；使用 GitHub Actions 两个独立矩阵任务（各自依赖和 JVM）替代，非独立 AI 审查。
- 本地 JDK 21 可用，但 Maven Central DNS/依赖下载失败，故使用仓库 CI。实验代码及工作流仅在 [poc/expression-engines](https://github.com/ripotala2024/wcp-service/tree/4f8dbb34dddd9d561fe7d88e626fb6d75dbacd56/experiments/expression-engines)，未将实验代码合入 main。
- EvalEx 3.7.0（com.ezylang:EvalEx）、QLExpress 4.1.3（com.alibaba:qlexpress4）；均为 Maven Central 已发布版本。JDK Temurin 21.0.13.1（日志）。EvalEx 采用 MathContext(34, HALF_UP)、严格变量、禁止隐式乘法、原生 ROUND 和表达式 copy；QLExpress 采用 precise(true)、默认初始化隔离策略、注册自定义 ROUND HALF_UP、独立变量 Map。
- 源公式：[标准规则包费用项.csv](https://github.com/ripotala2024/wcp-docs/blob/d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc/发布数据/标准规则-v0/费用项.csv)，沿海 26 个费用项中 17 条非空表达式。每项使用独立构造输入及明确算术期望，不含实际客户工程金额或完整规则包；覆盖仅指这些字符串的算术求值，不是整套计价规则覆盖率。
- [首次运行 47114384266](https://github.com/ripotala2024/wcp-service/actions/runs/47114384266)（commit 4273d9675bf7a2350b06ffcf64c05ff29c920dfe）：两个 job 均 completed/success；EvalEx job 144281330120，QLExpress job 144281330710；已读取原始日志。
- [重复运行 47114463686](https://github.com/ripotala2024/wcp-service/actions/runs/47114463686)（commit 4f8dbb34dddd9d561fe7d88e626fb6d75dbacd56）：两个 job 均 completed/success；EvalEx job 144281610503，QLExpress job 144281610218；已读取原始日志。仅 README 改变，测试代码一致。

## 结果

| 测试 | EvalEx | QLExpress 4 |
| --- | --- | --- |
| 17 条沿海非空费用表达式（单独绑定） | 17/17 | 17/17 |
| 十进制精度（0.1+0.2；超 JS 安全整数的大金额+0.01） | 2/2 | 2/2 |
| 正负中值舍入、逐项舍入与汇总舍入差异 | 4/4 | 4/4 |
| 阈值上下、惰性分支 | 3/3 | 3/3 |
| 缺变量、除零、语法错误 | 3/3 | 3/3 |
| 共享示例限制层的 5 个拒绝判断 | 5/5 | 5/5 |
| 合计（两次均相同） | 34/34 | 34/34 |

前 29 项实际调用引擎；最后 5 项只是共享示例限制逻辑，不是组件安全测试，也没有连接到所有引擎调用。数值比较采用 BigDecimal.compareTo；不验证金额小数位、原生返回类型或完整业务语义。

### 实测差异

- EvalEx：适配器通过 getNumberValue 返回 BigDecimal；原生 ROUND 在所选 MathContext 下通过正负 HALF_UP。QLExpress：17 条费用公式输出 BigDecimal；条件分支常量 1.0 返回 Double，常量 0 返回 Integer（尽管 precise=true）。PoC 统一转换后数值相等；必须在生产适配层明确类型及精度，拒绝不合格数值来源，不能将结果统一转换等同于全程十进制保证。
- QLExpress 的 ROUND 使用自注册 Java 函数，不是测试证明其原生 ROUND 语义与旧系统一致。条件示例 EvalEx 使用 IF，QLExpress 使用三元表达式；领域表达式契约须屏蔽差异。
- 原始能力观察：两者都接受 X=1（未断言具体语义；两者可能不同）；EvalEx 接受 RANDOM()，拒绝多语句 1;2；QLExpress 拒绝未注册 RANDOM()，接受 1;2。拒绝单个示例不证明安全，均需确定性函数/变量/操作符白名单、结构校验、资源限制；严禁开放任意脚本。
- 简单公式重复 20,000 次（预热 2,000 次），两次校验和均为 504000：EvalEx 58.006 / 73.137 ms；QLExpress 454.393 / 315.160 ms。不同 runner、适配器、缓存配置未校准，不是 JMH 对等基准、并发压测或系统性能承诺。只说明两条线路能实际反复求值。

## 建议与剩余门禁

初评曾优先 EvalEx，保留 QLExpress 4 备选（此建议被下方复评取代）；主要依据为当前已测公式能力相当，而 EvalEx 更接近受控数值表达式的需求、原生舍入适配简洁。不是基于微基准直接定栈。两者均须经过领域接口封装、固定变量含义与显式精度/舍入位置、版本可追溯。AD-005 [PROPOSED]。

仍需盘点全量沿海换算、辅助、项目二三部分费用及不同阶段公式，区分表达式、参数、领域算子与专业策略；验证表达式依赖、循环、区间、除法/边界、中间值及旧保存结果、真实工程对拍，禁止把变量名如 Qygl 机械当同一角色（费率 vs 已算金额）。利润及增值税的原始表达式可能只是取费基数，本轮不声称已完成金额计算。全量规则覆盖、生产安全、实际业务性能、专家编辑试用与发布门禁仍 NOT_RUN。专家在线维护范围尚待产品确认（OQ-15）。

外部官方参考：[EvalEx 发布](https://github.com/ezylang/EvalEx/releases/tag/3.7.0)、[EvalEx 配置](https://ezylang.github.io/EvalEx/configuration/configuration.html)、[QLExpress](https://github.com/alibaba/QLExpress)、[Maven Central QLExpress 4.1.3](https://central.sonatype.com/artifact/com.alibaba/qlexpress4/4.1.3)。

## 2026-12-03 复评：团队维护与可解释性

触发：用户要求重新权衡 QLExpress 的活跃迭代、中文资料与团队人工研究成本。以公开 GitHub 仓库元数据及 releases 核对：QLExpress 未归档，5,654 stars、1,211 forks，正式版本 v4.1.4 发布于 2026-11-07；EvalEx 未归档，1,117 stars、293 forks，3.8.0 发布于 2026-10-17。统计为查询时快照，非质量或支持 SLA 保证。两者 Apache-2.0。此前所称归档对象为 exp4j，不是 QLExpress。

- [QLExpress 发布](https://github.com/alibaba/QLExpress/releases/tag/v4.1.4)；[中文文档](https://github.com/alibaba/QLExpress)；[EvalEx 发布](https://github.com/ezylang/EvalEx/releases/tag/3.8.0)。
- 原性能比较存在明确偏差：EvalEx 使用解析缓存，而 QLExpress QLOptions 默认 cache=false。撤回基于此前耗时差异的性能倾向。复评开启双方缓存，仍不是对等 JMH、系统负载或生产吞吐证明。
- QLExpress 原生表达式追踪、外部变量及赋值识别、运算符策略、默认字段/方法隔离及中文文档，降低 WCP 专家试算、差异定位与团队维护成本。表达式追踪不替代领域级规则来源、依赖、版本及计算步骤追溯。

### 实际补测

[复评 CI 47116006356](https://github.com/ripotala2024/wcp-service/actions/runs/47116006356)，[固定实验代码](https://github.com/ripotala2024/wcp-service/tree/a42599c5acb858edcd291eac0f9e93ba32a39a69/experiments/expression-engines)，两个 jobs completed/success，读取原始日志；EvalEx job 144287067284、QLExpress job 144287067801，JDK 21.0.13.1，测试值为构造数据。

| 项目 | EvalEx 3.8.0 | QLExpress 4.1.4 |
| --- | --- | --- |
| 首轮相同测试 | 34/34 | 34/34 |
| 20,000 次求值（含缓存，独立 runner） | 102.880 ms | 61.137 ms |
| 结果校验和 | 504000.0 | 504000.00 |
| QLExpress API 补测 | 不适用 | 12/12 |

QLExpress 额外实际通过：追踪结果及节点、外部变量、纯表达式无赋值及识别赋值、运算符允许/拒绝、禁用函数、默认对象字段/方法隔离、BigDecimal 参数条件分支、显式两位舍入。构造管理费追踪结果：(1000000 + 50000) × 0.05 = 52500.00，基数节点 1050000。上述补测是单点 API 验证，不是全量安全测试。首次的五项 guard 只是示例限制逻辑，仍不能等同完整执行器沙箱。

重要精度发现：QLExpress 原始常量分支 1.0 仍返回 Double，改为 BigDecimal 变量绑定后返回 BigDecimal；必须统一解析及绑定常量，拒绝不符合领域类型的结果。默认 1/3 返回 0.3333333333；[v4.1.4 BigDecimalMath 源码](https://github.com/alibaba/QLExpress/blob/v4.1.4/src/main/java/com/alibaba/qlexpress4/runtime/operator/number/BigDecimalMath.java)显示非整除默认最小 scale=10、额外 precision=10，可通过系统属性调整，但业务不能依赖全局缺省舍入。需要受控 DIV 等显式领域算子或经验证的运算符适配、规定精度与舍入点，并覆盖高精度比例、乘除链、极端金额、逐项与汇总等黄金对拍；尚未实现/证明该适配。禁止任意脚本、赋值、多语句、对象访问、非确定函数等；运行时只绑定数值与白名单纯函数。使用 check/operator 白名单、赋值识别及默认隔离，并加独立结构与资源验证，不能只靠库默认策略。

### 复评结论（取代初评推荐，尚未批准）

优先 QLExpress 4.1.4 作为受控表达式组件候选、EvalEx 3.8.0 为备选；理由为两者当前局部算术均可，QLExpress 的中文生态、活跃维护、原生追踪与检查更符合长期人工维护及解释需求，缓存补测无性能否决证据。QLExpress 表达能力更广及默认除法、常量类型是额外风险，正式采用必须通过领域精度、安全限制、完整沿海规则及黄金对拍门禁；否则回退 EvalEx。AD-005 [PROPOSED]，不冻结生产版本或新增专家编辑范围，不宣称完整业务与安全验收。实验代码仍独立于 main。
