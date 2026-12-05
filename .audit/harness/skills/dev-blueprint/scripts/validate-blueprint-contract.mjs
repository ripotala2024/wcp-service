#!/usr/bin/env node
// Read-only validation for the versioned blueprint-set manifest.
// Markdown remains the durable product artifact; this manifest records its
// identity, provenance, prototype handoff and the next-stage boundary.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const MAX_FILE_BYTES = 1024 * 1024;
const REQUIRED = ['contractVersion', 'blueprintRef', 'sourceCommit', 'artifacts', 'prototype', 'status', 'handoff'];
const PROFILES = ['pc', 'mobile-web', 'wechat-mini-program', 'dingtalk-mini-program'];
const ARTIFACT_KEYS = ['brief', 'prd', 'featureMap', 'architecture'];
const PROTOTYPE_KEYS = ['status', 'reason', 'prototypeVersion', 'baselineRef', 'targetProfiles', 'overlayCatalog'];
const HANDOFF_KEYS = ['next', 'status'];

const text = value => typeof value === 'string' && value.trim().length > 0;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const issue = (code, message, details = {}) => ({ code, message, ...details });

function readBounded(file) {
  const resolved = path.resolve(file);
  let fd;
  try {
    fd = fs.openSync(resolved, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0));
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > MAX_FILE_BYTES) throw new Error('invalid file type, link count, or size');
    return { path: resolved, text: fs.readFileSync(fd, 'utf8') };
  } catch (error) {
    throw new Error(error.code || error.message || 'unreadable');
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function report(issues, extra = {}) {
  return { status: issues.length ? 'FAIL' : 'PASS', validationScope: 'blueprint-contract-mechanics', hostVerification: 'NOT_RUN', issues, ...extra };
}

export function validateBlueprintContract(value) {
  const issues = [];
  if (!object(value)) return report([issue('INVALID_CONTRACT', 'blueprint-set contract must be an object')]);
  for (const key of REQUIRED) if (!Object.hasOwn(value, key)) issues.push(issue('MISSING_FIELD', 'missing required field: ' + key, { field: key }));
  for (const key of Object.keys(value)) if (!REQUIRED.includes(key)) issues.push(issue('UNKNOWN_FIELD', 'unknown blueprint-set field: ' + key, { field: key }));
  if (value.contractVersion !== 'blueprint-set/v1') issues.push(issue('INVALID_VERSION', 'contractVersion must be blueprint-set/v1'));
  if (!text(value.blueprintRef) || !/^BLUEPRINT-[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value.blueprintRef || '')) issues.push(issue('INVALID_BLUEPRINT_REF', 'blueprintRef must use BLUEPRINT-*'));
  if (!text(value.sourceCommit)) issues.push(issue('INVALID_SOURCE_COMMIT', 'sourceCommit must be nonblank'));
  if (!['DRAFT', 'READY', 'BLOCKED', 'PENDING'].includes(value.status)) issues.push(issue('INVALID_STATUS', 'status must be DRAFT, READY, BLOCKED or PENDING'));

  if (!object(value.artifacts)) {
    issues.push(issue('INVALID_ARTIFACTS', 'artifacts must be an object'));
  } else {
    for (const key of Object.keys(value.artifacts)) {
      if (!ARTIFACT_KEYS.includes(key)) issues.push(issue('UNKNOWN_ARTIFACT', 'unknown artifact key: ' + key, { artifact: key }));
    }
    for (const key of ARTIFACT_KEYS) {
      const file = value.artifacts[key];
      if (!text(file) || path.isAbsolute(file) || file.split(/[\\\\/]/).includes('..')) issues.push(issue('INVALID_ARTIFACT_PATH', key + ' must be a safe relative path', { artifact: key }));
    }
    const paths = ARTIFACT_KEYS.map(key => value.artifacts[key]).filter(text);
    if (new Set(paths).size !== paths.length) issues.push(issue('DUPLICATE_ARTIFACT_PATH', 'artifact paths must be unique'));
  }

  if (!object(value.prototype)) {
    issues.push(issue('INVALID_PROTOTYPE', 'prototype must be an object with an explicit status'));
  } else {
    for (const key of Object.keys(value.prototype)) {
      if (!PROTOTYPE_KEYS.includes(key)) issues.push(issue('UNKNOWN_PROTOTYPE_FIELD', 'unknown prototype field: ' + key, { field: key }));
    }
    const prototypeStatus = value.prototype.status;
    if (!['present', 'not-provided'].includes(prototypeStatus)) issues.push(issue('INVALID_PROTOTYPE_STATUS', 'prototype.status must be present or not-provided'));
    if (prototypeStatus === 'not-provided' && !text(value.prototype.reason)) issues.push(issue('MISSING_PROTOTYPE_REASON', 'prototype.reason is required when no prototype is provided'));
    if (prototypeStatus === 'present') {
      for (const key of ['prototypeVersion', 'baselineRef']) if (!text(value.prototype[key])) issues.push(issue('MISSING_PROTOTYPE_FIELD', 'prototype.' + key + ' is required when prototype is present', { field: key }));
      if (!Array.isArray(value.prototype.targetProfiles)) {
        issues.push(issue('INCOMPLETE_TARGET_PROFILES', 'prototype.targetProfiles must explicitly include pc, mobile-web, wechat-mini-program and dingtalk-mini-program'));
      } else {
        for (const profile of value.prototype.targetProfiles) {
          if (!PROFILES.includes(profile)) issues.push(issue('UNKNOWN_TARGET_PROFILE', 'prototype.targetProfiles contains an unsupported profile: ' + profile, { profile }));
        }
        if (new Set(value.prototype.targetProfiles).size !== value.prototype.targetProfiles.length) {
          issues.push(issue('DUPLICATE_TARGET_PROFILE', 'prototype.targetProfiles entries must be unique'));
        }
        if (PROFILES.some(profile => !value.prototype.targetProfiles.includes(profile))) {
          issues.push(issue('INCOMPLETE_TARGET_PROFILES', 'prototype.targetProfiles must explicitly include pc, mobile-web, wechat-mini-program and dingtalk-mini-program'));
        }
      }
      if (!Array.isArray(value.prototype.overlayCatalog)) issues.push(issue('MISSING_OVERLAY_CATALOG', 'prototype.overlayCatalog must be an array when prototype is present'));
      else {
        for (const overlay of value.prototype.overlayCatalog) {
          if (!text(overlay) || !/^OVERLAY-[A-Za-z0-9][A-Za-z0-9._-]*$/.test(overlay)) issues.push(issue('INVALID_OVERLAY_ID', 'prototype.overlayCatalog entries must use OVERLAY-*', { overlay }));
        }
        if (new Set(value.prototype.overlayCatalog).size !== value.prototype.overlayCatalog.length) {
          issues.push(issue('DUPLICATE_OVERLAY_ID', 'prototype.overlayCatalog entries must be unique'));
        }
      }
    }
  }

  if (!object(value.handoff)) {
    issues.push(issue('INVALID_HANDOFF', 'handoff must be an object'));
  } else {
    for (const key of Object.keys(value.handoff)) {
      if (!HANDOFF_KEYS.includes(key)) issues.push(issue('UNKNOWN_HANDOFF_FIELD', 'unknown handoff field: ' + key, { field: key }));
    }
    if (!text(value.handoff.next)) issues.push(issue('MISSING_HANDOFF_NEXT', 'handoff.next must be nonblank'));
    if (!['dev-mvp', 'dev-refine', 'dev-discover', 'dev-doc', 'blocked'].includes(value.handoff.next)) issues.push(issue('INVALID_HANDOFF_NEXT', 'handoff.next must identify a safe next route'));
    if (!text(value.handoff.status)) issues.push(issue('MISSING_HANDOFF_STATUS', 'handoff.status must be nonblank'));
  }

  return report(issues, { blueprintRef: value.blueprintRef ?? null, contractVersion: value.contractVersion ?? null, artifactKeys: object(value.artifacts) ? ARTIFACT_KEYS.filter(key => text(value.artifacts[key])) : [] });
}

export function loadBlueprintContract(file) {
  const loaded = readBounded(file);
  let value;
  try { value = JSON.parse(loaded.text); } catch { throw new Error('contract must be valid JSON'); }
  return { ...loaded, value };
}

export function validateBlueprintContractFile(file) {
  try {
    const loaded = loadBlueprintContract(file);
    return { ...validateBlueprintContract(loaded.value), file: loaded.path };
  } catch (error) {
    const code = error.message === 'contract must be valid JSON' ? 'INVALID_JSON' : 'INVALID_INPUT';
    return report([issue(code, error.message)], { file: path.resolve(file) });
  }
}

function parseOptions(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') continue;
    if (arg === '--help') return { help: true };
    const match = arg.match(/^--input(?:=(.*))?$/);
    if (!match) throw new Error('INVALID_ARGUMENTS');
    const value = match[1] ?? argv[++i];
    if (!value || value.startsWith('--') || options.input) throw new Error('INVALID_ARGUMENTS');
    options.input = value;
  }
  if (!options.input) throw new Error('INPUT_REQUIRED');
  return options;
}

export function main(argv = process.argv.slice(2)) {
  let result;
  try {
    const options = parseOptions(argv);
    if (options.help) { console.log('Usage: validate-blueprint-contract.mjs --input <blueprint-set.json> [--json]'); return 0; }
    result = validateBlueprintContractFile(options.input);
  } catch (error) {
    result = report([issue(error.message === 'INPUT_REQUIRED' ? 'INPUT_REQUIRED' : 'INVALID_ARGUMENTS', error.message === 'INPUT_REQUIRED' ? 'an input file is required' : 'invalid command-line arguments')]);
  }
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  if (result.status !== 'PASS') process.exitCode = 1;
  return result.status === 'PASS' ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main();