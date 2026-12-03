# JEECG 宿主失败与回放：脱敏日志摘录

记录日期：2026-12-04。以下是通过 GitHub 连接器读取实际 job 日志后保留的选择性摘录，不是完整原始日志，不是生成的预期结果。省略构建依赖、凭据环境和非必要诊断；时间戳保留原始 UTC。架构判断及范围见 [PoC 主报告](jeecg-backend-poc.md)。本文件只保留执行证据，不替代正式任务/缺陷状态或 Harness v2 验证索引。

所有宿主运行固定上游 `49c29032e18df784f1a75123d90647bc8f74cedb`，使用临时 MySQL/Redis、合成账号和 loopback 服务。测试入口为 `python3 experiments/jeecg-backend/host/probe.py`；每个 CI job 从全新依赖及合成种子重建，不共享上次运行数据。失败没有按成功回执覆盖。

## 1. 原始失败

WCP SHA：`44f7b97cf69377184b8a72ff44d590418453ba8b`。
[CI 47192759993 / job 144562463900](https://github.com/ripotala2024/wcp-service/actions/runs/47192759993/job/144562463900)。最终状态 FAIL。

```text
2026-12-03T20:14:56.4676212Z WCP-HOST SERVER_STARTED
2026-12-03T20:14:56.7887547Z WCP-HOST CAPTCHA_CHALLENGE PASS
2026-12-03T20:14:57.3467708Z WCP-HOST LOGIN_wcp_probe_a PASS HTTP 200 code 200
2026-12-03T20:14:57.5303383Z WCP-HOST LOGIN_wcp_probe_b PASS HTTP 200 code 200
2026-12-03T20:14:57.7183028Z WCP-HOST LOGIN_wcp_probe_hq PASS HTTP 200 code 200
2026-12-03T20:14:58.0106623Z AssertionError: A_READ_OWN HTTP 200
```

失败来自本企业读取的业务断言；HTTP 200 本身不能说明业务成功。该旧脚本未保存响应体细节，不补造原始响应。

## 2. 请求头修正后：原读取通过，暴露拒绝协议问题

WCP SHA：`22d4da6d252c5e15df2dfe7340549aee3a73647f`。
[CI 47206060547 / job 144610421026](https://github.com/ripotala2024/wcp-service/actions/runs/47206060547/job/144610421026)。最终状态 FAIL。

```text
2026-12-03T21:26:48.0382001Z WCP-HOST A_READ_OWN PASS {"amount": "100.00000000", "body_type": "dict", "http": 200, "keys": ["amount"], "message_markers": []}
2026-12-03T21:26:48.0808136Z WCP-HOST B_READ_OWN PASS {"amount": "300.00000000", "body_type": "dict", "http": 200, "keys": ["amount"], "message_markers": []}
2026-12-03T21:26:48.0898299Z WCP-HOST NO_TOKEN PASS {"body_type": "dict", "code": 401, "http": 401, "keys": ["code", "success", "result", "message"], "message_markers": ["token"], "success": false}
2026-12-03T21:26:48.2539222Z AssertionError: MISSING_TENANT {"body_type": "dict", "code": 500, "http": 200, "keys": ["code", "success", "result", "message"], "message_markers": ["WCP denied", "FORBIDDEN"], "success": false}
```

完整报告解释此处属于拒绝协议映射问题。该结果不是越权数据读取成功，也不是通过的拒绝测试；一般性错误 500 不被纳入 401/403 成功条件。

## 3. 局部错误映射修正后的真实回放

WCP SHA：`e4f70006bd61acf2390ee640586fa8595e07d4dc`。
[CI 47206944146 / job 144613614751](https://github.com/ripotala2024/wcp-service/actions/runs/47206944146/job/144613614751)。最终状态 PASS；构建、依赖启动、宿主启动、HTTP 测试和清理步骤均为 success。该次 Python 探针与前一版本相同，第二次修正只改变 Java 控制器异常映射。

```text
2026-12-03T21:31:39.1072718Z WCP-HOST SERVER_STARTED
2026-12-03T21:31:39.5629987Z WCP-HOST CAPTCHA_CHALLENGE PASS
2026-12-03T21:31:40.1429129Z WCP-HOST LOGIN_wcp_probe_a PASS HTTP 200 code 200
2026-12-03T21:31:40.3136714Z WCP-HOST LOGIN_wcp_probe_b PASS HTTP 200 code 200
2026-12-03T21:31:40.4785890Z WCP-HOST LOGIN_wcp_probe_hq PASS HTTP 200 code 200
2026-12-03T21:31:40.7663072Z WCP-HOST A_READ_OWN PASS {"amount": "100.00000000", "body_type": "dict", "http": 200, "keys": ["amount"], "message_markers": []}
2026-12-03T21:31:40.8269062Z WCP-HOST B_READ_OWN PASS {"amount": "300.00000000", "body_type": "dict", "http": 200, "keys": ["amount"], "message_markers": []}
2026-12-03T21:31:40.8399067Z WCP-HOST NO_TOKEN PASS {"body_type": "dict", "code": 401, "http": 401, "keys": ["code", "success", "result", "message"], "message_markers": ["token"], "success": false}
2026-12-03T21:31:40.8953123Z WCP-HOST MISSING_TENANT PASS {"body_type": "dict", "code": 403, "http": 403, "keys": ["code", "success", "error"], "message_markers": [], "success": false}
2026-12-03T21:31:40.9129918Z WCP-HOST LEGACY_HEADER_NOT_CANONICAL PASS {"body_type": "dict", "code": 403, "http": 403, "keys": ["code", "success", "error"], "message_markers": [], "success": false}
2026-12-03T21:31:40.9663780Z WCP-HOST FOREIGN_TENANT PASS {"body_type": "dict", "code": 401, "http": 401, "keys": ["code", "success", "result", "message"], "message_markers": ["\u79df\u6237"], "success": false}
2026-12-03T21:31:40.9939454Z WCP-HOST FOREIGN_PROJECT_ID PASS {"body_type": "dict", "code": 403, "http": 403, "keys": ["code", "success", "error"], "message_markers": [], "success": false}
2026-12-03T21:31:41.0143540Z WCP-HOST UNGRANTED_SAME_TENANT PASS {"body_type": "dict", "code": 403, "http": 403, "keys": ["code", "success", "error"], "message_markers": [], "success": false}
2026-12-03T21:31:41.0526118Z WCP-HOST BODY_TENANT_TAMPER PASS {"body_type": "dict", "code": 403, "http": 403, "keys": ["code", "success", "error"], "message_markers": [], "success": false}
2026-12-03T21:31:41.0758852Z WCP-HOST VIEWER_CANNOT_WRITE PASS {"body_type": "dict", "code": 403, "http": 403, "keys": ["code", "success", "error"], "message_markers": [], "success": false}
2026-12-03T21:31:41.0978689Z WCP-HOST DENIED_A_WRITE_NO_EFFECT PASS {"amount": "100.00000000", "body_type": "dict", "http": 200, "keys": ["amount"], "message_markers": []}
2026-12-03T21:31:41.1192786Z WCP-HOST DENIED_B_WRITE_NO_EFFECT PASS {"amount": "300.00000000", "body_type": "dict", "http": 200, "keys": ["amount"], "message_markers": []}
2026-12-03T21:31:41.1433794Z WCP-HOST AUTHENTICATED_WRITE PASS {"body_type": "dict", "http": 200, "keys": ["ok"], "message_markers": []}
2026-12-03T21:31:41.1583673Z WCP-HOST PERSISTED_READ PASS {"amount": "123.45600000", "body_type": "dict", "http": 200, "keys": ["amount"], "message_markers": []}
2026-12-03T21:31:41.2010538Z WCP-HOST HQ_EXPLICIT_A PASS {"amount": "123.45600000", "body_type": "dict", "http": 200, "keys": ["amount"], "message_markers": []}
2026-12-03T21:31:41.2183052Z WCP-HOST HQ_EXPLICIT_B PASS {"amount": "300.00000000", "body_type": "dict", "http": 200, "keys": ["amount"], "message_markers": []}
2026-12-03T21:31:41.2324394Z WCP-HOST HQ_NOT_UNIVERSAL PASS {"body_type": "dict", "code": 403, "http": 403, "keys": ["code", "success", "error"], "message_markers": [], "success": false}
2026-12-03T21:31:41.2541751Z WCP-HOST HQ_READ_ONLY PASS {"body_type": "dict", "code": 403, "http": 403, "keys": ["code", "success", "error"], "message_markers": [], "success": false}
2026-12-03T21:31:41.2694378Z WCP-HOST DENIED_HQ_WRITE_NO_EFFECT PASS {"amount": "300.00000000", "body_type": "dict", "http": 200, "keys": ["amount"], "message_markers": []}
2026-12-03T21:31:41.4364418Z WCP-HOST OBS NATIVE_SHIRO_EDIT_A 200 True
2026-12-03T21:31:41.4371340Z WCP-HOST EDGE_DENY_/jmreport/list PASS HTTP 403
2026-12-03T21:31:41.4394296Z WCP-HOST EDGE_DENY_/online/cgform/head/list PASS HTTP 403
2026-12-03T21:31:41.4420650Z WCP-HOST EDGE_DENY_/airag/app/list PASS HTTP 403
2026-12-03T21:31:41.4440868Z WCP-HOST EDGE_DENY_/jimubi/view PASS HTTP 403
2026-12-03T21:31:41.4442247Z WCP-HOST EDGE_DENY_/sys/user/register PASS HTTP 403
2026-12-03T21:31:41.4462399Z WCP-HOST EDGE_DENY_/openapi/call/example PASS HTTP 403
2026-12-03T21:31:41.4475219Z WCP-HOST EDGE_DENY_/druid/index.html PASS HTTP 403
2026-12-03T21:31:41.4492226Z WCP-HOST EDGE_DENY_/actuator/env PASS HTTP 403
2026-12-03T21:31:41.4502556Z WCP-HOST TOTAL 31 positive and negative fixture assertions; not full production authorization
2026-12-03T21:31:41.8485647Z wcp-host-mysql
2026-12-03T21:31:41.8519240Z wcp-host-redis
```

`OBS NATIVE_SHIRO_EDIT_A` 不属于通过断言。最后两行为清理步骤删除容器的输出，不是完整残留进程审计。HTTP 与合成数据试验不覆盖实际 React 浏览器、三阶段造价计算、角色管理 UI、迁移、许可及生产安全，不能据此关闭这些门禁。
