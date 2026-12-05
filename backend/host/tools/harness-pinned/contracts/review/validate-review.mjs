#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { validateSchema as validateContractSchema } from '../lib/schema-validation.mjs';
import { parseContractJSON } from '../../scripts/lib/contract-json.mjs';
import { reviewTupleErrors, reviewRelationErrors, reviewBindingErrors, reviewTupleGitErrors } from './review-contract.mjs';
import { resolveProjectRoot } from '../../scripts/lib/project-storage.mjs';

const schema = JSON.parse(fs.readFileSync(new URL('./review-record.schema.json', import.meta.url), 'utf8'));
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const revision = value => typeof value === 'string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(value);

export function validateSchema(value, rule = schema, location = '$') {
  return validateContractSchema(value, rule, location);
}

function recordErrors(record, now, historical = false) {
  const errors = validateSchema(record);
  if (errors.length) return errors;
  for (const key of ['reviewId', 'rulesetVersion', 'sourceRevision']) if (!nonempty(record[key])) errors.push(`${key}: required`);
  const dispositions = { PASS: 'accepted', WAIVED: 'waived', FAIL: 'fix-required', BLOCKED: 'blocked', NOT_RUN: 'not-run' };
  if (record.disposition !== dispositions[record.result]) errors.push('result and disposition disagree');
  if (record.reviewedFiles + record.skippedFiles.length !== record.reviewableFiles) errors.push('file coverage is incomplete or duplicated');
  if (new Set(record.skippedFiles.map(item => item.path)).size !== record.skippedFiles.length) errors.push('duplicate skipped file');
  for (const item of record.skippedFiles) if (!nonempty(item.path) || !nonempty(item.reason)) errors.push('skipped files require a path and reason');
  for (const finding of record.findings) if (!nonempty(finding.id) || !nonempty(finding.classification) || finding.evidence.length === 0 || finding.evidence.some(value => !nonempty(value))) errors.push('findings require identity, classification and evidence');
  if (new Set(record.findings.map(item => item.id)).size !== record.findings.length) errors.push('duplicate finding id');
  if (['PASS', 'WAIVED'].includes(record.result) && record.reviewableFiles === 0) errors.push('accepted reviews require a nonempty candidate');
  if (record.result === 'PASS' && (record.skippedFiles.length || record.findings.some(item => ['critical', 'high'].includes(item.severity)))) errors.push('PASS requires complete coverage and no critical/high findings');
  if (record.result === 'WAIVED') {
    const waiver = record.waiver;
    for (const key of ['reason', 'scope', 'approvedBy', 'approvedAt']) if (!nonempty(waiver[key])) errors.push(`waiver.${key}: required`);
    const approved = Date.parse(waiver.approvedAt);
    if (!Number.isFinite(approved) || approved > now.getTime()) errors.push('waiver approval time is invalid or in the future');
    if (waiver.expiresAt !== undefined) {
      const expiry = Date.parse(waiver.expiresAt);
      if (!Number.isFinite(expiry) || (!historical && expiry <= now.getTime()) || expiry < approved) errors.push('waiver is expired or has an invalid expiry');
    }
  }
  if (record.scope.mode !== 'workspace') {
    if (!revision(record.sourceRevision)) errors.push('sourceRevision must be a full commit SHA');
    if (record.scope.mode === 'commit' && record.scope.commit !== record.sourceRevision) errors.push('scope.commit does not match sourceRevision');
    if (record.scope.mode === 'range' && (record.scope.head !== record.sourceRevision || !revision(record.scope.base))) errors.push('scope range is not pinned to sourceRevision and base');
  }
  if (record.reviewRelation.kind === 'incremental') {
    const relation = record.reviewRelation;
    for (const key of ['previousReviewId', 'baseReviewId', 'changedSince']) if (!nonempty(relation[key])) errors.push(`reviewRelation.${key}: required`);
    if (record.scope.mode !== 'range') errors.push('incremental reviews must cover the full range from changedSince to sourceRevision');
    if (record.scope.mode === 'range' && record.scope.base !== relation.changedSince) errors.push('incremental range must start at changedSince');
    const carried = relation.carriedForwardFindings || [];
    const resolved = relation.resolvedFindings || [];
    if (carried.some(id => !nonempty(id)) || new Set(carried).size !== carried.length) errors.push('carried findings require unique nonempty ids');
    if (new Set(resolved.map(item => item.id)).size !== resolved.length) errors.push('duplicate resolved finding id');
    for (const item of resolved) {
      if (!nonempty(item.id) || !nonempty(item.reason) || !item.evidence.length || item.evidence.some(value => !nonempty(value))) errors.push('resolved findings require identity, reason and verification evidence');
      if (item.verifiedAtRevision !== record.sourceRevision) errors.push('resolved finding evidence must identify the current reviewed revision');
    }
  }
  errors.push(...reviewTupleErrors(record));
  return errors;
}

