// Pure retained-receipt checks; no command execution or secondary tracker.
import { contractDigest, verificationContractErrors } from '../verification/verify-contract.mjs';

const obj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const text = v => typeof v === 'string' && v.trim().length > 0;
const sha = v => typeof v === 'string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(v);
const digest = v => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
const list = v => Array.isArray(v) ? v : [];
const unique = v => Array.isArray(v) && v.every(text) && new Set(v).size === v.length;
const time = v => text(v) && Number.isFinite(Date.parse(v));
const roles = ['original-failure','minimal-repro','red-regression','probe','green-regression','original-replay','adjacent','cleanup','repair-attempt'];
const hasRole = (e, role) => list(e?.debug?.roles).includes(role);
const observed = e => ['PASS','FAIL'].includes(e?.status);
const requiredPass = e => e?.required !== false && e?.status === 'PASS';
const fail = e => e?.status === 'FAIL';
const sameScenario = (a,b) => a?.kind === b?.kind && a?.commandOrUrl === b?.commandOrUrl &&
  text(a?.debug?.scenarioId) && a.debug.scenarioId === b?.debug?.scenarioId &&
  digest(a?.debug?.definitionDigest) && a.debug.definitionDigest === b?.debug?.definitionDigest && comparableContext(a,b);
const safeRef = v => text(v) && !v.includes('\\') && !v.includes(':') &&
  !/[\u0000\r\n]/.test(v) && v.split('/').every(p => p && !['.','..','.git','.aib-runtime','.lingmiao'].includes(p));

export function debugEvidenceErrors(e) {
  if (e?.debug === undefined) return [];
  const d = e.debug;
  if (!obj(d) || !unique(d.roles) || !d.roles.length || d.roles.some(r => !roles.includes(r)) ||
      !text(d.scenarioId) || !digest(d.definitionDigest)) return ['invalid debug evidence identity/roles'];
  const errors = [];
  if (d.overlayDigest !== undefined && !digest(d.overlayDigest)) errors.push('invalid isolated test/instrumentation overlay digest');
  if (d.failureFingerprint !== undefined && !digest(d.failureFingerprint)) errors.push('invalid failure fingerprint');
  if (d.roles.some(r => ['original-failure','minimal-repro','red-regression'].includes(r)) &&
      (e.status !== 'FAIL' || !digest(d.failureFingerprint))) errors.push('red diagnosis evidence requires FAIL and observed failure fingerprint');
  if (d.context !== undefined && !obj(d.context)) errors.push('debug context must be an object');
  if (obj(d.context) && observed(e)) errors.push(...surfaceObservationErrors(e,d.context));
  return errors;
}

