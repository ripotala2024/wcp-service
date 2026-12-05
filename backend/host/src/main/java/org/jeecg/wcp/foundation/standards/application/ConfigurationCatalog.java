package org.jeecg.wcp.foundation.standards.application;

import java.util.List;
import java.util.Optional;

/** Read-only development catalog port. Exact version identities, never latest. */
public interface ConfigurationCatalog {
    record Configuration(String id,String profileCode,String revisionCode,String professional,String stage,
                         String evidenceKind,boolean adoptionAllowed,boolean calculationAllowed,String sourceRef,
                         String quotaVersion,String resourceVersion,String ruleVersion) {}
    List<Configuration> list();
    Optional<Configuration> find(String id);
}
