import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SOURCE_BLOBS } from './reference-import.mjs';
import { COASTAL_FEE_SOURCE } from './coastal-fee-source-audit.mjs';
import { referenceCounts } from './pinned-reference-summary.mjs';

const cli = fileURLToPath(new URL('./pinned-reference-summary.mjs', import.meta.url));

function projections() {
  const disabled = {adoptionAllowed: false, calculationAllowed: false, issueAllowed: false};
  const quota = {...disabled, status: 'REFERENCE_ONLY', quota: {code: '10248', name: 'secret quota'},
    resources: [{basePrice: '876.54'}, {name: 'secret resource'}],
    excludedRows: [{reason: 'BASE_PRICE_PSEUDO_ROW', reportedSubtotal: '1234.56'}]};
  const fees = {...disabled, status: 'STRUCTURE_OK',
    counts: {feeRows: 3, rateProjects: 1, conditionRows: 2, rateCells: 1, categories: 1,
      feeRoots: 2, rateRoots: 1, categoryRoots: 1, unexpected: 'secret extra'},
    candidateDiagnostics: {secret: 'secret diagnostics'}};
  const rates = {...disabled, mode: 'RATE_CANDIDATE_REFERENCE_ONLY', evidenceKind: 'SYNTHETIC_TEST',
    projects: [{}], categories: ['secret category'], cells: [{percentage: '793.10'}]};
  return [quota, fees, rates];
}

function run(args, env) {
  return spawnSync(process.execPath, [cli, ...args], {encoding: 'utf8', env});
}

test('only explicit counts leave the projection', () => {
  assert.deepEqual(referenceCounts(...projections()), {
    quota: {status: 'REFERENCE_ONLY', fileCount: 5, quotaRows: 1, resourceRows: 2, excludedBasePriceRows: 1},
    feeStructure: {status: 'STRUCTURE_OK', fileCount: 11, feeRows: 3, rateProjects: 1, conditionRows: 2,
      rateCells: 1, categories: 1, feeRoots: 2, rateRoots: 1, categoryRoots: 1},
    rateProjection: {status: 'RATE_CANDIDATE_REFERENCE_ONLY', projects: 1, categories: 1, cells: 1}
  });
});

test('rejects inconsistent projection counts, excluded-row role, invalid counts and unsafe flags', () => {
  for (const change of [
    ([,, rates]) => { rates.cells.length = 0; },
    ([quota]) => { quota.excludedRows[0].reason = 'OTHER'; },
    ([, fees]) => { fees.counts.conditionRows = 'secret'; },
    ([, fees]) => { fees.status = 'STRUCTURE_BLOCKED'; },
    ([quota]) => { quota.calculationAllowed = true; },
    ([,, rates]) => { rates.issueAllowed = true; }
  ]) {
    const data = projections();
    change(data);
    assert.throws(() => referenceCounts(...data), /REFERENCE_PROJECTION_(?:MISMATCH|BLOCKED)/);
  }
});

test('CLI rejects CI and missing explicit local mode before opening input', () => {
  for (const [args, env, code] of [
    [['some-private-path'], {}, 'AUTHORIZED_DIRECTORY_REQUIRED'],
    [['--authorized-local-use', 'some-private-path'], {CI: 'true'}, 'PRIVATE_LOCAL_ONLY'],
    [['--authorized-local-use', 'some-private-path'], {GITHUB_ACTIONS: 'true'}, 'PRIVATE_LOCAL_ONLY']
  ]) {
    const result = run(args, env);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    const receipt = JSON.parse(result.stderr);
    assert.equal(receipt.step, 'INPUT');
    assert.equal(receipt.code, code);
    assert.equal(receipt.g05Status, 'NOT_EVALUATED');
    assert.equal(result.stderr.includes('some-private-path'), false);
  }
});

test('native readers reject equal-length synthetic files and emit no paths or mapped values', t => {
  const dir = mkdtempSync(join(tmpdir(), 'private-synthetic-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const names = new Set([...Object.keys(SOURCE_BLOBS), ...Object.keys(COASTAL_FEE_SOURCE)]);
  const inventory = JSON.parse(readFileSync(new URL('./bootstrap-source-inventory.json', import.meta.url), 'utf8'));
  for (const entry of inventory.files) {
    if (names.has(basename(entry.path))) writeFileSync(join(dir, basename(entry.path)), Buffer.alloc(entry.bytes, 65));
  }
  const result = run(['--authorized-local-use', dir], {});
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.deepEqual(JSON.parse(result.stderr), {status: 'BLOCKED', step: 'QUOTA_REFERENCE', code: 'SOURCE_BLOB_MISMATCH',
    databaseWritten: false, adoptionAllowed: false, calculationAllowed: false, issueAllowed: false, g05Status: 'NOT_EVALUATED'});
});
