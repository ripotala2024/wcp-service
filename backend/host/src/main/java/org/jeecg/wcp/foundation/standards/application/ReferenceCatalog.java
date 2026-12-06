package org.jeecg.wcp.foundation.standards.application;

import java.util.List;
import java.util.Optional;

/** Separate non-adoptable tenant-scoped reference read model, never a calculation port. */
public interface ReferenceCatalog {
    record Source(String file,String sourceId) {}
    record Resource(String resourceLibrary,String resourceCode,String name,String unit,String typeCode,String typeName,
                    String consumptionPerBasis,String basePrice,String reason,String reportedSubtotal,
                    Source resourceSource,Source consumptionSource,Source typeSource) {}
    record Detail(String id,String name,String chapter,String library,String unit,String basis,String reportedBasePrice,
                  String configurationId,String evidenceKind,boolean adoptionAllowed,boolean calculationAllowed,
                  String sourceRepository,String sourceRevision,String payloadSha256,Source sourceRef,
                  List<Resource> resources,List<Resource> excludedRows) {}
    List<Detail> list(int tenant,String query);
    Optional<Detail> find(int tenant,String code);
    boolean available(int tenant);
}
