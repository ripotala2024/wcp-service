package org.jeecg.wcp.foundation.project.application;

import java.util.List;
import java.util.Optional;
import org.jeecg.wcp.foundation.project.domain.Section;

public interface SectionStore {
    void lockAuthorizedBudgetProject(int tenant,String user,String projectId);
    Optional<Section> replay(int tenant,String user,String projectId,String commandId,String name,String configurationId);
    Section create(int tenant,String user,String projectId,String commandId,String name,String configurationId);
    Optional<Section> find(int tenant,String user,String sectionId);
    List<Section> list(int tenant,String user,String projectId);
}
