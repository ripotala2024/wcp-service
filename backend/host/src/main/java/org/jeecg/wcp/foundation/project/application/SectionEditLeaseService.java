package org.jeecg.wcp.foundation.project.application;

import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@Profile("wcp-foundation")
@Transactional(isolation=Isolation.READ_COMMITTED)
public class SectionEditLeaseService {
    private final ProjectAccess access;
    private final SectionEditLeaseStore leases;
    public SectionEditLeaseService(ProjectAccess access,SectionEditLeaseStore leases) {
        this.access=access; this.leases=leases;
    }
    public SectionEditLeaseStore.Lease acquire(String tenant,String section,String clientId) {
        return leases.acquire(access.require(tenant,true),section,clientId);
    }
    public SectionEditLeaseStore.Lease renew(String tenant,String section,SectionEditLeaseStore.Proof proof) {
        return leases.renew(access.require(tenant,true),section,proof);
    }
    public boolean release(String tenant,String section,SectionEditLeaseStore.Proof proof) {
        return leases.release(access.require(tenant,true),section,proof);
    }
}
