package org.jeecg.config.mybatis;
import java.sql.*;
import java.util.List;
import org.apache.ibatis.annotations.*;
import org.apache.ibatis.datasource.pooled.PooledDataSource;
import org.apache.ibatis.mapping.Environment;
import org.apache.ibatis.session.SqlSession;
import org.apache.ibatis.session.SqlSessionFactory;
import org.apache.ibatis.transaction.jdbc.JdbcTransactionFactory;
import com.baomidou.mybatisplus.core.MybatisConfiguration;
import com.baomidou.mybatisplus.core.MybatisSqlSessionFactoryBuilder;
import org.jeecg.common.config.TenantContext;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class WcpTenantProbeTest {
  interface Mapper {
    @Select("SELECT id FROM wcp_project ORDER BY id") List<Long> list();
    @Select("SELECT id FROM wcp_project WHERE id=#{id}") List<Long> byId(@Param("id") long id);
    @Update("UPDATE wcp_project SET amount=999 WHERE id=#{id}") int update(@Param("id") long id);
    @Select("SELECT p.id FROM wcp_project p JOIN wcp_detail d ON d.project_id=p.id ORDER BY p.id") List<Long> join();
    @Insert("INSERT INTO wcp_project(id,amount) VALUES(#{id},100)") int insert(@Param("id") long id);
    @Insert("INSERT INTO wcp_project(id,tenant_id,amount) VALUES(#{id},#{tenant},100)") int explicitInsert(@Param("id") long id,@Param("tenant") long tenant);
  }
  private Connection jdbc() throws SQLException {return DriverManager.getConnection(System.getenv("WCP_JDBC_URL"),"wcp_app",System.getenv("WCP_APP_PASSWORD"));}
  private SqlSessionFactory factory(){
    var ds=new PooledDataSource("com.mysql.cj.jdbc.Driver",System.getenv("WCP_JDBC_URL"),"wcp_app",System.getenv("WCP_APP_PASSWORD"));
    var c=new MybatisConfiguration(new Environment("wcp",new JdbcTransactionFactory(),ds));
    c.addInterceptor(new MybatisPlusSaasConfig().mybatisPlusInterceptor());
    c.addMapper(Mapper.class);
    return new MybatisSqlSessionFactoryBuilder().build(c);
  }
  private interface Work<T>{T run(Mapper m);}
  private <T>T as(SqlSessionFactory f,String tenant,Work<T> op){
    if(tenant==null)TenantContext.clear();else TenantContext.setTenant(tenant);
    try(SqlSession s=f.openSession(true)){return op.run(s.getMapper(Mapper.class));}
    finally{TenantContext.clear();}
  }
  private void mark(String n,Object x){System.out.println("WCP-JEECG "+n+" "+x);}
  @Test void exactUpstreamInterceptor() throws Exception {
    try(Connection c=jdbc();Statement s=c.createStatement()){
      s.execute("CREATE TABLE wcp_project(id BIGINT PRIMARY KEY,tenant_id BIGINT NOT NULL,amount DECIMAL(24,8))");
      s.execute("CREATE TABLE wcp_detail(id BIGINT PRIMARY KEY,tenant_id BIGINT NOT NULL,project_id BIGINT NOT NULL)");
      s.execute("INSERT INTO wcp_project VALUES(10,1,100),(20,2,200),(30,0,0)");
      s.execute("INSERT INTO wcp_detail VALUES(1,1,10),(2,2,20),(3,2,10)");
    }
    SqlSessionFactory f=factory();
    mark("DEFAULT_SYSTEM_TENANT",MybatisPlusSaasConfig.OPEN_SYSTEM_TENANT_CONTROL);
    var unregistered=as(f,"1",Mapper::list);assertEquals(List.of(10L,20L,30L),unregistered);mark("UNREGISTERED_NEGATIVE_CONTROL",unregistered);
    MybatisPlusSaasConfig.TENANT_TABLE.add("wcp_project");
    MybatisPlusSaasConfig.TENANT_TABLE.add("wcp_detail");
    try{
      assertEquals(List.of(10L),as(f,"1",Mapper::list));mark("REGISTERED_READ_A","PASS");
      assertEquals(List.of(20L),as(f,"2",Mapper::list));mark("REGISTERED_READ_B","PASS");
      assertEquals(List.of(),as(f,"1",m->m.byId(20)));mark("FOREIGN_ID_READ","PASS");
      assertEquals(0,as(f,"1",m->m.update(20)).intValue());mark("FOREIGN_ID_UPDATE","PASS");
      assertEquals(List.of(10L),as(f,"1",Mapper::join));mark("CUSTOM_SQL_JOIN","PASS");
      assertEquals(1,as(f,"1",m->m.insert(11)).intValue());assertEquals(List.of(10L,11L),as(f,"1",Mapper::list));mark("AUTO_TENANT_INSERT","PASS");
      var noContext=as(f,null,Mapper::list);assertEquals(List.of(30L),noContext);mark("MISSING_CONTEXT_NEGATIVE_CONTROL",noContext);
      try{int rows=as(f,"1",m->m.explicitInsert(21,2));mark("EXPLICIT_FOREIGN_TENANT_INSERT_OBSERVATION",rows);}
      catch(Exception e){mark("EXPLICIT_FOREIGN_TENANT_INSERT_REJECTED",e.getClass().getSimpleName());}
      try(Connection c=jdbc();Statement s=c.createStatement();ResultSet r=s.executeQuery("SELECT COUNT(*) FROM wcp_project WHERE tenant_id=2")){
        r.next();mark("RAW_JDBC_OTHER_TENANT_ROWS",r.getLong(1));
      }
      assertEquals(List.of(10L,11L),as(f,"1",Mapper::list));mark("CONTEXT_SWITCH","PASS");
      mark("TOTAL","7 positive assertions groups; 3 deliberate negative controls and explicit foreign insert observation; NOT security acceptance");
    } finally {MybatisPlusSaasConfig.TENANT_TABLE.remove("wcp_project");MybatisPlusSaasConfig.TENANT_TABLE.remove("wcp_detail");TenantContext.clear();}
  }
}
