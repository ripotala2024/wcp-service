package org.jeecg.wcp.foundation.project.application;

import java.util.List;
import java.util.UUID;
import org.jeecg.wcp.foundation.project.domain.Project;
import org.jeecg.wcp.foundation.project.domain.Section;
import org.jeecg.wcp.foundation.standards.application.ConfigurationCatalog;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Profile("wcp-foundation")
public class SectionService {
    private final ProjectAccess access;
    private final SectionStore store;
    private final ConfigurationCatalog catalog;
    public SectionService(ProjectAccess access,SectionStore store,ConfigurationCatalog catalog) {
        this.access=access; this.store=store; this.catalog=catalog;
    }
    @Transactional(readOnly=true)
    public ProjectAccess.Scope session(String tenant) { return access.require(tenant,false); }
    @Transactional(readOnly=true)
    public List<ConfigurationCatalog.Configuration> configurations(String tenant) {
        access.require(tenant,false);
        return catalog.list();
    }
    @Transactional(readOnly=true)
    public List<Section> list(String tenant,String projectId) {
        var scope=access.require(tenant,false);
        return store.list(scope.tenant(),scope.user(),id(projectId));
    }
    @Transactional(readOnly=true)
    public Section get(String tenant,String sectionId) {
        var scope=access.require(tenant,false);
        return store.find(scope.tenant(),scope.user(),id(sectionId)).orElseThrow(SectionService::denied);
    }
    @Transactional
    public Section create(String tenant,String projectId,String commandId,String name,String configurationId) {
        var scope=access.require(tenant,true);
        projectId=id(projectId);
        if (commandId==null || !commandId.matches("[A-Za-z0-9_-]{1,80}") ||
            configurationId==null || !configurationId.matches("[A-Za-z0-9_.-]{1,80}")) throw invalid();
        try { name=Project.validatedName(name); } catch (IllegalArgumentException e) { throw invalid(); }
        store.lockAuthorizedBudgetProject(scope.tenant(),scope.user(),projectId);
        var existing=store.replay(scope.tenant(),scope.user(),projectId,commandId,name,configurationId);
        if (existing.isPresent()) return existing.get();
        var config=catalog.find(configurationId).orElseThrow(SectionService::unavailable);
        if (!config.adoptionAllowed() || !"SYNTHETIC".equals(config.evidenceKind()) ||
            !"COASTAL".equals(config.professional()) || !"BUDGET".equals(config.stage())) throw unavailable();
        return store.create(scope.tenant(),scope.user(),projectId,commandId,name,configurationId);
    }
    private static String id(String value) {
        try {
            if (value==null || !UUID.fromString(value).toString().equals(value)) throw invalid();
            return value;
        } catch (IllegalArgumentException e) { throw invalid(); }
    }
    private static ProjectFailure invalid() { return new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT); }
    private static ProjectFailure denied() { return new ProjectFailure(ProjectFailure.Kind.FORBIDDEN); }
    private static ProjectFailure unavailable() { return new ProjectFailure(ProjectFailure.Kind.CONFIGURATION_UNAVAILABLE); }
}
