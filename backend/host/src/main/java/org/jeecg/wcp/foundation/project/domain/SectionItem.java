package org.jeecg.wcp.foundation.project.domain;

/** Quantity is absent until explicitly saved; zero is a distinct valid input. */
public record SectionItem(String id,String sectionId,String configurationId,String quotaId,
                          String adoptedRevision,String quantity) {}
