#!/usr/bin/env node
import { createHash } from 'node:crypto';

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = value => typeof value === 'string' && value.trim().length > 0;
const revision = value => typeof value === 'string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(value);
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const unique = values => Array.isArray(values) && values.every(text) && new Set(values).size === values.length;
const hostEvidenceReady = (item, candidate) => item?.hostVerification === 'PASS'
  && item?.sourceRevision === candidate
  && item?.candidateSha === candidate
  && !['ci', 'static', 'fixture'].includes(typeof item?.kind === 'string' ? item.kind.toLowerCase() : item?.kind)
  && text(item?.observation)
  && text(item?.observationKind)
  && item.observationKind.startsWith('host-')
  && text(item?.commandOrUrl)
  && !/^(?:fixture|static):/i.test(item.commandOrUrl)
  && digest(item?.packageDigest)
  && digest(item?.artifactDigest)
  && digest(item?.environmentDigest)
  && digest(item?.policyDigest)
  && digest(item?.contractDigest)
  && object(item?.host)
  && text(item.host.name)
  && text(item.host.platform)
  && text(item.host.architecture);
const canonical = value => Array.isArray(value) ? value.map(canonical) : object(value)
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
const hash = value => createHash('sha256').update(value).digest('hex');

export const CORE_SCENARIO_PROFILE = 'd13.4-core';
export const CORE_SCENARIO_CONTRACT = 'aib/core-scenarios/v1';
export const CORE_SCENARIO_STATUSES = ['PASS', 'FAIL', 'SKIPPED', 'NOT_RUN', 'BLOCKED'];
export const CORE_SCENARIO_IDS = [
  'doctor-lifecycle',
  'component-upgrade-rollback',
  'interrupted-resume',
  'host-adapter-readonly',
  'event-version-evidence-chain',
  'ownership-boundary'
];

export function coreScenarioDigest(value) {
  if (!object(value)) throw new Error('CORE_SCENARIOS_OBJECT_REQUIRED');
  const copy = { ...value };
  delete copy.digest;
  return hash(JSON.stringify(canonical(copy)));
}

function records(index) {
  return Array.isArray(index) ? index : Array.isArray(index?.evidence) ? index.evidence : [];
}

/**
 * Validate the D13.4 required scenario matrix carried by the existing
 * verificationHandoff. This function is deliberately independent from
 * Review/Ship modules so it can be used by all three gates without creating
 * a second state authority or an import cycle.
 */
export function coreScenarioErrors(index, { candidate, requirePass = false } = {}) {
  const handoff = index?.verificationHandoff;
  const matrix = handoff?.coreScenarios;
  const errors = [];
  if (!matrix) return requirePass ? ['D13.4 core scenario matrix is required'] : [];
  if (handoff.candidateSha !== matrix?.candidateSha) errors.push('D13.4 matrix is not bound to Verify candidate');
  if (!object(matrix) || matrix.contract !== CORE_SCENARIO_CONTRACT
    || matrix.profile !== CORE_SCENARIO_PROFILE
    || !revision(matrix.candidateSha)
    || (candidate !== undefined && matrix.candidateSha !== candidate)
    || !unique(matrix.requiredScenarioIds)
    || matrix.requiredScenarioIds.length !== CORE_SCENARIO_IDS.length
    || CORE_SCENARIO_IDS.some(id => !matrix.requiredScenarioIds.includes(id))
    || !Array.isArray(matrix.rows) || !digest(matrix.digest)
    || matrix.digest !== coreScenarioDigest(matrix)) {
    errors.push('invalid D13.4 core scenario matrix');
    return errors;
  }
  const rows = new Map();
  for (const row of matrix.rows) {
    if (!object(row) || !text(row.id) || rows.has(row.id)
      || !CORE_SCENARIO_IDS.includes(row.id)
      || row.required !== true
      || !CORE_SCENARIO_STATUSES.includes(row.status)
      || !unique(row.evidenceIds)
      || !unique(row.acceptanceRefs)
      || !row.acceptanceRefs.length
      || !object(row.target)
      || !text(row.target.host)
      || !text(row.target.platform)
      || !text(row.target.architecture)
      || (row.status !== 'PASS' && !text(row.reason))) {
      errors.push('invalid D13.4 core scenario row');
      continue;
    }
    rows.set(row.id, row);
  }
  for (const id of CORE_SCENARIO_IDS) {
    const row = rows.get(id);
    if (!row) {
      errors.push('missing D13.4 core scenario: ' + id);
      continue;
    }
    if (!row.evidenceIds.length) errors.push('D13.4 core scenario requires evidence: ' + id);
  }
  const evidence = new Map(records(index).map(item => [item?.evidenceId, item]));
  for (const row of rows.values()) {
    const linked = row.evidenceIds.map(id => evidence.get(id));
    if (linked.some(item => !item)) {
      errors.push('D13.4 core scenario references unknown evidence: ' + row.id);
      continue;
    }
    if (linked.some(item => item.sourceRevision !== matrix.candidateSha)) {
      errors.push('D13.4 core scenario evidence is stale: ' + row.id);
    }
    if (row.acceptanceRefs.some(ref => !linked.some(item => item.acceptanceRefs?.includes(ref)))) {
      errors.push('D13.4 core scenario acceptance is not observed: ' + row.id);
    }
    if (linked.some(item => item.host?.name !== row.target.host
      || item.host?.platform !== row.target.platform
      || item.host?.architecture !== row.target.architecture)) {
      errors.push('D13.4 core scenario evidence target does not match: ' + row.id);
    }
    if (row.status === 'PASS' && linked.some(item => item.status !== 'PASS')) {
      errors.push('D13.4 PASS scenario references non-PASS evidence: ' + row.id);
    }
    if (requirePass && row.status !== 'PASS') {
      errors.push('D13.4 core scenario is not PASS: ' + row.id);
    }
    if (requirePass && linked.some(item => item.status !== 'PASS')) {
      errors.push('D13.4 core scenario lacks passing evidence: ' + row.id);
    }
    if (requirePass && linked.some(item => !hostEvidenceReady(item, matrix.candidateSha))) {
      errors.push('D13.4 core scenario requires real host evidence with candidate/package/environment/policy/contract digests: ' + row.id);
    }
  }
  return errors;
}

export function validateCoreScenarioMatrix(index, options = {}) {
  const errors = coreScenarioErrors(index, options);
  return {
    status: errors.length ? 'BLOCKED' : 'PASS',
    validationScope: CORE_SCENARIO_PROFILE,
    hostVerification: 'NOT_RUN',
    requiredScenarioIds: CORE_SCENARIO_IDS,
    errors
  };
}
