from common import *
print("WCP-MYSQL SERVER",out("SELECT VERSION(),@@version_comment,@@innodb_buffer_pool_size"),flush=True)
core=10
fee_count=30
runs=3
terms=5000
cols=[f"f{i:02}" for i in range(1,core+1)]
coredefs=",".join(c+" DECIMAL(24,8) NOT NULL" for c in cols)
run("CREATE TABLE bench_term(run_id INT NOT NULL,term_id INT NOT NULL,PRIMARY KEY(run_id,term_id)) ENGINE=InnoDB; CREATE TABLE bench_fee(fee_no INT PRIMARY KEY) ENGINE=InnoDB; CREATE TABLE bench_long(tenant_id BIGINT NOT NULL,run_id INT NOT NULL,term_id INT NOT NULL,fee_no INT NOT NULL,amount DECIMAL(24,8) NOT NULL,PRIMARY KEY(tenant_id,run_id,term_id,fee_no)) ENGINE=InnoDB; CREATE TABLE bench_core(tenant_id BIGINT NOT NULL,run_id INT NOT NULL,term_id INT NOT NULL,"+coredefs+",PRIMARY KEY(tenant_id,run_id,term_id)) ENGINE=InnoDB; CREATE TABLE bench_ext LIKE bench_long;")
run("SET SESSION cte_max_recursion_depth=6000; INSERT INTO bench_term WITH RECURSIVE n AS (SELECT 1 AS v UNION ALL SELECT v+1 FROM n WHERE v<5000),r AS (SELECT 1 AS v UNION ALL SELECT 2 UNION ALL SELECT 3) SELECT r.v,n.v FROM r CROSS JOIN n; INSERT INTO bench_fee WITH RECURSIVE n AS(SELECT 1 AS v UNION ALL SELECT v+1 FROM n WHERE v<30) SELECT v FROM n")
def measured(sql):
    result=out("SET @t=NOW(6); "+sql.rstrip(";")+"; SELECT TIMESTAMPDIFF(MICROSECOND,@t,NOW(6));").splitlines()
    return float(result[-1])/1000,result[:-1]
long_insert="START TRANSACTION; INSERT INTO bench_long SELECT 1,t.run_id,t.term_id,f.fee_no,t.term_id*0.0137+f.fee_no*0.1723+t.run_id*0.01 FROM bench_term t CROSS JOIN bench_fee f ORDER BY t.run_id,t.term_id,f.fee_no; COMMIT"
core_insert="INSERT INTO bench_core SELECT 1,t.run_id,t.term_id,"+",".join(f"t.term_id*0.0137+{i}*0.1723+t.run_id*0.01" for i in range(1,core+1))+" FROM bench_term t ORDER BY t.run_id,t.term_id"
ext_insert="INSERT INTO bench_ext SELECT 1,t.run_id,t.term_id,f.fee_no,t.term_id*0.0137+f.fee_no*0.1723+t.run_id*0.01 FROM bench_term t CROSS JOIN bench_fee f WHERE f.fee_no>10 ORDER BY t.run_id,t.term_id,f.fee_no"
print("WCP-MYSQL BENCH INSERT_LONG_MS",measured(long_insert)[0],flush=True)
print("WCP-MYSQL BENCH INSERT_HYBRID_MS",measured("START TRANSACTION; "+core_insert+"; "+ext_insert+"; COMMIT")[0],flush=True)
check("LONG-ROWCOUNT",lambda:equal("SELECT COUNT(*) FROM bench_long",450000))
check("HYBRID-CORE-ROWCOUNT",lambda:equal("SELECT COUNT(*) FROM bench_core",15000))
check("HYBRID-EXT-ROWCOUNT",lambda:equal("SELECT COUNT(*) FROM bench_ext",300000))
ql="SELECT fee_no,SUM(amount) FROM bench_long WHERE tenant_id=1 AND run_id=2 GROUP BY fee_no ORDER BY fee_no"
# Identical per-fee grouped results; no independent duplicate amount fact.
qh="SELECT fee_no,total FROM ("+" UNION ALL ".join([f"SELECT {i} AS fee_no,SUM({c}) AS total FROM bench_core WHERE tenant_id=1 AND run_id=2" for i,c in enumerate(cols,1)]+["SELECT fee_no,SUM(amount) AS total FROM bench_ext WHERE tenant_id=1 AND run_id=2 GROUP BY fee_no"])+") x ORDER BY fee_no"
def compare(a,b):
    x=out(a); y=out(b)
    def normalize(z):
        return [(int(l.split("\t")[0]),Decimal(l.split("\t")[1])) for l in z.splitlines()]
    if normalize(x)!=normalize(y):raise AssertionError("different fee totals")
    return str(len(x.splitlines()))+" exact decimal aggregates"
check("ALL-30-FEES-EXACT",lambda:compare(ql,qh))
def compare_term():
    a=Decimal(out("SELECT SUM(amount) FROM bench_long WHERE tenant_id=1 AND run_id=2 AND term_id=2500"))
    b=Decimal(out("SELECT "+"+".join(cols)+"+(SELECT SUM(amount) FROM bench_ext WHERE tenant_id=1 AND run_id=2 AND term_id=2500) FROM bench_core WHERE tenant_id=1 AND run_id=2 AND term_id=2500"))
    if a!=b:raise AssertionError(str(a)+" != "+str(b))
    return str(a)
check("SINGLE-TERM-EXACT",compare_term)
check("CORE-AGGREGATE-EXACT",lambda:equal("SELECT (SELECT SUM(amount) FROM bench_long WHERE tenant_id=1 AND run_id=2 AND fee_no=1)=(SELECT SUM(f01) FROM bench_core WHERE tenant_id=1 AND run_id=2)",1))
for name,query in [("CORE_LONG","SELECT SUM(amount) FROM bench_long WHERE tenant_id=1 AND run_id=2 AND fee_no=1"),("CORE_HYBRID","SELECT SUM(f01) FROM bench_core WHERE tenant_id=1 AND run_id=2"),("ALL_LONG",ql),("ALL_HYBRID",qh)]:
    measured(query)
    times=[measured(query)[0] for _ in range(5)]
    print("WCP-MYSQL BENCH "+name+"_MEDIAN_MS",statistics.median(times),"samples="+",".join(map(str,times)),flush=True)
run("ANALYZE TABLE bench_long,bench_core,bench_ext")
for l in out("SET SESSION information_schema_stats_expiry=0; SELECT TABLE_NAME,TABLE_ROWS,DATA_LENGTH,INDEX_LENGTH FROM information_schema.TABLES WHERE TABLE_SCHEMA='wcp_probe' AND TABLE_NAME IN ('bench_long','bench_core','bench_ext') ORDER BY TABLE_NAME").splitlines():
    print("WCP-MYSQL BENCH SIZE_ESTIMATE",l,flush=True)
for name,q in [("LONG",ql),("HYBRID",qh)]:
    print("WCP-MYSQL BENCH EXPLAIN_"+name,out("EXPLAIN "+q).replace("\n"," | "),flush=True)
done()
