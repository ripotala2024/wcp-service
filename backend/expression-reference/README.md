# OQ-16 类型化表达式执行参考候选

依据 D-029：QLExpress 4 首选，EvalEx 备选；此处使用此前双路线 PoC 已实测的 4.1.4，独立 Maven/Java 探针，不修改 JDK-only 正式 core、宿主依赖、数据库、业务规则或 UI，不开任意表达式接口。仅构造数据。

- 封闭 Java AST：引用、十进制文字、加减乘、精确除法、显式精度除法、显式舍入；变量名及数值长度/节点数/深度/中间金额预算，精确角色绑定，拒绝多余/缺项/同名错角色。角色为身份标签，尚非完整量纲类型系统。
- 只有三个内置模板 left+right、left-right、left*right 可进入 QLExpress；初始化 check 运算符/无函数/无赋值/外部变量，执行只传 BigDecimal，实际返回也必须 BigDecimal，并独立与预期精确运算数值比较。无外部原字符串传入 engine；小数常量先由 Java BigDecimal 严格构造。
- 除法和舍入为显式领域操作，不使用 QLExpress 隐含除法精度、全局属性或自动金额位数；精确非终止除法拒绝。指定舍入策略不代表实际行业规则审批。
- 逐步返回运算、实际操作数、执行器、舍入参数与结果，始终不可采用/核价/出具。仅开发参考，并未绑定固定来源17个表达式或全量沿海规则。尚无受控公式编译、实际行业金标、适用精度、复杂条件、专业组合或生产安全审核。
- 独立运行 `bash backend/expression-reference/check.sh`，GitHub Actions 专用预备分支探针。实际通过必须核对原始日志和固定提交；不替代 foundation 双轮或 AC-14。

## 受控旧式费用表达式编译（独立候选）

固定真实源形态观察为17条非空表达式，仅见加法、乘法、括号及ASCII标识符，10条引用自身费用代号。仅按观察增加窄语法（标识符/+/*/括号/空格与tab），显式源行身份与原表达式UTF-8 SHA-256；每个标识符必须有独立值ID和金额或比例角色声明。自名引用仅接受明确的外部比例槽，禁止自行读取未计算金额；不从BaseNumType/名字推断费率或基数。加法仅金额+金额，乘法仅金额与比例，输出金额；无数值字面量、函数、属性、赋值、任意脚本或隐式百分数/舍入。编译绑定计划包含版本、源行及表达式指纹、排序后的值ID/角色映射；执行需精确计划指纹及全部实际值，原文本不传QLExpress。此为只读参考候选，不等价于完整量纲/行业角色约束、专业基数类型分派、计算图、费率采用或正式核价。仅作者构造测试，真实17条逐条绑定及独立审批未执行。

## 逐条真实源绑定审阅（授权本地操作，非正式规则采用）

固定11个发布数据文件按原 Git blob/字节大小及 UTF-8、结构完整性核对，只选17条非空沿海预算费用表达式。下面路径必须是有权操作者的绝对路径，TSV 不提交服务仓库、不上传CI、不在公共日志输出源数据。先创建本地未审阅模板（不会覆盖文件）：

```sh
node backend/expression-reference/review-bindings.mjs template /authorized/standard-rules-v0 /authorized/private-review.tsv
```

第一行为版本/源 revision/profile/blob；其余每行前四列为原 sourceId、feeCode、baseType、原表达式 UTF-8 解码单元 SHA256，禁止更改。后三列为 disposition、审阅证据引用、绑定数。默认 UNREVIEWED / - / 0，绝不是已批准。专家逐条依据实际 BaseNumType、费用树、专业及有效费率语义确认：

- UNREVIEWED：仍待核定，不允许有绑定。
- NOT_DIRECT_EXPRESSION：该行不应按直接表达式执行（如需费用树或专业分派）；填写真实审阅证据稳定标识、绑定数0。不是批准或实现对应替代规则。
- REFERENCE_COMPILE：填写真实审阅证据稳定标识、明确绑定数 N；后接 N 组 tab 分隔的 原符号 / 独立值ID / BASE_AMOUNT|MARKET_AMOUNT|FEE_AMOUNT|RATE_RATIO。不猜测或自动映射自名费率、基数、百分数、精度。

```sh
bash backend/expression-reference/check.sh --review /authorized/standard-rules-v0 /authorized/private-review.tsv
```

严格校验全源行身份和表达式指纹、重复/缺行、分类、审阅引用与槽形态；只把明确 reference-compile 行的本地源与槽通过 stdin 送入真实 Java 受控编译器，返回聚合计数、实际 TSV 指纹和编译计划集合指纹，不输出原始公式、费率、金额或逐行身份，不计算任何费用。存在未审阅行返回非零 PENDING_BINDING_REVIEW；即使机械齐全也只是 MECHANICAL_BINDING_REVIEW_ONLY。真实审批、有效上下文、分派、依赖图、行业精度、黄金样本仍需独立证据。普通专用CI只运行作者 TSV 与 Java 桥接反例。
