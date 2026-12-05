package org.jeecg.wcp.foundation.project.application;

import java.util.List;
import org.jeecg.wcp.foundation.project.domain.Project;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Profile("wcp-foundation")
public class ProjectService {
    private final ProjectAccess access;
    private final ProjectStore store;
    public ProjectService(ProjectAccess access, ProjectStore store) { this.access=access; this.store=store; }

    @Transactional(readOnly=true)
    public List<Project> list(String selectedTenant) {
        var scope=access.require(selectedTenant,false);
        return store.list(scope.tenant(),scope.user());
    }

    @Transactional
    public Project create(String selectedTenant,String commandId,String name) {
        var scope=access.require(selectedTenant,true);
        if (commandId==null || !commandId.matches("[A-Za-z0-9_-]{1,80}"))
            throw new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT);
        try { name=Project.validatedName(name); }
        catch (IllegalArgumentException e) { throw new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT); }
        return store.create(scope.tenant(),scope.user(),commandId,name);
    }
}
