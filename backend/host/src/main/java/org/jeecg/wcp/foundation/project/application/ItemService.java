package org.jeecg.wcp.foundation.project.application;

import java.util.List;
import java.util.UUID;
import org.jeecg.wcp.foundation.project.domain.SectionItem;
import org.jeecg.wcp.foundation.standards.application.QuotaCatalog;
import org.jeecg.wcp.foundation.standards.application.ConfigurationCatalog;
import org.jeecg.wcp.foundation.standards.application.ReferenceCatalog;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Profile("wcp-foundation")
public class ItemService {
    private final ProjectAccess access;
    private final SectionStore sections;
    private final ItemStore store;
    private final QuotaCatalog quotas;
    private final ConfigurationCatalog configurations;
    private final ReferenceCatalog references;
    private final SectionEditLeaseStore leases;
    public ItemService(ProjectAccess access,SectionStore sections,ItemStore store,QuotaCatalog quotas,ConfigurationCatalog configurations,ReferenceCatalog references,SectionEditLeaseStore leases) {
        this.access=access; this.sections=sections; this.store=store; this.quotas=quotas; this.configurations=configurations; this.references=references; this.leases=leases;
    }
    @Transactional(readOnly=true)
    public List<?> quotas(String tenant,String config,String query) {
        var scope=access.require(tenant,false); key(config);
        if(query==null||query.length()>100||query.codePoints().anyMatch(Character::isISOControl)) throw invalid();
        if("REF-COASTAL-BUDGET-01".equals(config)) {
            if(!references.available(scope.tenant())) throw unavailable();
            return references.list(scope.tenant(),query);
        }
        checkConfig(config); return quotas.list(config,query);
    }
    @Transactional(readOnly=true)
    public Object quota(String tenant,String config,String quota) {
        var scope=access.require(tenant,false); key(config); key(quota);
        if("REF-COASTAL-BUDGET-01".equals(config)) return references.find(scope.tenant(),quota).orElseThrow(ItemService::unavailable);
        checkConfig(config);
        return quotas.find(config,quota).orElseThrow(ItemService::unavailable);
    }
    @Transactional(readOnly=true)
    public List<SectionItem> items(String tenant,String sectionId) {
        var scope=access.require(tenant,false); sectionId=id(sectionId);
        if(sections.find(scope.tenant(),scope.user(),sectionId).isEmpty()) throw denied();
        return store.list(scope.tenant(),scope.user(),sectionId);
    }
    @Transactional
    public ItemStore.Adoption adopt(String tenant,String sectionId,String command,String revision,String quota,SectionEditLeaseStore.Proof proof) {
        var scope=access.require(tenant,true);
        sectionId=id(sectionId); key(quota);
        if(command==null||!command.matches("[A-Za-z0-9_-]{1,80}")||
            revision==null||!revision.matches("0|[1-9][0-9]{0,17}")) throw invalid();
        var locked=store.lock(scope.tenant(),scope.user(),sectionId);
        var prior=store.replay(scope.tenant(),scope.user(),sectionId,command,revision,quota);
        if(prior.isPresent()) return prior.get();
        // A receipt replay is read-only; every new mutation requires the current lease.
        leases.requireCurrent(scope,sectionId,proof);
        if(!locked.revision().equals(revision)) throw new ProjectFailure(ProjectFailure.Kind.REVISION_CONFLICT);
        checkConfig(locked.configurationId());
        if(quotas.find(locked.configurationId(),quota).isEmpty()) throw unavailable();
        return store.adopt(scope.tenant(),scope.user(),sectionId,command,revision,locked.configurationId(),quota);
    }
    private void checkConfig(String config) {
        key(config);
        var c=configurations.find(config).orElseThrow(ItemService::unavailable);
        if(!c.adoptionAllowed()||!"SYNTHETIC".equals(c.evidenceKind())) throw unavailable();
    }
    private static void key(String s) { if(s==null||!s.matches("[A-Za-z0-9_.-]{1,80}")) throw invalid(); }
    private static String id(String s) {
        try { if(s==null||!UUID.fromString(s).toString().equals(s)) throw invalid(); return s; }
        catch(IllegalArgumentException e) { throw invalid(); }
    }
    private static ProjectFailure invalid(){return new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT);}
    private static ProjectFailure denied(){return new ProjectFailure(ProjectFailure.Kind.FORBIDDEN);}
    private static ProjectFailure unavailable(){return new ProjectFailure(ProjectFailure.Kind.CONFIGURATION_UNAVAILABLE);}
}
