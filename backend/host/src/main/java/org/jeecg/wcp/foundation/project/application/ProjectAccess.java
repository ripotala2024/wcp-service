package org.jeecg.wcp.foundation.project.application;

/** Resolves server-verified subject and tenant, not client authority. */
public interface ProjectAccess {
    record Scope(int tenant, String user) {}
    Scope require(String selectedTenant, boolean create);
}
