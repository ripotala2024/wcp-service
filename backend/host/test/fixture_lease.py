# Explicit test actor lease, acquired once before legacy mutation assertions.
# No fixture bypass: requests use the same authenticated production endpoints.
import uuid

def acquire_fixture(call, section, token, tenant):
    status, body = call(section+"/edit-lease/acquire", "POST", {"clientId":str(uuid.uuid4())}, token, tenant)
    assert status == 200 and isinstance(body.get("data"),dict), "FIXTURE_LEASE_ACQUIRE_FAILED"
    lease = {key:body["data"][key] for key in ("leaseId","fence")}
    assert lease["leaseId"] and lease["fence"], "FIXTURE_LEASE_PROOF_MISSING"
    return lease

def release_fixture(call, section, token, tenant, lease):
    status, body = call(section+"/edit-lease/release", "POST", lease, token, tenant)
    assert status == 200 and body.get("data",{}).get("released") is True, "FIXTURE_LEASE_RELEASE_FAILED"
