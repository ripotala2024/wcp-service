#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { projectGitEnvironment, resolveProjectRoot } from '../../scripts/lib/project-storage.mjs';
import { parseContractJSON } from '../../scripts/lib/contract-json.mjs';
import { verificationContractErrors } from '../verification/verify-contract.mjs';
import { coreScenarioErrors } from '../acceptance/core-scenarios.mjs';

const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const text = v => typeof v === 'string' && v.trim().length > 0;
const sha = v => typeof v === 'string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(v);
const digest = v => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
const unique = v => Array.isArray(v) && v.every(text) && new Set(v).size === v.length;
const canonical = v => Array.isArray(v) ? v.map(canonical) : object(v)
  ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canonical(v[k])])) : v;
export const hashBytes = v => createHash('sha256').update(v).digest('hex');
export const contractDigest = v => hashBytes(JSON.stringify(canonical(v)) ?? 'undefined');
const verifyProfiles = ['quick', 'targeted', 'full', 'regression'];
export const reviewProfiles = ['lightweight', 'targeted', 'strict', 'adversarial'];
export const reviewAxes = ['standards', 'contract', 'security', 'testing', 'docs', 'gate-integrity', 'adversarial', 'performance', 'migration', 'state-machine', 'api-contract', 'ui-design', 'simplification'];
const core = ['standards', 'contract', 'gate-integrity'];
const strict = [...core, 'security', 'testing', 'docs'];
const contractKeys = ['featureSpecDigest', 'taskPlanDigest', 'bugDigest', 'mvpDigest', 'prototypeBaselineDigest'];
const keysOnly = (value, allowed) => object(value) && Object.keys(value).every(k => allowed.includes(k));
const records = index => Array.isArray(index) ? index : Array.isArray(index?.evidence) ? index.evidence : [index];

// The fingerprint is the full raw Git object/mode/path change inventory, NOT
// a platform diff preview or a hash of file counts. Reviewers still read full
// textual diffs. Binary, rename (as delete/add), and gitlink changes are bound.
export function observeReviewRange(root, baseSha, candidateSha, env = process.env) {
  if (!sha(baseSha) || !sha(candidateSha)) throw new Error('REVIEW_RANGE_REQUIRES_FULL_SHA');
  const git = args => {
    const result = spawnSync('git', ['-C', root, ...args], {
      env: projectGitEnvironment(env), timeout: 10000, maxBuffer: 16 * 1024 * 1024,
      shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore']
    });
    if (result.error || result.status !== 0) throw new Error('REVIEW_RANGE_UNAVAILABLE');
    return result.stdout;
  };
  for (const value of [baseSha, candidateSha]) {
    if (git(['rev-parse', '--verify', '--end-of-options', value + '^{commit}']).toString().trim() !== value) throw new Error('REVIEW_RANGE_NOT_COMMIT');
  }
  const mergeBaseSha = git(['merge-base', '--all', baseSha, candidateSha]).toString().trim();
  if (!sha(mergeBaseSha)) throw new Error('REVIEW_RANGE_AMBIGUOUS_MERGE_BASE');
  const bytes = git(['diff', '--raw', '-z', '--no-abbrev', '--no-renames', '--no-ext-diff', '--no-textconv', '--ignore-submodules=none', '--no-relative', mergeBaseSha, candidateSha, '--']);
  if (!bytes.length) throw new Error('REVIEW_RANGE_EMPTY');
  return { baseSha, candidateSha, mergeBaseSha, diffDigest: hashBytes(bytes) };
}