// Surface details remain on the shared evidence record.
function surfaceObservationErrors(e,c) {
  const errors = [];
  const integer = n => Number.isSafeInteger(n) && n >= 0;
  const number = n => typeof n === 'number' && Number.isFinite(n);
  if (c.surface === 'production' && (c.readOnly !== true || !text(c.service) || !text(c.deploymentRevision) || !text(c.window) || !text(c.queryRef) || !text(c.redaction))) errors.push('production diagnosis requires read-only revision/window/query/redaction evidence');
  if (c.surface === 'browser' && (!text(c.viewport) || !text(c.runtime) || !digest(c.interactionDigest) || !digest(c.fixtureDigest))) errors.push('browser observation requires viewport/runtime/interaction/fixture identity');
  if (c.surface === 'performance') {
    if (!digest(c.workloadDigest) || !digest(c.environmentDigest) || !sha(c.baselineRevision) || !integer(c.warmup) ||
        !integer(c.sampleCount) || c.sampleCount < 2 || !text(c.metric) || !['max','min'].includes(c.direction) ||
        !number(c.threshold) || !number(c.measured) ||
        ((c.direction === 'max' ? c.measured <= c.threshold : c.measured >= c.threshold) !== (e.status === 'PASS'))) errors.push('performance requires comparable multi-sample measurement and observed threshold result');
  }
  if (c.surface === 'intermittent') {
    if (!integer(c.trials) || !integer(c.failures) || !integer(c.minimumTrials) || c.minimumTrials < 2 ||
        c.trials < c.minimumTrials || c.failures > c.trials || !number(c.maxFailureRate) || c.maxFailureRate < 0 ||
        c.maxFailureRate > 1 || ((c.failures/c.trials <= c.maxFailureRate) !== (e.status === 'PASS'))) errors.push('intermittent observation requires sufficient trials and measured failure rate');
  }
  if (c.surface === 'migration' && (!text(c.schemaBefore) || !text(c.schemaAfter) || !digest(c.migrationDigest) || !text(c.compatibility) || !text(c.recovery))) errors.push('migration observation requires schema/plan/compatibility/recovery');
  if (c.surface === 'concurrency' && (!integer(c.parallelism) || c.parallelism < 2 || !text(c.order) || !text(c.invariant) || !digest(c.stateDigest))) errors.push('concurrency observation requires controlled competing operations and final invariant');
  if (c.surface === 'timeout' && (!number(c.deadlineMs) || c.deadlineMs <= 0 || !number(c.elapsedMs) || c.elapsedMs < 0 || !text(c.cancellation) || !digest(c.stateDigest))) errors.push('timeout observation requires deadline/cancellation/partial state');
  if (c.surface === 'partial-failure' && (!text(c.interruptPoint) || !integer(c.replays) || !integer(c.durableEffects) || !text(c.invariant) || !digest(c.stateDigest))) errors.push('partial failure observation requires interruption/replay/durable effects');
  return errors;
}
function comparableContext(a,b) {
  const x=a?.debug?.context,y=b?.debug?.context;
  if (!x?.surface) return true;
  if (x.surface !== y?.surface) return false;
  const keys = {performance:['workloadDigest','environmentDigest','baselineRevision','warmup','sampleCount','metric','direction','threshold'],
    intermittent:['minimumTrials','trials','maxFailureRate'],browser:['viewport','runtime','interactionDigest','fixtureDigest'],
    concurrency:['parallelism','order','invariant'],timeout:['deadlineMs'],'partial-failure':['interruptPoint','replays','invariant'],
    migration:['migrationDigest','schemaBefore','schemaAfter'],production:['service']}[x.surface] || [];
  return keys.every(k => x[k] === y[k]);
}

// Both sides refer to the very same scenario definition. Hashing is not
// proof of test execution; the Agent captures actual command/fixture/assertion.
export function regressionDefinitionDigest(definition) { return contractDigest(definition); }

