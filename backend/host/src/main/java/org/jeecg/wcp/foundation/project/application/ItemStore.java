package org.jeecg.wcp.foundation.project.application;

import java.util.List;
import java.util.Optional;
import org.jeecg.wcp.foundation.project.domain.SectionItem;

public interface ItemStore {
    int MAX_ITEMS=100;
    record LockedSection(String configurationId,String revision) {}
    record Adoption(String itemId,String sectionId,String configurationId,String quotaId,String inputRevision) {}
    LockedSection lock(int tenant,String user,String sectionId);
    List<SectionItem> list(int tenant,String user,String sectionId);
    List<SectionItem> listForCalculation(int tenant,String user,String sectionId);
    Optional<Adoption> replay(int tenant,String user,String sectionId,String commandId,String revision,String quotaId);
    Adoption adopt(int tenant,String user,String sectionId,String commandId,String revision,String config,String quotaId);
}
