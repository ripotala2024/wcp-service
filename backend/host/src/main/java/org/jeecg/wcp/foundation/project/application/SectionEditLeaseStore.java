package org.jeecg.wcp.foundation.project.application;

/** Transaction-bound lease store; all operations require server-resolved project scope. */
public interface SectionEditLeaseStore {
    record Lease(String leaseId,String fence,String expiresAt) {}
    record Proof(String leaseId,String fence) {}
    enum Reason { OCCUPIED, LOST }
    final class Conflict extends RuntimeException {
        private final Reason reason;
        public Conflict(Reason reason) { super(reason.name()); this.reason=reason; }
        public Reason reason() { return reason; }
    }
    // scope must come from server-side ProjectAccess; operations also lock/check the section grant.
    Lease acquire(ProjectAccess.Scope scope,String sectionId,String clientId);
    Lease renew(ProjectAccess.Scope scope,String sectionId,Proof proof);
    boolean release(ProjectAccess.Scope scope,String sectionId,Proof proof);
    void requireCurrent(ProjectAccess.Scope scope,String sectionId,Proof proof);
}
