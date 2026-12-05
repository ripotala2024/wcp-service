#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { validateSchema } from '../review/validate-review.mjs';
import { verifyHandoffErrors } from '../review/review-contract.mjs';
import { verificationContractErrors } from '../verification/verify-contract.mjs';
import { debugEvidenceErrors, candidateRegressionErrors, validateBugOrigin } from '../bug/debug-contract.mjs';
import { hashBytes } from '../review/review-contract.mjs';
import { parseContractJSON } from '../../scripts/lib/contract-json.mjs';
import { extractFeatureSpec, validateFeature, featureEvidenceRequirements, validateFeatureEvidenceLinks } from '../feature/validate-feature.mjs';

const schema = JSON.parse(fs.readFileSync(new URL('./evidence.schema.json', import.meta.url), 'utf8'));
const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const revision = value => typeof value === 'string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(value);
const commandKinds = new Set(['formatter', 'lint', 'typecheck', 'unit-test', 'test', 'build', 'api', 'integration', 'smoke', 'static']);

export function evidenceRecords(value) {
  return Array.isArray(value) ? value : value && Array.isArray(value.evidence) ? value.evidence : [value];
}

export function validateEvidenceRecord(record, { candidate, now = new Date() } = {}) {
  const errors = validateSchema(record, schema);
  if (errors.length) return errors;
  for (const field of ['evidenceId', 'kind', 'commandOrUrl']) if (!nonempty(record[field])) errors.push(`${field}: required`);
  if (candidate !== undefined && (!revision(candidate) || record.sourceRevision !== candidate)) errors.push('evidence is stale for the candidate');
  const observed = Date.parse(record.observedAt);
  if (!Number.isFinite(observed) || observed > now.getTime()) errors.push('observedAt: invalid or future observation');
  if (record.artifacts.some(value => !nonempty(value))) errors.push('artifacts: nonempty references required');
  if (record.featureSpecDigest !== undefined && (typeof record.featureSpecDigest !== 'string' || !/^[a-f0-9]{64}$/.test(record.featureSpecDigest))) errors.push('featureSpecDigest: expected SHA-256');
  if ((record.taskRef !== undefined || record.taskPlanDigest !== undefined) && (!nonempty(record.taskRef) || typeof record.taskPlanDigest!=='string' || !/^[a-f0-9]{64}$/.test(record.taskPlanDigest) || !record.featureSpecDigest)) errors.push('task evidence requires taskRef, taskPlanDigest and featureSpecDigest');
  if (record.targetProfile !== undefined && !['pc','mobile-web','wechat-mini-program','dingtalk-mini-program'].includes(record.targetProfile)) errors.push('targetProfile: unsupported profile');
  if (record.status==='PASS' && ['wechat-mini-program','dingtalk-mini-program'].includes(record.targetProfile) && (record.kind!=='mini-program' || !nonempty(record.observation))) errors.push('mini-program PASS requires observed platform runtime evidence');
  if (record.acceptanceRefs && (new Set(record.acceptanceRefs).size !== record.acceptanceRefs.length || record.acceptanceRefs.some(value => !nonempty(value)))) errors.push('acceptanceRefs: unique nonempty references required');
  if (record.status !== 'PASS' && !nonempty(record.reason)) errors.push(`${record.status} evidence requires a reason`);
  if (record.required === false && !nonempty(record.reason)) errors.push('optional evidence requires an applicability reason');
  if (record.status === 'FAIL') {
    if (!record.artifacts.length) errors.push('FAIL evidence requires retained observations');
    if (commandKinds.has(record.kind)) {
      const exited = Number.isInteger(record.exitCode) && record.exitCode >= 0 && (record.exitCode !== 0 || nonempty(record.observation));
      if (!exited && !record.timedOut && !nonempty(record.signal)) errors.push('FAIL command evidence requires an observed execution result');
    } else if (!nonempty(record.observation)) errors.push('FAIL interaction evidence requires an observation');
  }
  if (record.status === 'PASS') {
    if (!record.artifacts.length) errors.push('PASS evidence requires retained artifacts');
    if (record.timedOut || record.signal || (record.exitCode !== undefined && record.exitCode !== 0)) errors.push('PASS evidence cannot contain a failed or incomplete execution');
    if (commandKinds.has(record.kind) && record.exitCode !== 0) errors.push('PASS command evidence requires exitCode 0');
    if (!commandKinds.has(record.kind) && record.kind !== 'ci' && !nonempty(record.observation)) errors.push('PASS interaction evidence requires an observation');
    if (record.kind === 'ci') {
      const ci = record.ci;
      if (!ci || !nonempty(ci.provider) || !nonempty(ci.runId) || ci.headSha !== record.sourceRevision
        || ci.status !== 'completed' || ci.conclusion !== 'success') errors.push('PASS CI requires a completed successful run on the candidate');
      const required = ci?.requiredChecks, checks = ci?.checks;
      if (!Array.isArray(required) || !required.length || required.some(value => !nonempty(value)) || new Set(required).size !== required.length
        || !Array.isArray(checks) || !checks.length) errors.push('PASS CI requires an explicit complete check inventory');
      else {
        const names = new Set();
        for (const check of checks) {
          if (!check || !nonempty(check.name) || names.has(check.name) || check.headSha !== record.sourceRevision) errors.push('CI check identity or revision is invalid');
          names.add(check?.name);
        }
        for (const name of required) {
          const check = checks.find(item => item?.name === name);
          if (!check || check.status !== 'completed' || check.conclusion !== 'success') errors.push(`required CI check is not successful: ${name}`);
        }
      }
    }
  }
  errors.push(...debugEvidenceErrors(record));
  return errors;
}

