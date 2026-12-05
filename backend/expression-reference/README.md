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

## 独立费用依赖图与执行计划（预备）

依据固定07号施工取费资料关于费用树、有效基数和重算依赖的约束，新增 FeeExecutionPlan。所有节点必须显式声明源行身份、费用代号、基数类型标记、审阅引用及金额舍入策略。仅支持已编译的窄式公式、直接费用树子项合计、明确外部手填费用三类。源身份和角色必须匹配，公式的费率槽不得与计算金额节点混用。费用树子项只允许计算费用节点、同一直接子项最多一个汇总父节点；重复/自依赖/循环/缺失/角色错配、超预算或未使用的输入定义一律拒绝。确定性拓扑排序只保证已明确依赖，不推断旧程序重算序号、专业分派或适用性；不宣称任意公式不存在行业重复计费。

计划指纹绑定编译器/引擎版本、来源 revision/blob、审阅清单指纹、精度策略版本、完整外部输入定义、节点来源及操作/显式舍入。执行要求确切计划指纹、完整外部值、角色及声明的证据引用/实际来源哈希；所有输入先校验再执行。公式只走受控 QLExpress 模板，费用树加总走 BigDecimal，按依赖节点已舍入金额汇总；无默认舍入。记录每步实际依赖值和来源身份、公式运算追踪、未舍入/舍入值、计划和实际输入指纹。影响分析按反向依赖传播，返回拓扑顺序，暂不进行增量写入或缓存复用。全 false 旗标，纯内存参考，无实际源规则接入、审批真实性校验、正式费率采用、计/不计及专业重算策略、API/DB/宿主修改。普通专用CI仅作者构造夹具。

## 普通施工费用全链差分参考（预备）

新增显式 RateOnBasis：单独构造并编译金额基数，APPLIED 必须绑定明确比例输入（0合法），NOT_COUNTED 禁止比例输入但仍追踪真实基数；不猜测源百分数或条件。计划指纹区分计/不计，运算追踪包含基数、比例、未舍入/舍入金额；费用树继续显式汇总已舍入金额。DAG-2 版本与旧计划严格分离。

OrdinaryFeeDagReference 使用已有 OrdinaryFeeReference.Input 契约，独立构造16步普通参考图，显式百分数除100，所有费项及手填规费、费用树、税前、税、建安合计；独立命名空间 SYNTHETIC.ORDINARY.REFERENCE，revision/blob/review/输入 evidence 摘要均为作者版本/输入标记，不是真实来源或审批。计算不调用旧参考核，测试时单独运行旧 JDK-only 核作差分对照；逐项金额文本、未舍入、实际基数、比例、状态、依赖、精度、总计及多位数语料。仅支持此前普通参考边界（系数1、专项税费/设备0、无专业特殊分派、0–8位 HALF_UP参考），不自动接入 V007/V011、工程或真实规则。当前待实际专用CI。

### 普通参考精确中间值预算

原通用执行器默认 64 整数位 / 48 小数位 / 112 总精度保持不变。普通参考已有 B/M 允许 64/48，百分数 16/8（比例小数可达10位），精确乘积小数可达58位，且已舍入费用最多80总精度。DAG-3 显式选择内部 ORDINARY_REFERENCE 中间值预算 96整数位/64小数位/160总精度，足以容纳既定普通16节点链中合法输入、已舍入金额依赖的精确基数和乘积（普通输入限制不变，每个最终节点仍最多80总精度）。默认引擎拒绝执行该预算的计划；预算进入计划身份，不自动扩展普通公式范围。极端分数位、宽金额、最终溢出拒绝及非法计取状态专项待验证。

## 完整费用范围审阅与图编译（预备）

原17非空表达式 TSV 只解决符号绑定，不能独立决定26费用定义的范围及执行方式。新增完整图 TSV。固定11原文件与源树核对后创建本地文件（不覆盖）：

```sh
node backend/expression-reference/review-fee-graph.mjs template /authorized/standard-rules-v0 /authorized/private-graph.tsv
```

第一行依次是 WCP-FEE-GRAPH-1 / source revision / profile / blob / 已完成表达式 TSV 的实际 SHA256 / 范围审阅证据引用 / 精度策略版本。后三项默认 -，由有权审阅者明确填入。FEE 行前10列（含FEE标记、源行ID、完整投影行SHA、费用树ID、父ID、费码、基数类型、计算/编辑标志、重算序号）为源身份，不修改；后四列为 disposition、输出值ID、行审阅引用、金额策略。所有源行默认 UNREVIEWED / - / - / -。不得因为原 flag 或基数类型自动批准。

额外 INPUT 行格式：INPUT / 独立值ID / BASE_AMOUNT|MARKET_AMOUNT|FEE_AMOUNT|RATE_RATIO / 实际外部证据稳定引用。使用 tab 分列。每个已审阅 FEE 行必须按实际范围选择：

