#!/usr/bin/env node
import { contractDigest } from '../../scripts/lib/contract-digest.mjs';

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = value => typeof value === 'string' && value.trim().length > 0;
const sha = value => typeof value === 'string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(value);
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const iso = value => text(value) && Number.isFinite(Date.parse(value));
const unique = values => Array.isArray(values) && values.every(text) && new Set(values).size === values.length;

export const ciStatuses = ['PASS', 'PENDING', 'FAIL', 'NO_CHECKS', 'ERROR', 'UNKNOWN'];
export const retryClasses = [
  'transient-provider', 'queue', 'code-or-test', 'migration',
  'security', 'policy', 'auth', 'permission', 'schema', 'head-drift', 'unknown'
];
const completedCheckStatuses = ['completed', 'queued', 'in_progress', 'success', 'failure', 'cancelled', 'skipped', 'neutral'];
const successConclusions = new Set(['success', 'passed', 'PASS']);

export { contractDigest };

export function ciSnapshotDigest(observation) {
  if (!object(observation)) throw new Error('CI observation must be an object');
  return contractDigest({
    headSha: observation.headSha,
    baseRef: observation.baseRef || '',
    status: observation.status,
    requiredChecks: observation.requiredChecks || [],
    checks: (observation.checks || []).map(check => ({
      name: check.name,
      headSha: check.headSha,
      status: check.status,
      conclusion: check.conclusion
    }))
  });
}

export function classifyVerificationRetry({ status, errorClass, attempt = 1, automaticBudget = 1 } = {}) {
  const klass = retryClasses.includes(errorClass) ? errorClass : 'unknown';
  const automatic = ['transient-provider', 'queue'].includes(klass)
    && ['FAIL','ERROR'].includes(status)
    && Number.isSafeInteger(attempt)
    && attempt <= automaticBudget
    && automaticBudget <= 1;
  return {
    class: klass,
    automatic,
    next: automatic ? 'retry-same-candidate' : (
      ['auth', 'permission', 'schema', 'head-drift', 'unknown'].includes(klass)
        ? 'BLOCKED'
        : 'route-owner-or-approval'
    )
  };
}

function checkErrors(observation, candidateSha) {
  const errors = [];
  if (!object(observation) || !text(observation.runId) || !iso(observation.observedAt)
    || !sha(observation.headSha) || observation.headSha !== candidateSha
    || !ciStatuses.includes(observation.status) || !unique(observation.requiredChecks)
    || !Array.isArray(observation.checks)
    || (observation.status === 'NO_CHECKS' ? observation.checks.length !== 0 || observation.requiredChecks.length !== 0 : !observation.checks.length)
    || !digest(observation.snapshotDigest)) return ['invalid candidate-bound CI observation'];
  const names = new Set();
  for (const check of observation.checks) {
    if (!object(check) || !text(check.name) || names.has(check.name)
      || !sha(check.headSha) || check.headSha !== candidateSha
      || !completedCheckStatuses.includes(check.status) || !text(check.conclusion)) {
      errors.push('invalid CI check inventory');
      continue;
    }
    names.add(check.name);
  }
  for (const name of observation.requiredChecks) {
    const check = observation.checks.find(item => item?.name === name);
    if (!check) errors.push('required CI check is missing from inventory');
    else if (observation.status === 'PASS' && (check.status !== 'completed' || !successConclusions.has(check.conclusion))) {
      errors.push('required CI check is not successful');
    }
  }
  if (observation.snapshotDigest !== ciSnapshotDigest(observation)) errors.push('CI snapshot digest mismatch');
  if (observation.status === 'PASS' && errors.length === 0
    && observation.checks.some(check => check.status !== 'completed' || !successConclusions.has(check.conclusion))) {
    errors.push('PASS CI observation contains an incomplete or failed check');
  }
  return errors;
}

