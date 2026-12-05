package org.jeecg.wcp.foundation.project.application;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;
import org.jeecg.wcp.foundation.project.domain.InputChange;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Isolation;

@Service
@Profile("wcp-foundation")
public class InputService {
    private final ProjectAccess access;
    private final ItemStore items;
    private final InputStore inputs;
    private final SectionEditLeaseStore leases;
    public InputService(ProjectAccess access,ItemStore items,InputStore inputs,SectionEditLeaseStore leases) { this.access=access; this.items=items; this.inputs=inputs; this.leases=leases; }
    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public InputStore.Snapshot read(String tenant,String section) {
        var scope=access.require(tenant,false);
        try { section=InputChange.uuid(section); } catch(IllegalArgumentException ex) { throw invalid(); }
        return inputs.read(scope.tenant(),scope.user(),section);
    }
    @Transactional
    public InputStore.Saved save(String tenant,String section,String command,String expected,Object raw,SectionEditLeaseStore.Proof proof) {
        var scope=access.require(tenant,true);
        List<InputChange> changes;
        try { section=InputChange.uuid(section); changes=InputChange.parse(raw); } catch(IllegalArgumentException ex) { throw invalid(); }
        if(command==null||!command.matches("[A-Za-z0-9_-]{1,80}")||expected==null||!expected.matches("0|[1-9][0-9]{0,17}")) throw invalid();
        var locked=items.lock(scope.tenant(),scope.user(),section);
        if(!"SYNTH-COASTAL-BUDGET-01".equals(locked.configurationId())) throw new ProjectFailure(ProjectFailure.Kind.CONFIGURATION_UNAVAILABLE);
        StringBuilder s=new StringBuilder(expected);
        for(var c:changes){
            s.append('|').append(c.type()).append('|').append(c.target()).append('|')
                .append(c.unit()).append('|').append(c.value()==null?"NULL":c.value());
            // Keep the original receipt hash for all existing change kinds.
            if(c.xs()!=null)s.append('|').append(c.xs().canonical());
        }
        String hash;
        try { hash=HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(s.toString().getBytes(StandardCharsets.UTF_8))); }
        catch(NoSuchAlgorithmException ex) { throw new IllegalStateException(ex); }
        var prior=inputs.replay(scope.tenant(),scope.user(),section,command,hash);
        if(prior.isPresent()) return prior.get();
        // A receipt replay is read-only; every new mutation requires the current lease.
        leases.requireCurrent(scope,section,proof);
        if(!expected.equals(locked.revision())) throw new ProjectFailure(ProjectFailure.Kind.REVISION_CONFLICT);
        return inputs.save(scope.tenant(),scope.user(),section,command,expected,hash,changes);
    }
    private static ProjectFailure invalid() { return new ProjectFailure(ProjectFailure.Kind.INVALID_INPUT); }
}