- EXCLUDED：无输出、无金额策略、无额外字段，须真实行审阅引用；不表示其行业金额为0。
- EXTERNAL_VALUE：输出ID对应明确 INPUT 金额（不是费率），金额策略 -；无额外字段。
- MANUAL_AMOUNT：计算节点输出ID及 EXACT 或 ROUND:0–8:HALF_UP|HALF_EVEN|DOWN|UP，后接明确 FEE_AMOUNT INPUT ID。
- TREE_SUM：明确金额策略，后接按审核顺序排列的全部未排除直接子项 sourceId；必须都是计算节点，不允许跳级、遗漏、重复或自动纳入外部费率。
- DIRECT_FORMULA：明确金额策略，不追加公式；仅使用原17行表达式审阅中对应 REFERENCE_COMPILE 的明确槽，禁止另给替代字符串。
- RATE_ON_BASIS：明确金额策略，后接 APPLIED|NOT_COUNTED / 比例 INPUT ID（不计填 -）/ 独立审核后的金额基数表达式 / 槽数量 N / N 组原符号、独立值ID、角色。这里的基数是审阅者构造的参考基数，不是自动从原表达式截取，原行原公式仍由双清单及源指纹绑定。非 DIRECT_FORMULA 的非空原式必须在17行 TSV 被明确审阅为 NOT_DIRECT_EXPRESSION。

```sh
bash backend/expression-reference/check.sh --graph /authorized/standard-rules-v0 /authorized/private-review.tsv /authorized/private-graph.tsv
```

要求源完整26行、原17行表达式全部审阅、两个实际 TSV 字节指纹，未审阅返回非零。只经有界 stdin 本地传入实际 Java 图编译器，不执行金额，不输出原式/行身份/审批内容。输出聚合及计划指纹，MECHANICAL_GRAPH_COMPILED_ONLY 不代表真实来源、精度、专业重算策略或行业审批已核定，未校验实际审批真实性。正常CI使用独立作者6行夹具，实际源目录与已审阅清单仍需授权。真实 graph 使用默认通用数值预算；真实专业的数值/输出预算和执行策略需另外核定，禁止直接使用作者普通宽预算替代。

真实源另有一条 feeId=0 的实际根费用行，而父字段0是既有结构审计的根哨兵（另有空父标记）。模板保留该源行，TREE_SUM 绝不把所有 parent=0 的根误当该行子项；该行不得根据这一哨兵自动汇总，实际语义仍须明确审阅。

## 独立可恢复计算快照（预备）

依据已确认 AD-009/D-034、AD-010/D-035 与 data-model 计算输入/运行契约，新增 FeePlanSnapshot，采用有界 canonical binary WCP-FEE-SNAPSHOT-1（长度前缀 UTF-8、固定顺序、独立 PLAN/INPUT/RECEIPT 类型；无 Java 对象反序列化）。冻结逻辑计划包含精确源文本、符号映射、源/审阅/精度/引擎/数值预算、费用树顺序、明确计与不计及计算节点。恢复必须提供独立预期 artifact SHA256 和逻辑 plan SHA；重新受控编译、检查拓扑、角色、预算、全部指纹及 canonical bytes，不接受任意脚本或未知版本。

INPUT 冻结完整外部值、角色、来源引用与摘要，复用实际引擎输入校验/逻辑指纹，保留十进制文本。RECEIPT 冻结声明的 runId/scopeRef/executorRevision、两种 artifact 与逻辑计划/输入摘要，含全部节点依赖、运算追踪、费率状态/基数/比例、未舍入与金额/舍入位数。inspect 仅回读已固定历史记录；replay 在恢复后的新引擎完整计算并逐字节比较全部 receipt，不只比总价。默认预算不变，宽预算仅原作者普通参考 context。未知版本、错指纹、非canonical、长度/数量越界、重复值与公式变化拒绝。摘要不等于签名、实际代码构建证明、审批或授权；真实调用者必须从可信不可变运行记录取得 pins。无 DB/API/正式核价或报表接管；无正式留存/GC/权限或磁盘并发发布契约。普通 CI 仅作者夹具，临时目录实际写入并用独立 JVM 重开/重算。

## 已审阅规则图的授权本地冻结（预备）

在明确授权且非仓库、非同步目录的本地 POSIX 文件系统预先建立私有目录（0700，绝对真实路径，不经符号链接；需支持硬链接与目录 fsync）。只在前述双清单完成审阅后执行：

```sh
bash backend/expression-reference/check.sh --graph-freeze /authorized/standard-rules-v0 /authorized/private-review.tsv /authorized/private-graph.tsv /authorized/private-fee-archive
```

源固定11文件、双清单、原行/槽/图验证保持不变。Java 实际编译后冻结 PLAN，按内容 SHA256 存 `<sha256>.wcp`；0600临时文件完整写入、0400最终权限、文件fsync，原子 createLink 发布不覆盖旧文件，删除自己的临时文件并目录fsync，已存在摘要须实际读取/核验完整字节。同摘要重试 ALREADY_PRESENT，不替换 inode；不可信旧文件、符号链接、权限/摘要不符、未审阅、原生编译失败拒绝。完成后实际读取并重新编译核对逻辑计划，输出聚合、逻辑计划与归档字节指纹，不输出公式内容。真实源不进入CI；当前仅作者构造本地文件/并发/Java桥接测试。目录由受信操作者独占管理，0400、摘要、内容寻址不是签名、生产多租户授权或不可篡改介质；不支持的文件系统拒绝，不自动退化为覆盖写；保留期、清理、正式持久化及引用索引另行设计。未授权使用、规则/业务批准及正式计算/出具一律不因归档发生变化。

