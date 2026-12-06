# Bootstrap ZIP candidate staging (development only)

This slice is **not a production migration or import API**. It stages the seven audited quota/resource catalog CSVs and records metadata for every file in the verified ZIP, without changing the active pricing catalog. An optional second transaction stages the twelve group 25 sources as disabled supplements. Other sources remain file metadata.

The existing pinned inventory is the independent trust anchor. The ZIP is verified and parsed once; the staging writer consumes that same checked content. Candidate identity is tenant + package format + explicit version, with exact source revision, inventory SHA-256, canonical manifest SHA-256 and counts. Different ZIP compression can be retried if the manifest is unchanged. Same-version different content is rejected. Exact raw text, source path, record ordinal, composite source keys and SHA-256 are retained; no decimal coercion or silent deduplication.

The staging transaction writes metadata and catalog rows in bounded SQL batches and reads back every stored row against the expected rows before commit. A same-version replay verifies rather than repairs stored data. The database probe uses synthetic data only; tests cover ZIP reassembly, conflict, cross-tenant separation, database-triggered rollback, and corruption rejection. The storage receipt does not authorize calculation.

`bootstrap-stage.py` currently supports only an explicitly labelled disposable local MySQL container and the isolated `wcp_bootstrap_staging_probe` schema, created by applying `bootstrap-staging-candidate.sql` to an empty database. It is not an instruction to run against a production database. The real-source CLI is disabled in CI; no source rows or SQL are printed. Real data needs authorized local bytes and a private test host. No production access, persistence, activation, fee mapping, search API, or project adoption is claimed.

The disposable smoke also creates a full-scale authored catalog with 97,866 records and repeats the complete readback; matching record counts do not prove native source pricing correctness.

Synthetic checks: `python3 backend/host/tools/test-bootstrap-stage.py`; real disposable DB smoke runs inside the existing foundation runtime script.

## 私有环境一键演练（Docker）

在有本地 Docker 的专用开发机上，从 wcp-service 仓库根目录执行。参数是从 wcp-docs 草稿分支取得的候选 ZIP 本地路径。需要 Python 3.9+、Docker 的本地 Unix socket 和足够内存供 MySQL 临时数据目录使用。首次运行会拉取仓库固定的 MySQL 8.4 镜像。

```sh
python3 backend/host/tools/bootstrap-rehearse.py --authorized-local-use /private/path/candidate.zip
```

命令先按服务端固定清单校验 ZIP，再创建无外部网络、无端口映射的 MySQL。它建好专用暂存库，连续两次暂存同一版本，对两次提交各自逐行回读，并通过独立只读事务按源键核对七张表各自的首末记录。数据目录使用 tmpfs；正常结束或收到 SIGTERM 时只清理本次创建的容器。输出为单行 JSON，包含 ZIP 摘要、文件及目录行数、重放结果、抽查数量、启用标志和容器清理结果。演练使用固定的隔离租户 91001，所有连接在容器内部完成。CI 使用不接受文件参数的 `--synthetic-check` 检查相同生命周期。

如果专用 MySQL 容器已由操作者准备好且仍保留暂存数据，可单独按版本及原 CSV 中从 1 起算的数据行号复核。例如在私有终端设置一次性迁移账号的 `MYSQL_PWD` 后执行以下命令，成功时返回候选 ID、清单摘要和行号。

```sh
python3 backend/host/tools/bootstrap-catalog-lookup.py /private/path/candidate.zip \
  --authorized-local-use --container "$CONTAINER" --tenant 91001 \
  --version "$STAGED_VERSION" --catalog '定额目录.csv' --record-no 1
```

清理回执为 `DISPOSAL_UNCONFIRMED` 时，`containerLabel` 标识本次容器；恢复与本地 Docker 的连接后可按这个标签核实是否有遗留实例。

## 在 Mac 的 Podman Machine 上演练

在宿主 Mac 终端使用原生 Podman CLI。先用 `podman machine list` 确认本机 VM 名称和运行状态。如该机已停止，可用 `podman machine start <名称>` 启动。以下从服务仓库根目录执行，`ZIP` 为已验过的真实包绝对路径。

```sh
python3 backend/host/tools/bootstrap-rehearse.py --engine podman \
  --podman-machine "$MACHINE" --authorized-local-use "$ZIP" --group25
```

`MACHINE` 取列表中的本机名称。使用默认名称 `podman-machine-default` 时可以省略 `--podman-machine`。脚本从这台 VM 的 inspect 结果取本地 Unix socket，在同一端点通过 `podman` 拉取固定摘要的 MySQL 镜像，创建隔离容器、执行暂存/重放、核对来源并清理。Mac 上现有 `docker` 命令、软链接及默认 context 可以继续使用原有配置。运行命令的 shell 应使用本机配置；如果有显式远程连接覆盖，先确认所选 VM，再仅在此命令的子 shell 中清除对应变量。

成功回执含 `engine=podman`、`source=PINNED_PRIVATE_ZIP`、两层回读和重放计数以及 `disposableContainerRemoved=true`。Linux 原生 Podman 的自动化演练使用本地 API 服务及合成包；macOS 的真实包以本机回执为准。