export function debugV2Errors(bug, validateEvidenceRecord) {
  if (bug?.contractVersion !== 'dev-debug/v2') return [];
  const errors = [];
  const required = ['diagnosisProfile','profileReason','repositoryId','formalRef','candidateSha','originObservationRef','confirmedHypothesisId','regressionPairs','repairAttempts','attemptEvidence','architectureReviews','candidateEvidenceRefs','resumeAction','failureOwnership'];
  for (const key of required) if (!Object.hasOwn(bug,key)) errors.push(key + ': v2 field required');
  if (!['quick','standard','strict'].includes(bug.diagnosisProfile) || !text(bug.profileReason)) errors.push('diagnosis profile and reason required');
  if (!text(bug.repositoryId) || !sha(bug.sourceCommit)) errors.push('v2 requires repository identity and immutable source commit');
  if (!['introduced','pre-existing','external','unknown'].includes(bug.failureOwnership)) errors.push('failure ownership required');
  if ((['production','performance','migration','concurrency','intermittent','security','data','partial-failure','timeout'].includes(bug.category) ||
       ['high','critical'].includes(bug.severity)) && bug.diagnosisProfile !== 'strict') errors.push('high-risk diagnosis requires strict profile');
  if (bug.formalRef !== null && (!obj(bug.formalRef) || !['Plane','Agent-OS'].includes(bug.formalRef.system) || !text(bug.formalRef.id))) errors.push('formalRef requires observed Plane/Agent-OS identity or null');
  if (bug.formalRef === null && (bug.planeRef != null || bug.agentOsRef != null)) errors.push('formal Bug reference must not be discarded');
  if (bug.formalRef && ((bug.planeRef !== undefined && (bug.formalRef.system !== 'Plane' || bug.planeRef !== bug.formalRef.id)) ||
      (bug.agentOsRef !== undefined && (bug.formalRef.system !== 'Agent-OS' || bug.agentOsRef !== bug.formalRef.id)))) errors.push('formal Bug identity conflicts');
  if (bug.candidateSha !== null && !sha(bug.candidateSha)) errors.push('candidateSha must be full SHA or null');
  for (const key of ['regressionPairs','repairAttempts','attemptEvidence','architectureReviews']) if (!Array.isArray(bug[key])) errors.push(key + ': expected array');
  if (!unique(bug.candidateEvidenceRefs)) errors.push('candidate evidence references must be unique');
  if (bug.candidateSha === null && list(bug.candidateEvidenceRefs).length) errors.push('candidate evidence requires frozen candidate');
  if (bug.status !== 'PASS' && !text(bug.resumeAction)) errors.push('non-PASS diagnosis requires resumeAction');

  const repro = list(bug.reproductionEvidence), regression = list(bug.regressionEvidence), attempts = list(bug.attemptEvidence);
  const all = [...repro,...regression,...attempts], byId = new Map();
  for (const e of all) {
    if (!obj(e) || !text(e.evidenceId)) { errors.push('debug evidence requires identity'); continue; }
    if (byId.has(e.evidenceId)) errors.push('duplicate debug evidence ID');
    byId.set(e.evidenceId,e);
    if (!obj(e.debug)) errors.push('v2 evidence requires debug roles and scenario');
  }
  for (const e of attempts) errors.push(...validateEvidenceRecord(e).map(x => 'attemptEvidence: ' + x));
  const origin = bug.originObservationRef;
  const original = byId.get(origin?.evidenceId);
  if (!obj(origin) || !['evidence','verify-ci'].includes(origin.kind)) errors.push('original observation reference required');
  if (bug.rootCause !== null || bug.fixCommit !== null || bug.status === 'PASS') {
    if (!repro.includes(original) || !fail(original) || !hasRole(original,'original-failure')) errors.push('root cause requires retained original FAIL');
  } else if (origin?.evidenceId != null && (!repro.includes(original) || !hasRole(original,'original-failure'))) errors.push('original observation evidence reference is invalid');
  const requiredSurface = ['production','performance','browser','migration','concurrency','timeout','partial-failure','intermittent'].includes(bug.category) ? bug.category : null;
  if (original && requiredSurface && original.debug?.context?.surface !== requiredSurface) errors.push('original failure lacks specialized ' + requiredSurface + ' observation');
  if (origin?.kind === 'verify-ci') {
    if (!safeRef(origin.indexRef) || !digest(origin.handoffDigest) || !text(origin.repositoryId) ||
        origin.repositoryId !== bug.repositoryId || !text(origin.provider) || !text(origin.baseRef) ||
        origin.candidateSha !== bug.sourceCommit || !text(origin.runId) || !time(origin.observedAt) ||
        !digest(origin.snapshotDigest) || !text(origin.checkName)) errors.push('invalid immutable Verify CI origin reference');
    if (original && (original.kind !== 'ci' || original.sourceRevision !== origin.candidateSha || original.ci?.provider !== origin.provider || original.ci?.runId !== origin.runId || original.ci?.headSha !== origin.candidateSha || original.ci?.checkName !== origin.checkName)) errors.push('Verify CI origin must reference original CI failure');
  }
  const hyps = new Map(), probes = new Map();
  for (const h of list(bug.hypotheses)) {
    if (!obj(h) || !text(h.id) || hyps.has(h.id) || !text(h.cause) || !text(h.prediction) ||
        !['pending','confirmed','refuted','inconclusive'].includes(h.state)) errors.push('invalid falsifiable hypothesis');
    else hyps.set(h.id,h);
  }
  for (const p of list(bug.probes)) {
    if (!obj(p) || !text(p.id) || probes.has(p.id) || !hyps.has(p.hypothesisId) || !text(p.variable) ||
        !text(p.prediction) || !unique(p.evidenceIds) || !p.evidenceIds.length ||
        !['confirmed','refuted','inconclusive'].includes(p.conclusion) ||
        p.evidenceIds.some(id => !observed(byId.get(id)) || !hasRole(byId.get(id),'probe') || !repro.includes(byId.get(id)))) errors.push('invalid linked single-variable probe');
    else probes.set(p.id,p);
  }
  if (bug.rootCause !== null) {
    const h = hyps.get(bug.confirmedHypothesisId);
    if (!h || h.state !== 'confirmed' || ![...probes.values()].some(p => p.hypothesisId === h.id && p.conclusion === 'confirmed')) errors.push('root cause requires confirmed hypothesis and observed probe');
    if (bug.diagnosisProfile !== 'quick' && (hyps.size < 3 || !repro.some(e => fail(e) && hasRole(e,'minimal-repro')))) errors.push('standard/strict diagnosis requires ranked hypotheses and minimal failing repro');
  } else if (bug.confirmedHypothesisId !== null) errors.push('unconfirmed root cause cannot name confirmed hypothesis');

  const pairs = list(bug.regressionPairs), pairIds = new Set();
  for (const pair of pairs) {
    const d = pair?.definition, red = byId.get(pair?.redEvidenceId), green = byId.get(pair?.greenEvidenceId);
    const validDefinition = obj(d) && text(d.scenarioId) && text(d.testRef) && text(d.commandOrUrl) &&
      ['testDigest','fixtureDigest','expectationDigest','resetDigest'].every(k => digest(d[k]));
    const pending = pair?.greenEvidenceId === null && !(sha(bug.fixCommit) && bug.status === 'PASS');
    if (!obj(pair) || !validDefinition || pairIds.has(d?.scenarioId) || !['test','replay'].includes(pair.mode) ||
        (pair.mode === 'replay' && (!text(pair.reason) || !text(pair.limit))) ||
        !repro.includes(red) || !fail(red) || !hasRole(red,'red-regression') ||
        red.debug.scenarioId !== d.scenarioId || red.debug.definitionDigest !== regressionDefinitionDigest(d) ||
        red.commandOrUrl !== d.commandOrUrl || (!pending && (!regression.includes(green) || !requiredPass(green) ||
        !hasRole(green,'green-regression') || !sameScenario(red,green) ||
        Date.parse(red.observedAt) >= Date.parse(green.observedAt)))) errors.push('invalid same-scenario red/green regression pair');
    else {
      pairIds.add(d.scenarioId);
      if (original && red.debug.failureFingerprint !== original.debug?.failureFingerprint) {
        const equivalence = pair.failureEquivalence;
        if (!obj(equivalence) || equivalence.originalEvidenceId !== original.evidenceId || !text(equivalence.reason) ||
            !unique(equivalence.evidenceIds) || !equivalence.evidenceIds.length || equivalence.evidenceIds.some(id => !observed(byId.get(id)) || !hasRole(byId.get(id),'probe'))) errors.push('regression red must establish equivalent original failure');
      }
    }
  }
  const repair = sha(bug.fixCommit) && bug.status === 'PASS';
  if (repair) {
    if (!pairs.length || regression.filter(e => hasRole(e,'green-regression') && requiredPass(e)).some(e => !pairs.some(p => p?.greenEvidenceId === e.evidenceId))) errors.push('repair requires complete red/green regression pairs');
    if (!regression.some(e => requiredPass(e) && hasRole(e,'original-replay') && sameScenario(original,e) && Date.parse(e.observedAt) > Date.parse(original?.observedAt))) errors.push('repair requires fresh replay of original failure');
    for (const role of ['adjacent','cleanup']) {
      const checks = regression.filter(e => hasRole(e,role));
      if (!checks.length || (role === 'adjacent' && bug.diagnosisProfile !== 'quick' && !checks.some(requiredPass)) ||
          checks.some(e => !requiredPass(e) && !(e.required === false && text(e.reason)))) errors.push('repair requires ' + role + ' observation or explicit inapplicability');
    }
  }

  // Append-only by contract. Detect duplicate/renumbered attempts and require an
  // explicit independent decision before any new repair after three failures.
  const reviews = new Map();
  for (const r of list(bug.architectureReviews)) {
    if (!obj(r) || !Number.isSafeInteger(r.afterAttempt) || r.afterAttempt < 3 || reviews.has(r.afterAttempt) ||
        !text(r.reviewer) || !text(r.approvedBy) || !safeRef(r.evidenceRef) || !digest(r.evidenceDigest) ||
        !time(r.approvedAt) || r.decision !== 'replan' || !text(r.plan)) errors.push('invalid independent architecture review receipt');
    else reviews.set(r.afterAttempt,r);
  }
  let failures = 0, previousAttempt = null;
  const attemptIds = new Set();
  for (const [i,a] of list(bug.repairAttempts).entries()) {
    if (!obj(a) || a.attempt !== i+1 || !text(a.id) || attemptIds.has(a.id) || !sha(a.revision) ||
        !text(a.actor) || !time(a.startedAt) || !time(a.finishedAt) || Date.parse(a.startedAt) > Date.parse(a.finishedAt) ||
        (previousAttempt && Date.parse(a.startedAt) < Date.parse(previousAttempt.finishedAt)) ||
        !hyps.has(a.hypothesisId) || !['PASS','FAIL','BLOCKED'].includes(a.outcome) ||
        !unique(a.evidenceIds) || !a.evidenceIds.length) { errors.push('invalid repair attempt history'); continue; }
    if (failures >= 3) {
      const r = reviews.get(previousAttempt?.attempt);
      if (!r || r.reviewer === previousAttempt.actor || r.reviewer === a.actor ||
          Date.parse(r.approvedAt) < Date.parse(previousAttempt.finishedAt) || Date.parse(r.approvedAt) > Date.parse(a.startedAt)) errors.push('three failed repairs require independent architecture review and approval before next repair');
      else failures = 0;
    }
    const linked = a.evidenceIds.map(id => byId.get(id));
    if (linked.some(e => !e || e.sourceRevision !== a.revision || Date.parse(e.observedAt) < Date.parse(a.startedAt) || Date.parse(e.observedAt) > Date.parse(a.finishedAt))) errors.push('repair attempt evidence is stale or outside execution interval');
    if (a.outcome === 'FAIL') { failures++; if (!linked.some(fail)) errors.push('failed repair requires actual FAIL evidence'); }
    if (a.outcome === 'BLOCKED' && !linked.some(e => ['BLOCKED','FAIL','NOT_RUN'].includes(e?.status))) errors.push('blocked repair requires retained blocker');
    if (a.outcome === 'PASS') {
      if (!linked.some(e => requiredPass(e) && hasRole(e,'green-regression')) || !linked.some(e => requiredPass(e) && hasRole(e,'original-replay'))) errors.push('passing repair attempt must bind fix commit and passing regression/replay');
    }
    attemptIds.add(a.id); previousAttempt = a;
  }
  if (repair && (previousAttempt?.outcome !== 'PASS' || previousAttempt.revision !== bug.fixCommit || bug.fixCommit === bug.sourceCommit)) errors.push('repair requires a retained final successful attempt on actual fix commit');
  if (failures >= 3 && (bug.status === 'PASS' || !text(bug.resumeAction) || !bug.resumeAction.includes('architecture-review'))) errors.push('three failed repairs must stop for architecture-review');
  if (bug.fixCommit === null && bug.candidateSha !== null) errors.push('delivery candidate requires actual fix commit');
  if (bug.retrospective !== undefined) {
    const r = bug.retrospective;
    if (!obj(r) || !['PASS','NOT_RUN','BLOCKED','SKIPPED'].includes(r.status) ||
        (r.status === 'PASS' ? (!digest(r.summaryDigest) || !text(r.receipt) || !['project','shared-authorized'].includes(r.scope)) : !text(r.reason))) errors.push('invalid optional retrospective receipt');
  }
  return errors;
}