export function verifyHandoffErrors(index, { candidate, root, expectedContracts } = {}) {
  const h = index?.verificationHandoff;
  if (!object(h)) return ['verificationHandoff is required'];
  const errors = [];
  if (h.contract !== 'verify-handoff/v1' || !text(h.runId) || !text(h.repositoryId) || !verifyProfiles.includes(h.profile)) errors.push('invalid Verify handoff identity/profile');
  if (![h.baseSha, h.candidateSha, h.mergeBaseSha].every(sha) || (candidate !== undefined && h.candidateSha !== candidate)) errors.push('Verify handoff candidate/base mismatch');
  if (![h.diffDigest, h.evidenceDigest, h.policyDigest, h.environmentDigest].every(digest)) errors.push('Verify handoff digests are required');
  if (!keysOnly(h.contracts, contractKeys) || Object.values(h.contracts || {}).some(v => !digest(v))) errors.push('invalid Verify contract digests');
  if (expectedContracts) for (const [key, value] of Object.entries(expectedContracts)) {
    if (h.contracts?.[key] !== value) errors.push('Verify handoff does not bind current ' + key);
  }
  if (h.baseline !== null && !object(h.baseline)) errors.push('baseline must be an explicit object or null');
  if (h.profile === 'regression' && (!text(h.baseline?.ref) || !digest(h.baseline?.digest))) errors.push('regression handoff requires retained baseline ref/digest');
  if (h.baseline !== null && (!text(h.baseline?.ref) || !digest(h.baseline?.digest))) errors.push('baseline requires retained ref/digest');
  const evidence = records(index);
  if (!Array.isArray(index?.evidence) || !evidence.length || evidence.some(e => !object(e) || !text(e.evidenceId) || e.sourceRevision !== h.candidateSha)) errors.push('handoff requires same-candidate evidence array');
  const ids = new Map(evidence.filter(object).map(e => [e.evidenceId, e]));
  if (ids.size !== evidence.length || h.evidenceDigest !== contractDigest(evidence)) errors.push('Verify handoff evidence digest/identity mismatch');
  if (!Array.isArray(h.acceptanceMatrix) || !h.acceptanceMatrix.length) errors.push('Verify handoff requires a derived acceptance matrix');
  else {
    const rows = new Set(), referenced = new Set();
    for (const row of h.acceptanceMatrix) {
      if (!object(row) || !text(row.id) || rows.has(row.id) || typeof row.required !== 'boolean' || !unique(row.evidenceIds) || !unique(row.acceptanceRefs)) { errors.push('invalid Verify matrix row'); continue; }
      rows.add(row.id);
      if (row.required && !row.evidenceIds.length || !row.required && !text(row.reason)) errors.push('Verify matrix row lacks evidence or omission reason');
      const linked = row.evidenceIds.map(id => { referenced.add(id); return ids.get(id); });
      if (linked.some(e => !e)) errors.push('Verify matrix references unknown evidence');
      if (row.required && linked.some(e => e?.required === false)) errors.push('required Verify matrix row cannot depend on optional evidence');
      if (row.required && linked.length && row.acceptanceRefs.some(ac => !linked.some(e => e?.acceptanceRefs?.includes(ac)))) errors.push('Verify matrix acceptance does not match observed evidence');
    }
    for (const e of evidence) if (e?.required !== false && !referenced.has(e?.evidenceId)) errors.push('required evidence is missing from Verify matrix');
  }
  if (h.acceptanceProfile === 'd13.4-core' || h.coreScenarios) {
    if (h.acceptanceProfile !== 'd13.4-core') errors.push('D13.4 core scenarios require the d13.4-core acceptance profile');
    errors.push(...coreScenarioErrors(index, { candidate: h.candidateSha, requirePass: true }));
  }
  if (root && !errors.length) {
    try {
      const observed = observeReviewRange(root, h.baseSha, h.candidateSha);
      if (observed.mergeBaseSha !== h.mergeBaseSha || observed.diffDigest !== h.diffDigest) errors.push('Verify handoff Git range is stale');
    } catch { errors.push('Verify handoff Git range unavailable'); }
  }
  return errors;
}

export function freezeVerifyHandoff(index, { root, baseSha, candidateSha }) {
  if (!object(index?.verificationHandoff) || !Array.isArray(index.evidence)) throw new Error('VERIFY_HANDOFF_INPUT_REQUIRED');
  const h = { ...index.verificationHandoff, contract: 'verify-handoff/v1',
    ...observeReviewRange(root, baseSha, candidateSha), evidenceDigest: contractDigest(index.evidence) };
  const frozen = { ...index, verificationHandoff: h };
  if (verifyHandoffErrors(frozen, { candidate: candidateSha }).length) throw new Error('VERIFY_HANDOFF_INVALID');
  return frozen;
}

export function makeReviewTuple(index, settings) {
  const errors = verifyHandoffErrors(index);
  if (errors.length) throw new Error('VERIFY_HANDOFF_INVALID');
  const h = index.verificationHandoff;
  return { ...settings, contract: 'review-tuple/v1', repositoryId: h.repositoryId,
    baseSha: h.baseSha, candidateSha: h.candidateSha, mergeBaseSha: h.mergeBaseSha,
    diffDigest: h.diffDigest, verificationProfile: h.profile, verifyHandoffDigest: contractDigest(h),
    contractsDigest: contractDigest(h.contracts) };
}