function relationErrors(record, previous) {
  const errors = [];
  const relation = record.reviewRelation;
  if (record.reviewId === previous.reviewId) errors.push('incremental review identity mismatch');
  const baseId = previous.reviewRelation.kind === 'initial' ? previous.reviewId : previous.reviewRelation.baseReviewId;
  if (relation.baseReviewId !== baseId) errors.push('incremental baseReviewId mismatch');
  if (relation.changedSince !== previous.sourceRevision || !revision(relation.changedSince)) errors.push('incremental changedSince must identify the previous reviewed commit');
  if (['BLOCKED', 'NOT_RUN'].includes(previous.result) || previous.skippedFiles.length || previous.scope.mode === 'workspace') errors.push('incremental review requires a complete, committed previous review; run an initial review for uncovered files');
  const prior = new Map(previous.findings.map(item => [item.id, item]));
  const current = new Map(record.findings.map(item => [item.id, item]));
  const carried = new Set(relation.carriedForwardFindings || []);
  const resolved = new Set((relation.resolvedFindings || []).map(item => item.id));
  for (const id of carried) {
    if (!prior.has(id) || !current.has(id)) errors.push(`carried finding ${id} must exist in both records`);
    else if (prior.get(id).severity !== current.get(id).severity) errors.push(`carried finding ${id} cannot silently change severity`);
    if (resolved.has(id)) errors.push(`finding ${id} cannot be both carried and resolved`);
  }
  for (const id of resolved) {
    if (!prior.has(id)) errors.push(`resolved finding ${id} is absent from the previous record`);
    if (current.has(id)) errors.push(`resolved finding ${id} remains in current findings`);
  }
  for (const id of prior.keys()) if (!carried.has(id) && !resolved.has(id)) errors.push(`previous finding ${id} must be carried or explicitly resolved`);
  errors.push(...reviewRelationErrors(record, previous));
  return errors;
}

