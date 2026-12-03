import os, subprocess, re, time, statistics
from decimal import Decimal
ROOT=os.environ["WCP_MYSQL_PASSWORD"]
APP=os.environ["WCP_APP_PASSWORD"]
pass_count=0
fail_count=0
def mysql(sql, user="root", allow_error=False):
    pw=ROOT if user=="root" else APP
    p=subprocess.run(["docker","exec","-i","-e","MYSQL_PWD="+pw,"wcp-mysql","mysql","--user="+user,"--database=wcp_probe","--batch","--raw","--skip-column-names","--default-character-set=utf8mb4"], input="SET SESSION sql_mode='STRICT_ALL_TABLES,NO_ENGINE_SUBSTITUTION';\n"+sql+"\n", text=True, capture_output=True,timeout=90)
    if not allow_error and p.returncode: raise RuntimeError(p.stderr.strip())
    return p
def out(sql,user="root"):
    return mysql(sql,user).stdout.strip()
def run(sql,user="root"):
    mysql(sql,user)
def check(name,fn):
    global pass_count,fail_count
    try:
        result=fn()
        if result is False: raise AssertionError("assertion false")
        pass_count+=1
        print("WCP-MYSQL",name,"PASS",str(result if result is not None else ""),flush=True)
    except Exception as e:
        fail_count+=1
        print("WCP-MYSQL",name,"FAIL",str(e),flush=True)
def equal(sql,expected,user="root"):
    actual=out(sql,user)
    if actual!=str(expected): raise AssertionError("expected "+str(expected)+" actual "+actual)
    return actual
def reject(sql,code,user="root"):
    p=mysql(sql,user,True)
    if p.returncode==0 or not re.search(r"ERROR "+str(code)+r"\b",p.stderr): raise AssertionError("expected MySQL "+str(code)+" got "+p.stderr.strip())
    return "MySQL "+str(code)
def done():
    print("WCP-MYSQL TOTAL passed="+str(pass_count)+" failed="+str(fail_count),flush=True)
    if fail_count: raise SystemExit(1)