export function reviewBindingErrors(record, index, options = {}) {
  const t = record?.reviewTuple;
  if (!t && !index?.verificationHandoff) return [];
  if (!t || !index?.verificationHandoff) return ['Review and Verify handoff must both carry the enhanced contract'];
  const errors = [...verifyHandoffErrors(index, options), ...verificationContractErrors(index, options)];
  const h = index.verificationHandoff;
  if (object(h)) {
    for (const key of ['repositoryId', 'baseSha', 'candidateSha', 'mergeBaseSha', 'diffDigest']) if (t[key] !== h[key]) errors.push('Review/Verify tuple mismatch: ' + key);
    if (t.verificationProfile !== h.profile || t.verifyHandoffDigest !== contractDigest(h) || t.contractsDigest !== contractDigest(h.contracts)) errors.push('Review is not bound to the retained Verify handoff');
    if (h.contracts?.featureSpecDigest !== undefined && record.featureSpecDigest !== h.contracts.featureSpecDigest) errors.push('Review Feature digest differs from Verify');
  }
  const evidence = records(index);
  if (['PASS','WAIVED'].includes(record.result) && record.next === 'dev-ship' &&
    (!evidence.some(e => e?.required !== false && e?.status === 'PASS') || evidence.some(e => e?.required !== false && e?.status !== 'PASS'))) errors.push('Review cannot authorize ship without passing required Verify evidence');
  return errors;
}

export function reviewTupleGitErrors(record, root) {
  const t = record?.reviewTuple;
  if (!t) return [];
  try {
    const actual = observeReviewRange(root, t.baseSha, t.candidateSha);
    return actual.mergeBaseSha === t.mergeBaseSha && actual.diffDigest === t.diffDigest ? [] : ['Review tuple Git range is stale'];
  } catch { return ['Review tuple Git range unavailable']; }
}

export function reviewRelationErrors(record, previous) {
  const t = record.reviewTuple, p = previous.reviewTuple;
  if (!t && !p) return [];
  if (!t || !p) return ['enhanced incremental Review requires an enhanced initial chain'];
  // Changed contract, policy, base, profile or required axes needs a complete
  // new review with explicit reconciliation of old findings. Candidate and
  // verification evidence can change through the existing incremental chain.
  for (const key of ['repositoryId', 'baseSha', 'mergeBaseSha', 'contractsDigest', 'profile', 'verificationProfile', 'rulesetDigest', 'policyDigest', 'requiredAxes', 'omittedAxes']) {
    if (contractDigest(t[key]) !== contractDigest(p[key])) return ['Review boundary changed; a complete initial review is required: ' + key];
  }
  return [];
}

