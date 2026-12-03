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

优先 EvalEx，保留 QLExpress 4 备选；主要依据为当前已测公式能力相当，而 EvalEx 更接近受控数值表达式的需求、原生舍入适配简洁。不是基于微基准直接定栈。两者均须经过领域接口封装、固定变量含义与显式精度/舍入位置、版本可追溯。AD-005 [PROPOSED]。

仍需盘点全量沿海换算、辅助、项目二三部分费用及不同阶段公式，区分表达式、参数、领域算子与专业策略；验证表达式依赖、循环、区间、除法/边界、中间值及旧保存结果、真实工程对拍，禁止把变量名如 Qygl 机械当同一角色（费率 vs 已算金额）。利润及增值税的原始表达式可能只是取费基数，本轮不声称已完成金额计算。全量规则覆盖、生产安全、实际业务性能、专家编辑试用与发布门禁仍 NOT_RUN。专家在线维护范围尚待产品确认（OQ-15）。

外部官方参考：[EvalEx 发布](https://github.com/ezylang/EvalEx/releases/tag/3.7.0)、[EvalEx 配置](https://ezylang.github.io/EvalEx/configuration/configuration.html)、[QLExpress](https://github.com/alibaba/QLExpress)、[Maven Central QLExpress 4.1.3](https://central.sonatype.com/artifact/com.alibaba/qlexpress4/4.1.3)。
