// Offline aggregate receipt for the existing coastal reference adapters.
import { lstatSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { importPinned, SOURCE_BLOBS, SOURCE_REVISION } from './reference-import.mjs';
import { inspectPinned, COASTAL_FEE_SOURCE } from './coastal-fee-source-audit.mjs';
import { importPinnedRateReference, validateRateReference } from './coastal-rate-reference-store.mjs';

const scope = {
  databaseWritten: false, adoptionAllowed: false, calculationAllowed: false,
  issueAllowed: false, g05Status: 'NOT_EVALUATED'
};

function verifyFileSet(directory) {
  const inventory = JSON.parse(readFileSync(new URL('./bootstrap-source-inventory.json', import.meta.url), 'utf8'));
  const entries = new Map(inventory.files.map(entry => [entry.path, entry]));
  const sources = [...Object.entries(SOURCE_BLOBS),
    ...Object.entries(COASTAL_FEE_SOURCE).map(([name, spec]) => [name, spec.sha])];
  if (inventory.sourceRevision !== SOURCE_REVISION || new Set(sources.map(([name]) => name)).size !== 16) {
    throw new Error('REFERENCE_INVENTORY_MISMATCH');
  }
  for (const [name, sha] of sources) {
    const entry = entries.get('发布数据/标准规则-v0/' + name);
    if (entry?.gitBlob !== sha || entry.role !== 'CANDIDATE_DISABLED') throw new Error('REFERENCE_INVENTORY_MISMATCH');
    const stat = lstatSync(join(directory, name));
    if (!stat.isFile() || stat.size !== entry.bytes) throw new Error('SOURCE_SIZE_OR_TYPE_MISMATCH');
  }
}

// This function projects only counts. Native file provenance is attached by the CLI
// after the pinned readers and reference validators have succeeded.
export function referenceCounts(quota, fees, rates) {
  if (quota.status !== 'REFERENCE_ONLY' || fees.status !== 'STRUCTURE_OK' ||
      rates.mode !== 'RATE_CANDIDATE_REFERENCE_ONLY' ||
      [quota, fees, rates].some(r => r.adoptionAllowed !== false || r.calculationAllowed !== false) ||
      fees.issueAllowed !== false || rates.issueAllowed !== false) throw new Error('REFERENCE_PROJECTION_BLOCKED');
  const {feeRows, rateProjects, conditionRows, rateCells, categories, feeRoots, rateRoots, categoryRoots} = fees.counts;
  const counts = {feeRows, rateProjects, conditionRows, rateCells, categories, feeRoots, rateRoots, categoryRoots};
  if (!Object.values(counts).every(v => Number.isSafeInteger(v) && v >= 0) ||
      rates.projects.length !== rateProjects || rates.categories.length !== categories || rates.cells.length !== rateCells ||
      quota.quota?.code !== '10248' || quota.resources.length !== 2 || quota.excludedRows.length !== 1 ||
      quota.excludedRows[0].reason !== 'BASE_PRICE_PSEUDO_ROW') throw new Error('REFERENCE_PROJECTION_MISMATCH');
  return {
    quota: {status: 'REFERENCE_ONLY', fileCount: Object.keys(SOURCE_BLOBS).length, quotaRows: 1,
      resourceRows: quota.resources.length, excludedBasePriceRows: quota.excludedRows.length},
    feeStructure: {status: 'STRUCTURE_OK', fileCount: Object.keys(COASTAL_FEE_SOURCE).length, ...counts},
    rateProjection: {status: 'RATE_CANDIDATE_REFERENCE_ONLY', projects: rates.projects.length,
      categories: rates.categories.length, cells: rates.cells.length}
  };
}

const expectedErrors = new Set([
  'AUTHORIZED_DIRECTORY_REQUIRED', 'PRIVATE_LOCAL_ONLY', 'REFERENCE_INVENTORY_MISMATCH',
  'SOURCE_BLOB_MISMATCH', 'SOURCE_SIZE_OR_TYPE_MISMATCH', 'REFERENCE_PROJECTION_BLOCKED',
  'REFERENCE_PROJECTION_MISMATCH', 'PINNED_RATE_COUNTS_MISMATCH', 'RATE_SOURCE_STRUCTURE_BLOCKED',
  'INVALID_RATE_REFERENCE', 'INVALID_RATE_REFERENCE_SOURCE', 'INVALID_RATE_PROJECT',
  'INVALID_RATE_CATEGORY', 'INVALID_RATE_REFERENCE_CELL', 'RATE_REFERENCE_LIMIT'
]);

function main(args) {
  let step = 'INPUT';
  try {
    if (args.length !== 2 || args[0] !== '--authorized-local-use' || !args[1]) throw new Error('AUTHORIZED_DIRECTORY_REQUIRED');
    if (process.env.CI || process.env.GITHUB_ACTIONS) throw new Error('PRIVATE_LOCAL_ONLY');
    const directory = args[1];
    verifyFileSet(directory);
    step = 'QUOTA_REFERENCE';
    const quota = importPinned(directory);
    step = 'FEE_STRUCTURE';
    const fees = inspectPinned(directory);
    if (fees.status !== 'STRUCTURE_OK') throw new Error('REFERENCE_PROJECTION_BLOCKED');
    step = 'RATE_REFERENCE';
    const rates = importPinnedRateReference(directory);
    validateRateReference(rates, 'REFERENCE_ONLY');
    const counts = referenceCounts(quota, fees, rates);
    console.log(JSON.stringify({status: 'PINNED_REFERENCE_SUMMARY_ONLY', sourceRevision: SOURCE_REVISION,
      fileCount: counts.quota.fileCount + counts.feeStructure.fileCount, ...counts, ...scope}));
    return 0;
  } catch (error) {
    const code = expectedErrors.has(error.message) ? error.message : 'SOURCE_READ_OR_MAPPING_FAILED';
    console.error(JSON.stringify({status: 'BLOCKED', step, code, ...scope}));
    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