export function verificationContractErrors(index, { candidate } = {}) {
  const h = index?.verificationHandoff;
  const ci = h?.ciObservation;
  if (ci === undefined) return [];
  const errors = [];
  const candidateSha = candidate || h?.candidateSha;
  if (!object(h) || h.contract !== 'verify-handoff/v1' || !sha(candidateSha)
    || !object(ci) || ci.contract !== 'verify-ci/v1' || !text(ci.provider)
    || !text(ci.baseRef) || ci.headSha !== candidateSha
    || !ciStatuses.includes(ci.status) || !Array.isArray(ci.observations)
    || !ci.observations.length || !Number.isSafeInteger(ci.polls) || ci.polls < 0
    || !Number.isSafeInteger(ci.intervalMs) || ci.intervalMs < 0 || !text(ci.stopCondition)
    || !iso(ci.firstObservedAt) || !iso(ci.lastObservedAt)) {
    return ['invalid Verify CI observation envelope'];
  }
  for (const observation of ci.observations) errors.push(...checkErrors(observation, candidateSha));
  const latest = ci.observations[ci.observations.length - 1];
  if (ci.observations.some((o,i) => !object(o) || o.baseRef !== ci.baseRef || (i > 0 && !(Date.parse(o.observedAt) > Date.parse(ci.observations[i-1]?.observedAt)))) ||
      ci.firstObservedAt !== ci.observations[0]?.observedAt || ci.lastObservedAt !== latest?.observedAt || ci.status !== latest?.status || ci.polls < ci.observations.length) errors.push('CI observation order/base/status/receipt identity mismatch');
  if (!latest || latest.headSha !== h.candidateSha) errors.push('Verify CI observation is not bound to handoff candidate');
  if (ci.status === 'PASS') {
    if (ci.observations.length < 2) errors.push('PASS CI requires two observations');
    const previous = ci.observations[ci.observations.length - 2];
    if (!previous || !latest || previous.snapshotDigest !== latest.snapshotDigest
      || previous.runId !== latest.runId || previous.status !== 'PASS' || latest.status !== 'PASS') {
      errors.push('PASS CI requires two identical successful observations');
    }
  } else if (!text(ci.resumeAction)) {
    errors.push('non-PASS CI observation requires resumeAction');
  }
  if (ci.retry !== undefined) {
    if (!object(ci.retry) || !Number.isSafeInteger(ci.retry.attempt) || ci.retry.attempt < 1
      || !retryClasses.includes(ci.retry.errorClass) || typeof ci.retry.automatic !== 'boolean'
      || ci.retry.automatic !== classifyVerificationRetry({
        status: ci.status,
        errorClass: ci.retry.errorClass,
        attempt: ci.retry.attempt,
        automaticBudget: ci.retry.automaticBudget ?? 1
      }).automatic || (ci.retry.automaticBudget ?? 1) < 0 || (ci.retry.automaticBudget ?? 1) > 1) {
      errors.push('invalid bounded CI retry receipt');
    }
  }
  if (ci.retryHistory !== undefined) {
    if (!Array.isArray(ci.retryHistory)) errors.push('CI retry history must be an array');
    else {
      let automated = 0, previousTo = -1;
      for (const [i,r] of ci.retryHistory.entries()) {
        const from = ci.observations.findIndex(o=>o?.runId===r?.fromRunId && o?.observedAt===r?.fromObservedAt);
        const to = ci.observations.findIndex(o=>o?.runId===r?.toRunId && o?.observedAt===r?.toObservedAt);
        if (!object(r) || r.attempt !== i+1 || from < 0 || to <= from || from < previousTo ||
            !['FAIL','ERROR'].includes(ci.observations[from]?.status) || !retryClasses.includes(r.errorClass) ||
            typeof r.automatic !== 'boolean' ||
            (r.automatic ? (++automated > 1 || !classifyVerificationRetry({status:ci.observations[from]?.status,errorClass:r.errorClass,attempt:r.attempt}).automatic) :
              (!text(r.approvedBy) || !iso(r.approvedAt) || Date.parse(r.approvedAt) < Date.parse(r.fromObservedAt) || Date.parse(r.approvedAt) > Date.parse(r.toObservedAt)))) errors.push('invalid bounded CI retry history');
        previousTo = to;
      }
    }
  }
  return errors;
}

export function validateVerificationContract(index, options = {}) {
  const errors = verificationContractErrors(index, options);
  return { status: errors.length ? 'BLOCKED' : 'PASS', errors };
}