export function validateEvidenceIndex(value, options = {}) {
  const records = evidenceRecords(value), errors = [];
  if (!records.length) errors.push('evidence index is empty');
  const ids = new Set();
  records.forEach((record, index) => {
    errors.push(...validateEvidenceRecord(record, options).map(error => `[${index}] ${error}`));
    if (record && ids.has(record.evidenceId)) errors.push('duplicate evidenceId');
    ids.add(record?.evidenceId);
  });
  if (value?.verificationHandoff !== undefined) errors.push(...verifyHandoffErrors(value, options));
  errors.push(...verificationContractErrors(value, options));
  return errors;
}

async function main() {
  const args = process.argv.slice(2), options = {};
  for (let i = 0; i < args.length; i++) {
    const key = args[i];
    if (!['--file', '--candidate', '--feature-spec', '--bug-record', '--origin-index'].includes(key) || options[key] || !args[i + 1] || args[i + 1].startsWith('--')) throw new Error('Use --file <evidence.json> --candidate <full SHA> [--feature-spec <file>]');
    options[key] = args[++i];
  }
  if (!options['--file'] || !revision(options['--candidate'])) throw new Error('--file and --candidate are required');
  const value = parseContractJSON(fs.readFileSync(path.resolve(options['--file']), 'utf8'));
  const errors = validateEvidenceIndex(value, { candidate: options['--candidate'] });
  const records = evidenceRecords(value);
  if (options['--feature-spec']) {
    const body=fs.readFileSync(path.resolve(options['--feature-spec']),'utf8');
    const feature=extractFeatureSpec(body), validation=validateFeature(feature,{body});
    if (validation.status!=='PASS' || feature.contractVersion!=='dev-spec/v1') errors.push('invalid Feature Spec for evidence');
    else {
      errors.push(...validateFeatureEvidenceLinks(records,{specDigest:validation.specDigest,acceptance:featureEvidenceRequirements(body)}));
      for (const ac of validation.acceptanceRefs) if (!records.some(record=>record?.status==='PASS' && record.acceptanceRefs?.includes(ac))) errors.push('Feature acceptance lacks passing evidence');
    }
  }
  if (options['--bug-record']) {
    const {extractBugRecord,validateBugRecord} = await import('../bug/validate-bug-record.mjs');
    const body = fs.readFileSync(path.resolve(options['--bug-record']),'utf8');
    const bug = extractBugRecord(body);
    const origin = options['--origin-index'] ? parseContractJSON(fs.readFileSync(path.resolve(options['--origin-index']),'utf8')) : undefined;
    const checked = validateBugRecord(bug,{originIndex:origin});
    errors.push(...checked.errors.map(e => 'Bug: ' + e));
    if (bug.status !== 'PASS' || !checked.repairEvidenceComplete) errors.push('Bug repair evidence is not complete');
    if (bug.contractVersion === 'dev-debug/v2') {
      if (value.verificationHandoff?.contracts?.bugDigest !== hashBytes(body)) errors.push('Verify does not bind current Bug Record');
      errors.push(...validateBugOrigin(bug,origin), ...candidateRegressionErrors(bug,value,options['--candidate']));
    }
  }
  if (!errors.length && (!records.some(record => record.required !== false && record.status === 'PASS')
    || records.some(record => record.required !== false && record.status !== 'PASS'))) errors.push('required verification evidence is not PASS');
  console.log(JSON.stringify({ status: errors.length ? 'BLOCKED' : 'PASS', validationScope: 'captured-evidence-readiness', hostVerification: 'NOT_RUN', errors }));
  process.exitCode = errors.length ? 1 : 0;
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(error => { console.log(JSON.stringify({ status: 'BLOCKED', errors: [error instanceof SyntaxError ? 'INVALID_JSON' : error.code || error.message] })); process.exitCode = 1; });
}