## 船机台班组成的来源核对

导入顺序第 25 组可先在本地核对船机台班组成与七表内工料机的关联。

```sh
python3 backend/host/tools/bootstrap-preflight.py --ship-components /private/path/candidate.zip
```

选项读取同一已验证 ZIP 的来源字段，按工料机库标识和船机编号匹配，另核对库内来源 ID，返回关联问题和两张表的基价字段比较统计。它保留两处来源值各自的含义；台班计算、价差处理以及按规则采用均须单独核定。

## 第 25 组计算补充来源

```sh
python3 backend/host/tools/bootstrap-preflight.py --group25 /private/path/candidate.zip
```

此命令在通过固定清单和七张基础目录的检查后，逐表核对精度设置、工料机子类、船机台班、混凝土和疏浚来源。十份计算补充表和两份默认精度来源合计十二个 CSV，各组统计与 ZIP 清单的行数逐表对齐。输出中的 `group25Audit.sections` 给出每组的实际匹配数、缺项和来源差异。清单不完整、必需引用缺失或文件统计不符时，命令返回非零。数据中已标为不参与计算且载明原因的排泥管线缺定额、工料机已有的未匹配子类引用，以及两个来源的基价差异分别计数。单独运行上述预检只在内存中核对来源，不写库。

## 在同一候选下暂存第 25 组

```sh
python3 backend/host/tools/bootstrap-rehearse.py --authorized-local-use /private/path/candidate.zip --group25
```

在专用开发机上，此命令先按固定清单读取一次 ZIP，完成七张基础目录的暂存、重放与抽查，再将第 25 组写入独立禁用表并重放。外层回执记录七表结果，`group25` 记录补充组的父候选 ID、清单摘要、文件数、行数和重放结果。临时数据库随此次演练清理。

如果已有保留七表暂存的专用容器，先由操作者对该隔离库应用一次 `bootstrap-group25-staging.sql`，再执行下列命令。必须使用同一租户、同一版本和同一份已核验的清单。命令输出回执，不输出来源字段值。

```sh
python3 backend/host/tools/bootstrap_group25_stage.py /private/path/candidate.zip \
  --authorized-local-use --container "$CONTAINER" --tenant 91001 --version "$STAGED_VERSION"
```

补充事务锁定已存在的禁用父候选，重新核对父候选的文件元数据和七表记录，按来源文件路径和数据序号保存十二表的全部字段及摘要。缺父候选、父数据不符、已存在的补充记录与原文不符时，事务失败；补充组失败后，先前已提交的七表候选仍可单独复核。重放保留文件中原有的“不参与计算”、未发布原因、空值和待拆行，不选择费率或价格。

`--synthetic-check --group25` 用人工构造的 38 个 CSV 重跑同一完整演练，包含 97,866 条基础目录、15,745 条补充记录和 39,214 条只登记文件元数据的记录。最终核对两个数据库回执的清单身份、数量与重放结果，并移除此轮临时容器。普通 CI 只使用这些合成数据。

## 第 30 组标准换算来源核对

从服务仓库根目录运行，`ZIP` 指向已核验的私有候选包。此预检在内存中运行，无需容器。

```sh
python3 backend/host/tools/bootstrap-preflight.py --group30 "$ZIP"
```

`group30Audit` 汇总换算条件、作用域、动作、分段和区间替换五张表的记录数及引用检查结果。作用域按库标识和定额编号核对目录。动作按条件标识关联，分段文件中的“动作ID”对应动作表中的“动作标识”。来源已排除的条件和动作单列计数，规则采用与计价继续禁用。可以同时传入 `--group25 --group30`，从同一已校验的包读取两组来源。

“条件存在”按条件标识在全包中的存在性核对。同库引用单独检查。对已登记的真实候选清单，六条有异库父条件的动作及依赖它们的分段在 `group30Audit.quarantine` 中分别计数。脚本保留来源发布状态，正常关联统计排除这些动作和分段。

下表为 `--group30` 的只读回执。三种结果均不写库、不授权采用或计价。

| 顶层状态 | 第 30 组状态 | 退出码和含义 |
| --- | --- | --- |
| `PREFLIGHT_PASS` | `GROUP30_STRUCTURE_AUDITED` | 0，所选检查均通过且没有隔离项 |
| `PREFLIGHT_PASS_WITH_QUARANTINE` | `GROUP30_AUDITED_WITH_QUARANTINE` | 0，已按固定清单隔离六条跨库动作及其分段，所选检查无其他阻断 |
| `PREFLIGHT_BLOCKED` | 参见所选组的报告 | 1，存在待处理问题，即使另一组已完成核对仍会阻断 |

清单、ZIP 或文件身份校验失败时，命令返回退出码 1 并在标准错误输出 `BLOCKED` 回执。

## 第 35 组辅助定额来源核对

```sh
python3 backend/host/tools/bootstrap-preflight.py --group35 "$ZIP"
```