export function validateReviewRecord(record, { candidate, candidateFiles, previousRecord, previousRecords = [], now = new Date(), historical = false } = {}) {
  const errors = recordErrors(record, now, historical);
  if (errors.length) return { status: 'BLOCKED', errors };
  const history = new Map();
  for (const item of [...previousRecords, ...(previousRecord ? [previousRecord] : [])]) {
    if (!object(item) || !nonempty(item.reviewId)) { errors.push('invalid previous Review Record identity'); continue; }
    if (history.has(item.reviewId)) errors.push('duplicate previous Review Record identity');
    history.set(item.reviewId, item);
  }
  const visited = new Set([record.reviewId]);
  let current = record;
  while (current.reviewRelation.kind === 'incremental') {
    const previous = history.get(current.reviewRelation.previousReviewId);
    if (!previous) { errors.push('incremental review requires the previous Review Record chain back to the initial review'); break; }
    if (visited.has(previous.reviewId)) { errors.push('cyclic incremental Review Record chain'); break; }
    visited.add(previous.reviewId);
    const invalid = recordErrors(previous, now, true);
    if (invalid.length) { errors.push(...invalid.map(error => `previous ${previous.reviewId}: ${error}`)); break; }
    errors.push(...relationErrors(current, previous));
    current = previous;
  }
  if (candidate !== undefined) {
    if (!revision(candidate)) errors.push('candidate must be a full commit SHA');
    if (record.sourceRevision !== candidate) errors.push('Review Record is stale for this candidate');
    if (record.scope.mode === 'workspace') errors.push('workspace review must be bound to a committed candidate before shipping');
    if (!['PASS', 'WAIVED'].includes(record.result) || record.next !== 'dev-ship') errors.push('Review Record does not authorize the ship handoff');
  }
  if (candidateFiles !== undefined) {
    if (!Array.isArray(candidateFiles)) return { status: 'BLOCKED', errors: [...errors, 'candidateFiles must be an array'] };
    const covered = record.fileCoverage || [];
    const excluded = record.excludedFiles || [];
    const actual = new Set(candidateFiles);
    const paths = [...covered, ...excluded].map(item => item.path);
    if (!Array.isArray(candidateFiles) || !actual.size || paths.length !== actual.size
      || new Set(paths).size !== paths.length || paths.some(file => !actual.has(file))) errors.push('Review file ledger does not cover the actual Git candidate');
    if (covered.length !== record.reviewableFiles || covered.filter(item => item.status === 'reviewed').length !== record.reviewedFiles) errors.push('Review file ledger and coverage counts disagree');
    for (const item of covered) {
      if (!nonempty(item.path) || !['reviewed', 'skipped'].includes(item.status)) errors.push('invalid Review file coverage entry');
      if (item.status === 'skipped' && !record.skippedFiles.some(skip => skip.path === item.path)) errors.push('skipped Review ledger entry is not accounted for');
    }
    for (const item of excluded) if (!nonempty(item.path) || !nonempty(item.reason)) errors.push('excluded files require a path and reason');
  }
  return { status: errors.length ? 'BLOCKED' : 'PASS', reviewId: record.reviewId, result: record.result, errors };
}

function main() {
  const args = process.argv.slice(2);
  const options = { previous: [] };
  for (let i = 0; i < args.length; i++) {
    const match = args[i].match(/^--(record|candidate|previous|evidence|root)(?:=(.*))?$/);
    if (!match) throw new Error('Use --record <review.json> --candidate <commit SHA> [--previous <review.json>]');
    const value = match[2] ?? args[++i];
    if (!value || value.startsWith('--') || (match[1] !== 'previous' && Object.hasOwn(options, match[1]))) throw new Error('Missing or duplicate option');
    if (match[1] === 'previous') options.previous.push(value);
    else options[match[1]] = value;
  }
  if (!options.record || !options.candidate) throw new Error('--record and --candidate are required');
  const record = parseContractJSON(fs.readFileSync(path.resolve(options.record), 'utf8'));
  const previousRecords = options.previous.map(file => parseContractJSON(fs.readFileSync(path.resolve(file), 'utf8')));
  const report = validateReviewRecord(record, { candidate: options.candidate, previousRecords });
  if (record.reviewTuple || options.evidence) {
    const root = options.root ? resolveProjectRoot({cwd:path.resolve(options.root),env:{...process.env,AIB_PROJECT_ROOT:undefined}}) : resolveProjectRoot();
    const evidence = options.evidence ? parseContractJSON(fs.readFileSync(path.resolve(options.evidence), 'utf8')) : undefined;
    report.errors.push(...reviewBindingErrors(record,evidence,{root,candidate:options.candidate}));
    for (const prior of previousRecords) report.errors.push(...reviewTupleGitErrors(prior,root));
    if (report.errors.length) report.status = 'BLOCKED';
  }
  console.log(JSON.stringify(report));
  process.exitCode = report.status === 'PASS' ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { main(); } catch (error) { console.log(JSON.stringify({ status: 'BLOCKED', errors: [error instanceof SyntaxError ? 'INVALID_JSON' : error.code || error.message] })); process.exitCode = 1; }
}
