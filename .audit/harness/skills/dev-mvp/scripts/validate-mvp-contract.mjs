#!/usr/bin/env node
// Read-only mechanical checks for an MVP foundation contract or plan.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseContractJSON } from '../../../scripts/lib/contract-json.mjs';

const MAX_FILE_BYTES = 4 * 1024 * 1024;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = value => typeof value === 'string' && value.trim().length > 0;
const issue = (code, message, details = {}) => ({ code, message, ...details });
const arrayPrefixes = {
  moduleBoundaries: 'MOD',
  persistence: 'DATA',
  auth: 'AUTH',
  tenantIsolation: 'TENANT',
  api: 'API',
  health: 'HEALTH',
  firstLoop: 'SLICE',
  deferred: 'DEFER',
  verification: 'GATE',
};
const required = ['mvpRef', 'title', 'contractVersion', 'blueprintRefs', 'runtime', ...Object.keys(arrayPrefixes)];
const optional = ['prototypeRef', 'sourceCommit'];
const PROTOTYPE_ID_RE = /\b(?:PAGE|STATE|EVENT)-[A-Za-z0-9][A-Za-z0-9._-]*\b/g;

function collectPrototypeIds(value) {
  const result = { PAGE: new Set(), STATE: new Set(), EVENT: new Set() };
  for (const family of ['pages', 'states', 'events']) {
    if (!Array.isArray(value?.[family])) continue;
    for (const item of value[family]) {
      if (!object(item) || !text(item.id)) continue;
      const kind = item.id.split('-')[0].toUpperCase();
      if (result[kind]) result[kind].add(item.id.toUpperCase());
    }
  }
  return result;
}