`group35Audit` 核对辅助定额、辅助定额分段规则和疏浚特殊辅助三张 CSV。定义表的主子目与辅助子目都按库标识和定额编号查目录。分段按库标识、主定额编号和辅助定额编号查定义表，其中来源标记为“不参与计算”的未匹配记录单列计数。疏浚选项直接查定额目录。“待拆行”选项保留原始主定额字段，核对时逐一检查逗号分隔的编号。

该命令只读，无需启动 Podman。单独执行时读取顶层状态和 `group35Audit` 即可。也可以与 `--group25`、`--group30` 组合使用。若第 30 组存在已登记隔离而其余检查通过，顶层返回 `PREFLIGHT_PASS_WITH_QUARANTINE`。任何组出现待处理的关系错误时，顶层返回 `PREFLIGHT_BLOCKED`。

主定额列表使用半角逗号。只读预检逐项去除外侧空白，保留编号中的前导零。列表至少含两个非空成员时，服务允许首尾各有一个分隔符。它记录两端的空项，逐个在疏浚库查找非空编号。内部空项（包括连续边界分隔产生的额外空项）、全空或仅含一个非空成员的待拆列表会阻断。源 CSV 保留原文。

`group35Audit.observations` 中的 `splitHostLeadingEmptySlots`、`splitHostTrailingEmptySlots` 和 `splitHostInteriorEmptySlots` 分别统计首、尾和内部空项次数。`splitHostNonemptyMissingReferences` 统计在本库找不到的非空编号次数，其中仅在其他库能找到的次数见 `splitHostReferencesInOtherLibraries`。命中次数和不同同库编号仍分别取自 `references.specialSplitHostReferences` 和 `references.distinctSplitHostQuotas`。所有计数均不输出具体编号。

## 全部来源的本机只读预检

在服务仓库中使用已核对 SHA-256 的本机 ZIP。此命令只读，无需运行容器。

```sh
python3 backend/host/tools/bootstrap-preflight.py --all-sources "$ZIP"
```

该入口一次核对全部 38 个 CSV 的路径、角色、字节身份及清单，并分别输出目录、第 25、30、35、40、41、90 组和诊断清单的结果。第 40 组核对费用依据及其关联，第 41 组核对费率标准、项目、单元和条件组。第 90 组的钢筋数据保留 `REFERENCE_ONLY` 角色，未参与计算清单保留 `DIAGNOSTIC_ONLY` 角色。

费用项的父项在同一计价依据中查找，费率项目、项目父项和工程类别的父项在同一费率标准中查找。费率单元与条件组按标准和项目标识双键查项目。回执单列费率单元中工程类别可识别、空白及待核的数量。此阶段不执行费用表达式或选取费率。

钢筋参考回执按沿海定额库核对加工子目，并将摘要中的消耗行数和关键资源编号与同子目的标准消耗对照。诊断回执按来源、原因以及键和上下文的填写情况汇总。清单记录描述的是排除原因，不要求和各业务表中的排除行逐行对应。

顶层 `sourceCoverage` 按三种来源角色汇总文件数和记录数，各来源只统计一次。固定包应合计 38 个文件、152,825 条。若第 30 组存在已登记隔离且其余组均通过，退出码为 0，顶层为 `PREFLIGHT_PASS_WITH_QUARANTINE`。任一组出现关系错误时退出码为 1，可在相应组回执中定位。文件身份或角色校验失败时，错误码见标准错误。对外回传退出码、状态、角色计数及有问题的组和错误码即可，原始行保留在本机。

## 在本机 Podman 上暂存全部来源

在独立服务工作树中，让 `ZIP` 指向固定数据包的绝对路径。使用已运行的本机 Podman Machine，以下为此次 Mac 使用的名称。

```sh
python3 backend/host/tools/bootstrap-rehearse.py --engine podman \
  --podman-machine Sirius-Podman-Machine --authorized-local-use "$ZIP" --all-sources
```

命令先执行完整只读预检，再新建网络隔离的 MySQL 8.4.13 容器。目录和第 25 组分批写入，随后在同一候选下写入其余 19 个来源，逐行验证并重放。固定真实包成功时顶层为 `ALL_SOURCES_STAGED_DISABLED`，`preflightStatus` 为 `PREFLIGHT_PASS_WITH_QUARANTINE`。核对以下回执，再清理服务工作树。

| 字段 | 固定真实包预期值 |
| --- | --- |
| `catalogRecords`、`group25.recordCount`、`remaining.recordCount` | 97,866、15,745、39,214 |
| `stagedRecords`、`packageRecords` | 均为 152,825 |
| `remaining.quarantinedActions`、`remaining.quarantinedSegments` | 6、0 |
| `remaining.roleCounts` | 候选禁用 39,054、仅供参考 118、仅供诊断 42 |
| 顶层与两个子批的 `candidateId`、`manifestSha256` | 三层一致 |
| 三层的 `replayMatched`、`adoptionAllowed`、`calculationAllowed` | 分别为 true、false、false |
| 顶层 `disposableContainerRemoved` | true |

容器只由本次调用创建和清理。清理无法确认时命令返回 `DISPOSAL_UNCONFIRMED` 并给出本次容器标签。演练不会给生产库写入数据，也不执行费用表达式。云端用 `--synthetic-check --all-sources` 运行同一演练入口。
