# Independent expression engine PoC (not production code)

Two isolated GitHub Actions matrix jobs, JDK 21, EvalEx 3.7.0 and QLExpress 4.1.3 (pinned Maven Central releases). Run locally from this directory:
```bash
engine=evalex # or qlexpress
mvn -B -ntp -f "$engine/pom.xml" org.apache.maven.plugins:maven-dependency-plugin:3.8.1:build-classpath -Dmdep.outputFile=/tmp/wcp-expression-cp
cp="$(cat /tmp/wcp-expression-cp)"
mkdir -p /tmp/wcp-expression-classes
javac -cp "$cp" -d /tmp/wcp-expression-classes Probe.java "$engine/Adapter.java"
java -cp "/tmp/wcp-expression-classes:$cp" Probe "$engine"
```
Coastal source expressions: wcp-docs@d2907c85d33b3b1f7455d9147fb34bcc1fcce0bc:发布数据/标准规则-v0/费用项.csv (17 nonempty expressions). All values fabricated. Arithmetic only: fee code bindings, BaseNumType, rounding steps, dependencies, percent normalization and applicable rules require expert verification. E.g. raw profit/tax expressions give their base, not their final fee. No customer data, full standard library or original program copied. The guard is an illustrative rejection check, NOT a secure sandbox. Microbenchmark is indicative and runner-dependent, not throughput certification. Branch-only experiment; no change to main or approval.

CI: matrix jobs run independently on a push to the experiment branch.

## Reassessment (2026-12-03)
Pin EvalEx 3.8.0 and QLExpress 4.1.4. Enable compiled-expression cache on QLExpress, previously off; compare two independent runner timings only as indicative observations, not JMH or production throughput. Additional QLExpress API probes: trace, variable and assignment extraction, operator whitelist, native field/method isolation, typed branch, exact decimal division rounded at explicit domain step. No actual customer data. Do not interpret individual rejection tests as production sandbox certification.