function readBounded(file, label) {
  const resolved = path.resolve(file);
  let fd;
  try {
    fd = fs.openSync(resolved, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0));
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > MAX_FILE_BYTES) throw new Error('invalid file type, link count, or size');
    return { path: resolved, text: fs.readFileSync(fd, 'utf8') };
  } catch (error) {
    throw new Error(label + ': ' + (error.code || error.message || 'unreadable'));
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function unquote(value) {
  const raw = String(value ?? '').trim();
  if (raw.startsWith('"') && raw.endsWith('"')) {
    try { return JSON.parse(raw); } catch { throw new Error('invalid quoted value'); }
  }
  if (raw.startsWith("'") && raw.endsWith("'")) return raw.slice(1, -1).replace(/''/g, "'");
  return raw;
}

export function extractMvpContract(input) {
  if (typeof input !== 'string') throw new Error('MVP contract input must be text');
  const content = input.replace(/^\uFEFF/, '').trimStart();
  if (content.startsWith('{')) {
    try { return parseContractJSON(content); }
    catch { throw new Error('invalid MVP contract JSON; source content is not included in diagnostics'); }
  }
  const frontmatter = content.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!frontmatter) throw new Error('expected JSON or one leading YAML MVP contract');
  const value = Object.create(null);
  let activeArray;
  for (const line of frontmatter[1].split(/\r?\n/)) {
    if (/^\s*(?:#.*)?$/.test(line)) continue;
    const item = line.match(/^[ ]{2}-[ ]+(.*)$/);
    if (item) {
      if (!activeArray) throw new Error('array item has no owning MVP field');
      value[activeArray].push(unquote(item[1]));
      continue;
    }
    const field = line.match(/^([A-Za-z][A-Za-z0-9]*):(?:[ ]+(.*))?$/);
    if (!field) throw new Error('unsupported YAML MVP contract');
    const key = field[1];
    if (Object.hasOwn(value, key)) throw new Error('duplicate MVP field');
    activeArray = undefined;
    const raw = field[2]?.trim() ?? '';
    if (!raw) {
      if (!['blueprintRefs', ...Object.keys(arrayPrefixes)].includes(key)) throw new Error('empty or unsupported MVP field');
      value[key] = [];
      activeArray = key;
    } else if (raw.startsWith('[') || raw.startsWith('{')) {
      try { value[key] = parseContractJSON(raw); } catch { throw new Error('invalid MVP field value'); }
    } else value[key] = unquote(raw);
  }
  return value;
}

function stableId(item, prefix) {
  if (!text(item)) return null;
  const match = item.trim().match(/^([A-Z]+)-[A-Za-z0-9][A-Za-z0-9._-]*(?:\s*:\s*|\s+)(\S[\s\S]*)$/);
  if (!match || match[1] !== prefix) return null;
  return item.trim().match(/^([A-Z]+-[A-Za-z0-9][A-Za-z0-9._-]*)/)[1];
}

export function validateMvpContract(value, { body = '' } = {}) {
  const errors = [];
  const ids = new Set();
  const counts = {};
  if (!object(value)) return {
    status: 'FAIL',
    errors: ['MVP contract must be an object'],
    validationScope: 'mvp-contract-mechanics',
    hostVerification: 'NOT_RUN',
  };
  for (const key of required) if (!Object.hasOwn(value, key)) errors.push('missing ' + key);
  for (const key of Object.keys(value)) if (![...required, ...optional].includes(key)) errors.push('unknown MVP field');
  for (const key of ['mvpRef', 'title', 'runtime']) if (!text(value[key])) errors.push(key + ' must be a nonblank string');
  if (text(value.mvpRef) && !/^MVP-[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value.mvpRef)) errors.push('mvpRef must use MVP-*');
  if (value.contractVersion !== 'dev-mvp/v1') errors.push('contractVersion must be dev-mvp/v1');
  if (!Array.isArray(value.blueprintRefs) || value.blueprintRefs.length === 0 || value.blueprintRefs.some(item => !text(item))) errors.push('blueprintRefs must contain at least one nonblank reference');
  for (const [field, prefix] of Object.entries(arrayPrefixes)) {
    const values = value[field];
    counts[field] = Array.isArray(values) ? values.length : 0;
    if (!Array.isArray(values) || values.length === 0) {
      errors.push(field + ' must be a nonempty array');
      continue;
    }
    for (const item of values) {
      const id = stableId(item, prefix);
      if (!id) {
        errors.push(field + ' requires stable ' + prefix + '-* IDs and descriptions');
        continue;
      }
      if (ids.has(id)) errors.push('duplicate MVP contract ID: ' + id);
      ids.add(id);
    }
  }
  const health = Array.isArray(value.health) ? value.health.join('\n').toLowerCase() : '';
  if (health && !/(?:live|liveness|存活)/i.test(health)) errors.push('health must define liveness');
  if (health && !/(?:ready|readiness|就绪)/i.test(health)) errors.push('health must define readiness');
  const loop = Array.isArray(value.firstLoop) ? value.firstLoop.join('\n').toLowerCase() : '';
  const loopChecks = [
    [/(?:auth|authenticated|认证)/i, 'authenticated request'],
    [/(?:tenant|租户)/i, 'tenant context'],
    [/(?:write|persist|写入|持久化)/i, 'persistence write'],
    [/(?:read|fetch|读取)/i, 'persistence read'],
    [/(?:response|响应)/i, 'documented response'],
  ];
  for (const [pattern, label] of loopChecks) if (loop && !pattern.test(loop)) errors.push('firstLoop must include ' + label);
  for (const item of Array.isArray(value.deferred) ? value.deferred : []) {
    if (!/(?:evidence|trigger|when|条件|证据|依据)/i.test(item)) errors.push('deferred items require activation evidence');
  }
  const result = {
    status: errors.length ? 'FAIL' : 'PASS',
    errors,
    validationScope: 'mvp-contract-mechanics',
    hostVerification: 'NOT_RUN',
    counts,
    manualChecks: [
      'fresh install, migration and startup evidence',
      'real authentication and tenant-isolation tests',
      'HTTP smoke and dependency-up/down health behavior',
      'semantic architecture and product approval',
    ],
  };
  return result;
}

export function validateMvpContractFile(file, { blueprintFile, prototypeBaseline } = {}) {
  const issues = [];
  let contract;
  let loaded;
  try {
    loaded = readBounded(file, 'input');
    contract = extractMvpContract(loaded.text);
  } catch (error) {
    return {
      status: 'FAIL',
      errors: [error.message],
      validationScope: 'mvp-contract-mechanics',
      hostVerification: 'NOT_RUN',
    };
  }
  const validation = validateMvpContract(contract, { body: loaded.text });
  if (validation.status !== 'PASS') issues.push(...(validation.errors || []).map(message => issue('INVALID_MVP_CONTRACT', message)));
  const files = { input: loaded.path };
  if (blueprintFile) {
    try {
      files.blueprint = readBounded(blueprintFile, 'blueprint').path;
      const refs = Array.isArray(contract.blueprintRefs) ? contract.blueprintRefs : [];
      const target = path.resolve(blueprintFile);
      if (!refs.some(ref => path.basename(String(ref)) === path.basename(target) || target.endsWith('/' + String(ref).replaceAll('\\', '/')))) {
        issues.push(issue('BLUEPRINT_REF_UNRESOLVED', 'blueprintRefs do not identify the supplied blueprint file'));
      }
    } catch (error) { issues.push(issue('MISSING_BLUEPRINT', error.message)); }
  }
  if (prototypeBaseline) {
    try {
      const prototype = readBounded(prototypeBaseline, 'prototypeBaseline');
      files.prototypeBaseline = prototype.path;
      let baseline;
      try { baseline = JSON.parse(prototype.text); } catch { issues.push(issue('INVALID_PROTOTYPE_BASELINE', 'prototype baseline is not valid JSON')); }
      if (baseline) {
        const ids = collectPrototypeIds(baseline);
        const references = loaded.text.match(PROTOTYPE_ID_RE) ?? [];
        for (const reference of new Set(references.map(item => item.toUpperCase()))) {
          const kind = reference.split('-')[0];
          if (!ids[kind]?.has(reference)) issues.push(issue('UNKNOWN_PROTOTYPE_REFERENCE', 'MVP contract references an undeclared prototype ID', { reference }));
        }
      }
    } catch (error) { issues.push(issue('MISSING_PROTOTYPE_BASELINE', error.message)); }
  }
  return {
    status: issues.length ? 'FAIL' : 'PASS',
    errors: issues.map(item => item.message),
    issues,
    validationScope: 'mvp-contract-mechanics',
    hostVerification: 'NOT_RUN',
    mvpRef: contract.mvpRef ?? null,
    files,
    manualChecks: validation.manualChecks,
  };
}

function parseOptions(argv) {
  const options = {};
  const seen = new Set();
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === '--json') continue;
    const equal = arg.indexOf('=');
    const name = arg.slice(2, equal < 0 ? undefined : equal);
    let value = equal < 0 ? undefined : arg.slice(equal + 1);
    const key = name === 'input' ? 'input' : name === 'blueprint' ? 'blueprint' : name === 'prototype-baseline' ? 'prototype' : null;
    if (key) {
      if (value === undefined && argv[index + 1] && !argv[index + 1].startsWith('--')) value = argv[++index];
      if (!value || seen.has(key)) throw new Error('INVALID_ARGUMENTS');
      seen.add(key);
      options[key] = value;
      continue;
    }
    if (name === 'help') { options.help = true; continue; }
    throw new Error('INVALID_ARGUMENTS');
  }
  if (options.help) return options;
  if (!options.input) throw new Error('INPUT_REQUIRED');
  return options;
}

function reportError(error) {
  return {
    status: 'FAIL',
    errors: [error],
    validationScope: 'mvp-contract-mechanics',
    hostVerification: 'NOT_RUN',
  };
}

export function main(argv = process.argv.slice(2)) {
  let result;
  try {
    const options = parseOptions(argv);
    if (options.help) {
      console.log('Usage: validate-mvp-contract.mjs --input <mvp-base.md|json> [--blueprint <file>] [--prototype-baseline <file>] [--json]');
      return 0;
    }
    result = validateMvpContractFile(options.input, { blueprintFile: options.blueprint, prototypeBaseline: options.prototype });
  } catch (error) {
    result = reportError(error.message === 'INPUT_REQUIRED' ? 'INPUT_REQUIRED' : 'INVALID_ARGUMENTS');
  }
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  if (result.status !== 'PASS') process.exitCode = 1;
  return result.status === 'PASS' ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main();
