package org.jeecg.wcp.foundation.project.application;

import java.util.List;
import org.jeecg.wcp.foundation.project.domain.Project;

/** Module-owned persistence port. No unscoped project operations. */
public interface ProjectStore {
    List<Project> list(int tenant, String user);
    Project create(int tenant, String user, String commandId, String name);
}