// Verify the immutable historical origin independently from the current
// candidate. This uses the original evidence index, not a new CI ledger.
export function validateBugOrigin(bug, index) {
  const o = bug?.originObservationRef;
  if (o?.kind !== 'verify-ci') return [];
  const h = index?.verificationHandoff, ci = h?.ciObservation;
  if (!obj(h) || !obj(ci)) return ['retained Verify CI origin is required'];
  const errors = verificationContractErrors(index,{candidate:bug.sourceCommit});
  if (h.repositoryId !== o.repositoryId || ci.provider !== o.provider || ci.baseRef !== o.baseRef ||
      h.candidateSha !== o.candidateSha || contractDigest(h) !== o.handoffDigest ||
      !Array.isArray(index.evidence) || contractDigest(index.evidence) !== h.evidenceDigest) errors.push('historical Verify CI origin digest/identity mismatch');
  const matches = list(ci.observations).filter(x => x?.runId === o.runId && x?.observedAt === o.observedAt && x?.snapshotDigest === o.snapshotDigest);
  const check = matches[0]?.checks?.find(x => x?.name === o.checkName);
  if (matches.length !== 1 || matches[0]?.status !== 'FAIL' || !check ||
      !['failure','timed_out','cancelled','startup_failure','action_required'].includes(check.conclusion) ||
      check.headSha !== bug.sourceCommit) errors.push('Verify CI origin does not identify an observed failed check');
  return errors;
}

