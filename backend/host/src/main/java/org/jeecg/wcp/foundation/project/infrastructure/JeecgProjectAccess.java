package org.jeecg.wcp.foundation.project.infrastructure;

import org.apache.shiro.SecurityUtils;
import org.jeecg.common.config.TenantContext;
import org.jeecg.common.system.vo.LoginUser;
import org.jeecg.wcp.foundation.project.application.ProjectAccess;
import org.jeecg.wcp.foundation.project.application.ProjectFailure;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
@Profile("wcp-foundation")
public final class JeecgProjectAccess implements ProjectAccess {
    private final JdbcTemplate db;
    public JeecgProjectAccess(JdbcTemplate db) { this.db=db; }

    @Override public Scope require(String selectedTenant, boolean create) {
        var subject=SecurityUtils.getSubject();
        if (!subject.isAuthenticated() || !(subject.getPrincipal() instanceof LoginUser user))
            throw new ProjectFailure(ProjectFailure.Kind.UNAUTHENTICATED);
        if (selectedTenant==null || !selectedTenant.matches("[1-9][0-9]{0,8}")
                || !selectedTenant.equals(TenantContext.getTenant())) throw denied();
        int tenant=Integer.parseInt(selectedTenant);
        Integer member=db.queryForObject("""
            SELECT COUNT(*) FROM sys_user_tenant ut
              JOIN sys_tenant t ON t.id=ut.tenant_id JOIN sys_user u ON u.id=ut.user_id
             WHERE ut.user_id=? AND ut.tenant_id=? AND ut.status='1'
               AND t.status=1 AND t.del_flag=0 AND u.status=1 AND u.del_flag=0
               AND (t.begin_date IS NULL OR t.begin_date<=NOW())
               AND (t.end_date IS NULL OR t.end_date>=NOW())
            """,Integer.class,user.getId(),tenant);
        if (!Integer.valueOf(1).equals(member)) throw denied();
        // Explicit tenant-scoped role query; no platform-admin bypass, no cached global role grant.
        String permission=create?"wcp:project:create":"wcp:project:read";
        Integer allowed=db.queryForObject("""
            SELECT COUNT(*) FROM sys_user_role ur
              JOIN sys_role r ON r.id=ur.role_id AND r.tenant_id=ur.tenant_id
              JOIN sys_role_permission rp ON rp.role_id=r.id
              JOIN sys_permission p ON p.id=rp.permission_id
             WHERE ur.user_id=? AND ur.tenant_id=? AND p.perms=? AND p.del_flag=0 AND p.status='1'
            """,Integer.class,user.getId(),tenant,permission);
        if (allowed==null || allowed<1) throw denied();
        return new Scope(tenant,user.getId());
    }
    private ProjectFailure denied() { return new ProjectFailure(ProjectFailure.Kind.FORBIDDEN); }
}