## 费率候选到冻结计划的显式绑定（预备）

FeeRateBinding 复用原 JDK-only RateCandidateReference；完整有界源单元投影冻结为 RATE_CATALOG，含声明的库/修订/费率标准/组件版本/原payload摘要及稳定排序原cell（原百分数字符串、完整条件）。原payload摘要是来源声明，不伪称由该投影复算原库blob；本地归档SHA独立核对。外部可信 ContextPins 绑定逻辑计划、完整费率归档、费率组件身份、选择策略版本与业务范围；候选摘要同时绑定全部精确/潜在通配候选、原请求键及上述上下文。所有比例槽必须显式选中源行，唯一精确可走 UNIQUE_EXACT，含通配/歧义必须 REVIEWED_CANDIDATE 及明确审阅引用；无命中不补0、不按ID或顺序猜测、无地域/距离插值策略。即使选择唯一也需审阅引用；机械审阅引用不证明真实专家授权。v1 限每个比例槽仅被同一费码使用；明确跨费码共享/特殊倍率需后续经核定契约。直接传入比例槽、缺项/错费码/陈旧候选/版本/范围/策略拒绝，NOT_COUNTED 不建立比例槽；合法零为明确来源百分数。绑定生成外部比例值及逐槽完整决策摘要；RATE_BINDINGS proof 保存明确决策、源行及结果，重新加载必须以完整固定费率库、计划、完整INPUT及外部独立pins 重算所有决策并对照原字节。纯内存参考工具，不接V011正式采用、不发布规则、不自动解释实际条件、不增加宿主依赖。实际规则、源库授权目录及审批真实性仍待核。

## 固定规则与费率证据的完整本地参考运行（预备）

RateBoundFeeRun 是隔离参考运行入口：必须先从私有内容寻址目录按外部期望摘要读取 PLAN 与 RATE_CATALOG，再以明确规则、目录身份、选择策略及范围 pins 绑定所有比例槽，校验完整非费率输入。冻结 INPUT，实际运行，生成 RATE_BINDINGS 与 RECEIPT，逐项真实读回/重新绑定并核对完整结果后，最后发布 RATE_BOUND_RUN 规范 manifest；该 manifest 包含运行/范围/声明执行器修订、逻辑计划/输入、五类依赖artifact确切SHA及费率组件身份/策略。失败计算不写新成果，写入阶段失败可能保留未引用CAS对象，不发布成功locator、不删除共享依赖；不声称跨文件事务。locator 以独立可信 manifest SHA + runId/scope/修订定位，非可变 runId 索引，不自动查最新或建立正式业务身份。inspect 核对完整依赖与候选选择、读取历史追踪，不重算费用；replay 需声明当前执行器修订匹配，再实际计算并逐字节比较回执，实际运行代码证明仍由外部可信环境负责。只读回兼容格式，不声称旧引擎不可用仍可完全编译。全部参考flags false；真实费率源、有效率政策、专业规则、授权、生产运行/数据库/当前指针/GC仍待核，暂不接正式宿主。

## 固定授权费率源到实际归档（预备）

复用原 V011 `importPinnedRateReference` 与原完整投影校验器（仅导出原函数，原存储行为不变），固定11个源文件大小/Git blob/UTF-8、真实沿海范围、15项目/42类别/1428单元、叶节点与类别/条件校验。先在授权本地预览精确 V011 JSON payload SHA256：

```sh
node backend/expression-reference/freeze-rate-catalog.mjs preview /authorized/standard-rules-v0
```

再使用获准明确组件版本与独立期望的 payload 摘要执行：

```sh
bash backend/expression-reference/check.sh --rate-freeze /authorized/standard-rules-v0 REFERENCE-COMPONENT-VERSION EXPECTED_PAYLOAD_SHA256 /authorized/private-fee-archive
```

同一原 V011 JSON 序列化计算实际摘要，不使用客户端随意声明的 payload 作为真实源；预览仅输出聚合及摘要，冻结要求实际摘要与明确期望一致。完整原单元经有界本地 stdin 到 Java FeeRateCatalogCli，实际校验/冻结 RATE_CATALOG、私有不可覆盖 CAS 发布、重新读取核对，输出 catalogIdentity/catalogSha256/count/状态，不打印费率或路径。目录必须为授权真实0700私有POSIX目录。普通CI只使用原作者 V011 synthetic fixture，明确 synthetic repository 与由 fixture label 派生的参考身份（非Git SHA或真实源），CLI无 synthetic/source identity override。实际原目录运行仍NOT_RUN，不将冻结等同于规则采用或有效率选择。