export function candidateRegressionErrors(bug, index, candidate) {
  if (bug?.contractVersion !== 'dev-debug/v2') return [];
  const errors = [];
  if (!sha(candidate) || bug.candidateSha !== candidate) errors.push('Bug candidate SHA is stale');
  const h = index?.verificationHandoff;
  if (h?.candidateSha !== candidate || h?.repositoryId !== bug.repositoryId || h?.profile !== 'regression') errors.push('Bug delivery requires a candidate-bound regression Verify handoff');
  if (h?.ciObservation && h.ciObservation.status !== 'PASS') errors.push('current Bug candidate CI observation is not PASS');
  const records = list(index?.evidence), map = new Map(records.filter(obj).map(e => [e.evidenceId,e]));
  const refs = list(bug.candidateEvidenceRefs), selected = refs.map(id => map.get(id));
  if (!refs.length || selected.some(e => !e || !requiredPass(e) || e.sourceRevision !== candidate)) errors.push('Bug candidate requires current passing retained evidence');
  const historical = list(bug.regressionEvidence);
  const historicalIds = new Set([...list(bug.reproductionEvidence),...historical,...list(bug.attemptEvidence)].map(e=>e?.evidenceId));
  const rolesToRepeat = ['green-regression','original-replay','adjacent','cleanup'];
  for (const e of historical.filter(requiredPass)) {
    if (!rolesToRepeat.some(r => hasRole(e,r))) continue;
    if (!selected.some(v => requiredPass(v) && v.sourceRevision === candidate && sameScenario(e,v) &&
        rolesToRepeat.filter(r => hasRole(e,r)).every(r => hasRole(v,r)) &&
        (candidate === bug.fixCommit ? (v.evidenceId === e.evidenceId ? contractDigest(v) === contractDigest(e) : !historicalIds.has(v.evidenceId) && Date.parse(v.observedAt) > Date.parse(e.observedAt)) :
          !historicalIds.has(v.evidenceId) && Date.parse(v.observedAt) > Date.parse(e.observedAt)))) errors.push('Bug regression/replay is missing fresh same-scenario candidate evidence');
  }
  return errors;
}
