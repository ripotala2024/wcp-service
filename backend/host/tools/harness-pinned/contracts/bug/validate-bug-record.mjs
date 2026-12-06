#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { validateEvidenceRecord } from '../evidence/validate-evidence.mjs';
import { parseContractJSON } from '../../scripts/lib/contract-json.mjs';
import { debugV2Errors, validateBugOrigin } from './debug-contract.mjs';

const schema = JSON.parse(fs.readFileSync(new URL('./bug-record.schema.json', import.meta.url), 'utf8'));
const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const sha = value => typeof value === 'string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(value);
const timestamp = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value));
const statuses = new Set(['PASS', 'FAIL', 'SKIPPED', 'NOT_RUN', 'BLOCKED']);

export function extractBugRecord(text) {
  if (typeof text !== 'string') throw new Error('BUG_RECORD_INPUT_NOT_TEXT');
  let body = text;
  if (!text.trimStart().startsWith('{')) {
    const starts = [...text.matchAll(/<!--\s*AIB_BUG_RECORD_START\s*-->/gi)];
    const ends = [...text.matchAll(/<!--\s*AIB_BUG_RECORD_END\s*-->/gi)];
    if (!starts.length && !ends.length) throw new Error('BUG_RECORD_JSON_BLOCK_MISSING');
    if (starts.length !== 1 || ends.length !== 1 || starts[0].index >= ends[0].index) throw new Error('BUG_RECORD_JSON_BLOCK_AMBIGUOUS');
    const match = text.slice(starts[0].index + starts[0][0].length, ends[0].index).trim().match(/^```json\s*\n([\s\S]*?)\n```$/i);
    if (!match || /```/.test(match[1])) throw new Error('BUG_RECORD_JSON_BLOCK_AMBIGUOUS');
    body = match[1];
  }
  try { return parseContractJSON(body); } catch { throw new Error('BUG_RECORD_JSON_INVALID'); }
}

function secretErrors(value, location = '$') {
  const errors = [];
  if (typeof value === 'string') {
    if (/\bBearer\s+(?!\$|<REDACTED>|\[REDACTED\])[^\s"']{8,}/i.test(value) || /\b(?:password|secret|api[_-]?key|access[_-]?token)\s*[=:]\s*["']?(?!\$|<REDACTED>|\[REDACTED\]|present\b|missing\b)[A-Za-z0-9_./+-]{8,}/i.test(value)) errors.push(`${location}: redact credential-bearing text before validation`);
  } else if (Array.isArray(value)) value.forEach((item, index) => errors.push(...secretErrors(item, `${location}[${index}]`)));
  else if (object(value)) for (const [key, child] of Object.entries(value)) {
    if (/^(?:password|secret|api[_-]?key|access[_-]?token|token|cookie|authorization)$/i.test(key) && !['<REDACTED>', '[REDACTED]', 'present', 'missing', 'configured', null].includes(child)) errors.push(`${location}: credential fields must contain only a redaction or presence marker`);
    else errors.push(...secretErrors(child, `${location}.${key}`));
  }
  return errors;
}

export function validateBugRecord(value, { originIndex } = {}) {
  if (!object(value)) return { status: 'BLOCKED', validationScope: 'machine-contract', errors: ['Bug Record must be an object'], repairEvidenceComplete: false, liveVerificationStatus: 'NOT_RUN' };
  const errors = [];
  for (const key of schema.required) if (!Object.hasOwn(value, key)) errors.push(`${key}: required`);
  for (const key of ['bugRef', 'symptom', 'minimalRepro']) if (!nonempty(value[key])) errors.push(`${key}: required nonempty string`);
  if (!['dev-debug/v1','dev-debug/v2'].includes(value.contractVersion)) errors.push('contractVersion: expected dev-debug/v1 or v2');
  if (value.statusAuthority !== 'Plane / Agent-OS') errors.push('statusAuthority: expected Plane / Agent-OS');
  if (!schema.properties.category.enum.includes(value.category) || (value.contractVersion === 'dev-debug/v1' && ['migration','concurrency','intermittent','security','data','timeout','partial-failure'].includes(value.category))) errors.push('category: unsupported category');
  if (!schema.properties.severity.enum.includes(value.severity)) errors.push('severity: unsupported severity');
  if (!statuses.has(value.status)) errors.push('status: unsupported evidence snapshot');
  if (!sha(value.sourceCommit) && value.sourceCommit !== 'NO_VCS') errors.push('sourceCommit: expected full canonical commit or NO_VCS');
  if (!timestamp(value.createdAt)) errors.push('createdAt: expected ISO-8601 timestamp with timezone');
  if (!object(value.environment)) errors.push('environment: expected object');
  for (const key of ['hypotheses', 'probes', 'remainingRisk']) if (!Array.isArray(value[key])) errors.push(`${key}: expected array`);
  for (const key of ['reproductionEvidence', 'regressionEvidence']) {
    if (!Array.isArray(value[key])) errors.push(`${key}: expected array`);
    else value[key].forEach((item, index) => {
      const candidate = key === 'regressionEvidence' ? value.fixCommit : value.sourceCommit;
      errors.push(...validateEvidenceRecord(item, sha(candidate) ? { candidate } : {}).map(error => `${key}[${index}]: ${error}`));
    });
  }
  const observed = Array.isArray(value.reproductionEvidence) && value.reproductionEvidence.some(item => object(item) && ['PASS', 'FAIL'].includes(item.status));
  if (value.rootCause !== null && !nonempty(value.rootCause)) errors.push('rootCause: expected nonempty finding or null');
  if (value.rootCause !== null && !observed) errors.push('rootCause: requires observed reproduction evidence');
  if (value.fixCommit !== null && !sha(value.fixCommit)) errors.push('fixCommit: expected full canonical commit or null');
  if (value.fixCommit !== null && !nonempty(value.rootCause)) errors.push('fixCommit: cannot record repair without a diagnosed root cause');
  if (value.status === 'PASS' && !nonempty(value.rootCause)) errors.push('PASS: requires an evidence-backed root cause');
  const regression = Array.isArray(value.regressionEvidence) ? value.regressionEvidence : [];
  const repaired = sha(value.fixCommit) && (value.contractVersion === 'dev-debug/v2' ? regression.some(item => object(item) && item.required !== false && item.status === 'PASS') && regression.every(item => object(item) && (item.status === 'PASS' || (item.required === false && nonempty(item.reason)))) : regression.length > 0 && regression.every(item => object(item) && item.status === 'PASS'));
  if (value.status === 'PASS' && value.fixCommit !== null && !repaired) errors.push('PASS repair: requires passing regression evidence with no unverified required regression');
  const ids = [...(Array.isArray(value.reproductionEvidence) ? value.reproductionEvidence : []), ...(Array.isArray(value.regressionEvidence) ? value.regressionEvidence : [])].filter(object).map(item => item.evidenceId).filter(nonempty);
  if (new Set(ids).size !== ids.length) errors.push('evidenceId: duplicate evidence IDs');
  errors.push(...debugV2Errors(value, validateEvidenceRecord));
  errors.push(...secretErrors(value));
  if (value.contractVersion === 'dev-debug/v2' && originIndex !== undefined) errors.push(...validateBugOrigin(value, originIndex));
  return { status: errors.length ? 'BLOCKED' : 'PASS', validationScope: 'machine-contract', recordStatus: value.status, ...(value.contractVersion === 'dev-debug/v2' ? { originVerificationStatus: value.originObservationRef?.kind === 'verify-ci' && originIndex === undefined ? 'NOT_RUN' : errors.length ? 'BLOCKED' : 'PASS' } : {}), errors, repairEvidenceComplete: Boolean(!errors.length && repaired && value.status === 'PASS'), liveVerificationStatus: 'NOT_RUN' };
}

function main() {
  const args = process.argv.slice(2), options = {};
  for (let i=0; i<args.length; i+=2) {
    const k=args[i], v=args[i+1];
    if (!['--file','--origin-index'].includes(k) || !v || v.startsWith('--') || Object.hasOwn(options,k)) throw new Error('Use --file <bug-record.md|record.json> [--origin-index <evidence.json>]');
    options[k]=v;
  }
  if (!options['--file']) throw new Error('Use --file <bug-record.md|record.json> [--origin-index <evidence.json>]');
  const record = extractBugRecord(fs.readFileSync(path.resolve(options['--file']), 'utf8'));
  const originIndex = options['--origin-index'] ? parseContractJSON(fs.readFileSync(path.resolve(options['--origin-index']), 'utf8')) : undefined;
  const result = validateBugRecord(record, { originIndex });
  if (record.contractVersion === 'dev-debug/v2' && record.originObservationRef?.kind === 'verify-ci' && originIndex === undefined) {
    result.errors.push('retained Verify CI origin index required for handoff');
    result.status = 'BLOCKED'; result.repairEvidenceComplete = false;
  }
  console.log(JSON.stringify(result));
  process.exitCode = result.status === 'PASS' ? 0 : 1;
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { main(); } catch (error) { console.log(JSON.stringify({ status: 'BLOCKED', validationScope: 'machine-contract', errors: [error.code || (/^BUG_RECORD_|^Use --file/.test(error.message) ? error.message : 'BUG_RECORD_READ_FAILED')] })); process.exitCode = 1; }
}