export function reviewTupleErrors(record) {
  const t = record?.reviewTuple;
  if (!t) return record?.reviewers !== undefined || record?.claimDecisions !== undefined ? ['enhanced reviewer evidence requires reviewTuple'] : [];
  const errors = [];
  if (!object(t) || t.contract !== 'review-tuple/v1' || !text(t.repositoryId) || !text(t.riskReason) ||
    !reviewProfiles.includes(t.profile) || !verifyProfiles.includes(t.verificationProfile) ||
    ![t.baseSha, t.candidateSha, t.mergeBaseSha].every(sha) ||
    ![t.diffDigest, t.verifyHandoffDigest, t.contractsDigest, t.rulesetDigest, t.policyDigest].every(digest)) return ['invalid immutable Review tuple'];
  if (record.sourceRevision !== t.candidateSha || record.scope?.mode !== 'range' ||
    (record.reviewRelation?.kind === 'initial' && record.scope.base !== t.baseSha)) errors.push('Review scope must cover the delivery range (or exact incremental frontier)');
  const required = t.requiredAxes;
  const minimum = t.profile === 'strict' ? strict : t.profile === 'adversarial' ? [...strict, 'adversarial'] : core;
  if (!unique(required) || required.some(a => !reviewAxes.includes(a)) || minimum.some(a => !required.includes(a)) ||
    !keysOnly(t.omittedAxes, reviewAxes) || reviewAxes.some(a => required.includes(a) ? Object.hasOwn(t.omittedAxes, a) : !text(t.omittedAxes[a]))) errors.push('Review axes require risk-appropriate coverage and explicit omissions');
  if (!Array.isArray(record.reviewers) || !Array.isArray(record.claimDecisions)) return [...errors, 'Review requires reviewer receipts and claim decisions'];
  const tupleDigest = contractDigest(t), reviewers = new Map(), claims = new Map(), covered = new Set(), axes = new Set();
  const reviewPaths = new Set((record.fileCoverage || []).filter(x => x.status === 'reviewed').map(x => x.path));
  const findingIds = new Set(record.findings.map(f => f.id));
  for (const r of record.reviewers) {
    if (!object(r) || !text(r.id) || reviewers.has(r.id) || r.tupleDigest !== tupleDigest ||
      !['host','manual','ocr'].includes(r.provider) || !['local','cnb'].includes(r.executor) ||
      !['self','fresh-context','distinct-model'].includes(r.independence) ||
      !['COMPLETE','PARTIAL','FAILED','BLOCKED','NOT_RUN'].includes(r.status) ||
      !unique(r.paths) || r.paths.some(f => !reviewPaths.has(f)) || !unique(r.axes) || r.axes.some(a => !reviewAxes.includes(a)) ||
      !unique(r.claimIds) || !unique(r.evidence) || (r.status === 'COMPLETE' ? !r.evidence.length : !text(r.reason))) {
      errors.push('invalid reviewer receipt or mismatched tuple'); continue;
    }
    if (r.executor === 'cnb' && (!text(r.buildId) || !text(r.pipelineId) || !digest(r.artifactDigest))) errors.push('CNB reviewer requires build/pipeline and artifact digest');
    reviewers.set(r.id, r);
    for (const id of r.claimIds) claims.set(r.id + '\0' + id, false);
    if (r.status === 'COMPLETE') {
      for (const f of r.paths) covered.add(f);
      for (const a of r.axes) axes.add(a);
    }
  }
  const mapped = new Set(record.reviewRelation?.carriedForwardFindings || []);
  for (const d of record.claimDecisions) {
    const key = d?.reviewerId + '\0' + d?.claimId;
    if (!claims.has(key) || claims.get(key) || !['confirmed','rejected','uncertain','deferred','waived'].includes(d.disposition) ||
      !text(d.reason) || !unique(d.evidence) || !d.evidence.length) { errors.push('invalid, duplicate or unknown finding disposition'); continue; }
    claims.set(key, true);
    if (d.disposition === 'rejected') {
      if (d.findingId !== undefined) errors.push('rejected claim cannot silently remain an active finding');
    } else if (!findingIds.has(d.findingId)) errors.push('unresolved claim must retain its canonical finding');
    else {
      mapped.add(d.findingId);
      if (d.disposition === 'waived' && record.result !== 'WAIVED') errors.push('waived claim requires a WAIVED Review Record');
    }
  }
  if ([...claims.values()].some(v => !v) || [...findingIds].some(id => !mapped.has(id))) errors.push('Review findings/claims are not fully reconciled');
  if (['PASS','WAIVED'].includes(record.result)) {
    if ([...reviewPaths].some(f => !covered.has(f)) || !Array.isArray(required) || required.some(a => !axes.has(a))) errors.push('accepted Review requires complete reviewer file and axis coverage');
    if (record.skippedFiles.length) errors.push('enhanced Review cannot waive missing required file coverage');
    const independent = [...reviewers.values()].filter(r => r.status === 'COMPLETE' && r.independence !== 'self');
    if (['strict','adversarial'].includes(t.profile) && [...reviewPaths].some(f=>!independent.some(r=>r.paths.includes(f)&&r.axes.length))) errors.push('strict Review requires independent reviewer evidence for every reviewed path');
    if (t.profile === 'adversarial' && !independent.some(r => r.axes.includes('adversarial') && r.paths.length)) errors.push('adversarial Review requires a completed independent adversarial pass');
    if (record.result === 'WAIVED' && (record.waiver?.tupleDigest !== tupleDigest ||
      !unique(record.waiver?.findingIds) || record.findings.some(f => ['critical','high'].includes(f.severity) && !record.waiver.findingIds.includes(f.id)))) errors.push('enhanced waiver must bind tuple and blocking findings');
  }
  return errors;
}

function main() {
  const args = process.argv.slice(2), o = {};
  for (let i = 0; i < args.length; i += 2) {
    const k = args[i], v = args[i+1];
    if (!['--mode','--file','--settings','--record','--root','--base','--candidate'].includes(k) || !v || v.startsWith('--') || Object.hasOwn(o,k)) throw new Error('REVIEW_CONTRACT_INVALID_OPTIONS');
    o[k] = v;
  }
  const root = o['--root'] ? resolveProjectRoot({cwd: path.resolve(o['--root']), env: {...process.env, AIB_PROJECT_ROOT: undefined}}) : resolveProjectRoot();
  const load = f => parseContractJSON(fs.readFileSync(path.resolve(f),'utf8'));
  let result;
  switch (o['--mode']) {
    case 'range': result = observeReviewRange(root, o['--base'], o['--candidate']); break;
    case 'freeze': result = freezeVerifyHandoff(load(o['--file']), {root, baseSha:o['--base'], candidateSha:o['--candidate']}); break;
    case 'tuple': result = makeReviewTuple(load(o['--file']), load(o['--settings'])); break;
    case 'check': {
      const record = load(o['--record']), index = load(o['--file']);
      const errors = [...reviewBindingErrors(record,index,{root,candidate:o['--candidate']}), ...reviewTupleErrors(record)];
      result = {status:errors.length ? 'BLOCKED' : 'PASS', validationScope:'review-binding', hostVerification:'NOT_RUN', errors};
      if (errors.length) process.exitCode=1;
      break;
    }
    default: throw new Error('REVIEW_CONTRACT_MODE_REQUIRED');
  }
  console.log(JSON.stringify(result));
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { main(); } catch { console.log(JSON.stringify({status:'BLOCKED',error:'REVIEW_CONTRACT_INVALID_OR_UNAVAILABLE'})); process.exitCode=1; }
}
