#!/usr/bin/env node
// Read-only mechanical checks for the four linked dev-blueprint artifacts.
// This validates IDs and references; semantic product and architecture review
// remain separate gates.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadBlueprintContract, validateBlueprintContract } from './validate-blueprint-contract.mjs';

const MAX_FILE_BYTES = 4 * 1024 * 1024;
const ARTIFACTS = ['brief', 'prd', 'featureMap', 'architecture'];
const ID_KINDS = ['UJ', 'FR', 'RULE', 'SM', 'OQ', 'FEAT', 'AD'];
const ID_RE = /\b(?:UJ|FR|RULE|SM|OQ|FEAT|AD)-\d+\b/g;
const PROTOTYPE_ID_RE = /\b(?:PAGE|STATE|EVENT)-[A-Za-z0-9][A-Za-z0-9._-]*\b/g;
const DECLARATION_OWNERS = { brief: new Set(), prd: new Set(['UJ', 'FR', 'RULE', 'SM', 'OQ']), featureMap: new Set(['FEAT']), architecture: new Set(['AD']) };

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const issue = (code, message, details = {}) => ({ code, message, ...details });

const slash = value => String(value).replaceAll('\\', '/');
const matchesDeclaredPath = (actual, declared) => {
  if (typeof declared !== 'string' || path.isAbsolute(declared)) return false;
  const expected = slash(declared).replace(/^\/+/, '');
  if (!expected || expected.split('/').includes('..')) return false;
  const supplied = slash(path.resolve(actual));
  return supplied === expected || supplied.endsWith('/' + expected);
};

function report(issues, extra = {}) {
  return {
    status: issues.length ? 'FAIL' : 'PASS',
    validationScope: 'blueprint-set-mechanics',
    hostVerification: 'NOT_RUN',
    issues,
    ...extra,
  };
}

function readBounded(file, label) {
  const resolved = path.resolve(file);
  let fd;
  try {
    fd = fs.openSync(resolved, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0));
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > MAX_FILE_BYTES) {
      throw new Error('invalid file type, link count, or size');
    }
    return { path: resolved, label, text: fs.readFileSync(fd, 'utf8') };
  } catch (error) {
    throw new Error(label + ': ' + (error.code || error.message || 'unreadable'));
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function stripNoise(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let fence = null;
  let comment = false;
  return lines.map((line, index) => {
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})/);
    if (fence) {
      if (fenceMatch && fenceMatch[1][0] === fence[0] && fenceMatch[1].length >= fence.length) fence = null;
      return { line: '', lineNumber: index + 1, headingLevel: null };
    }
    if (fenceMatch) {
      fence = fenceMatch[1];
      return { line: '', lineNumber: index + 1, headingLevel: null };
    }
    if (comment) {
      if (line.includes('-->')) comment = false;
      return { line: '', lineNumber: index + 1, headingLevel: null };
    }
    if (line.includes('<!--')) {
      if (!line.includes('-->')) comment = true;
      return { line: '', lineNumber: index + 1, headingLevel: null };
    }
    const heading = line.match(/^\s*(#{1,6})\s+/);
    return { line, lineNumber: index + 1, headingLevel: heading ? heading[1].length : null };
  });
}

function idKind(id) {
  const match = id.match(/^([A-Z]+)-\d+$/);
  return match?.[1] || null;
}

function declaredIds(entries) {
  const declarations = [];
  for (let index = 0; index < entries.length; index++) {
    const { line, lineNumber, headingLevel } = entries[index];
    if (!line.trim()) continue;
    const heading = line.match(/^\s*(#{1,6})\s+(?:\[[^\]]+\]\s*)?((?:UJ|FR|RULE|SM|OQ|FEAT|AD)-\d+)\b/i);
    const table = line.match(/^\s*\|\s*((?:UJ|FR|RULE|SM|OQ|FEAT|AD)-\d+)\b/i);
    const bullet = line.match(/^\s*[-*]\s+(?:\*\*)?((?:UJ|FR|RULE|SM|OQ|FEAT|AD)-\d+)\b/i);
    const match = heading || table || bullet;
    if (!match) continue;
    const id = (match[2] || match[1]).toUpperCase();
    declarations.push({ id, kind: idKind(id), lineNumber, headingLevel: heading ? heading[1].length : null, line });
  }
  return declarations;
}

function blockFor(entries, declaration, declarationIndex) {
  if (declaration.headingLevel === null) return declaration.line;
  const start = entries.findIndex(item => item.lineNumber === declaration.lineNumber);
  let end = entries.length;
  for (let i = start + 1; i < entries.length; i++) {
    if (entries[i].headingLevel !== null && entries[i].headingLevel <= declaration.headingLevel) {
      end = i;
      break;
    }
  }
  return entries.slice(start, end).map(item => item.line).join('\n');
}

function collectIds(text) {
  const ids = new Set();
  for (const match of text.matchAll(ID_RE)) ids.add(match[0].toUpperCase());
  return ids;
}

function collectPrototypeIds(value) {
  const ids = { PAGE: new Set(), STATE: new Set(), EVENT: new Set() };
  for (const family of ['pages', 'states', 'events']) {
    if (!Array.isArray(value?.[family])) continue;
    for (const item of value[family]) {
      if (!object(item) || typeof item.id !== 'string') continue;
      const kind = item.id.split('-')[0].toUpperCase();
      if (ids[kind]) ids[kind].add(item.id.toUpperCase());
    }
  }
  return ids;
}

function parseOptions(argv) {
  const options = { json: false };
  const aliases = new Map([
    ['brief', 'brief'],
    ['prd', 'prd'],
    ['feature-map', 'featureMap'],
    ['architecture', 'architecture'],
    ['prototype-baseline', 'prototype'],
    ['prototype', 'prototype'],
    ['previous-root', 'previousRoot'],
    ['previous', 'previousRoot'],
    ['contract', 'contract'],
  ]);
  const seen = new Set();
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === '--json') {
      options.json = true;
      continue;
    }
    const equal = arg.indexOf('=');
    const name = arg.slice(2, equal < 0 ? undefined : equal);
    let value = equal < 0 ? undefined : arg.slice(equal + 1);
    if (name === 'root' || aliases.has(name)) {
      if (value === undefined && argv[index + 1] && !argv[index + 1].startsWith('--')) value = argv[++index];
      const key = name === 'root' ? 'root' : aliases.get(name);
      if (!value || seen.has(key)) throw new Error('INVALID_ARGUMENTS');
      seen.add(key);
      options[key] = value;
      continue;
    }
    if (name === 'help') {
      options.help = true;
      continue;
    }
    throw new Error('INVALID_ARGUMENTS');
  }
  if (options.help) return options;
  if (!options.root && !ARTIFACTS.some(key => options[key])) throw new Error('INPUT_REQUIRED');
  const defaults = options.root ? {
    brief: path.join(options.root, 'product-brief.md'),
    prd: path.join(options.root, 'prd.md'),
    featureMap: path.join(options.root, 'feature-map.md'),
    architecture: path.join(options.root, 'architecture.md'),
  } : {};
  for (const key of ARTIFACTS) if (!options[key]) options[key] = defaults[key];
  if (ARTIFACTS.some(key => !options[key])) throw new Error('ALL_ARTIFACTS_REQUIRED');
  if (options.previousRoot) options.previousFiles = Object.fromEntries(ARTIFACTS.map(key => [key, path.join(options.previousRoot, path.basename(options[key]))]));
  return options;
}

function usage() {
  return `AIB blueprint-set validator
Usage:
  node skills/dev-blueprint/scripts/validate-blueprint-set.mjs --root <directory> [--previous-root <directory>] [--contract <file>] [--json]
  node skills/dev-blueprint/scripts/validate-blueprint-set.mjs --brief <file> --prd <file> --feature-map <file> --architecture <file> [--prototype-baseline <file>] [--previous-root <directory>] [--contract <file>] [--json]

The check is read-only and covers file presence, stable IDs, cross-artifact links,
and optional prototype PAGE/STATE/EVENT references. It does not approve product,
semantic, architecture, or host decisions.
`;
}

export function validateBlueprintSet({ files, prototypeBaseline, previousFiles, contractFile } = {}) {
  const issues = [];
  const normalized = {};
  for (const key of ARTIFACTS) {
    const file = files?.[key];
    if (!file) {
      issues.push(issue('MISSING_FILE', key + ' artifact path is required', { artifact: key }));
      continue;
    }
    try {
      normalized[key] = readBounded(file, key);
    } catch (error) {
      issues.push(issue('MISSING_FILE', error.message, { artifact: key }));
    }
  }
  if (issues.length) return report(issues, { files: Object.fromEntries(Object.entries(normalized).map(([key, value]) => [key, value.path])) });

  const records = {};
  const idLocations = new Map();
  for (const key of ARTIFACTS) {
    const entries = stripNoise(normalized[key].text);
    const declarations = declaredIds(entries);
    records[key] = { entries, declarations, allIds: collectIds(entries.map(item => item.line).join('\n')) };
    for (const declaration of declarations) {
      const previous = idLocations.get(declaration.id);
      if (previous) issues.push(issue('DUPLICATE_ID', 'ID declared more than once: ' + declaration.id, { id: declaration.id, first: previous, duplicate: { artifact: key, line: declaration.lineNumber } }));
      else idLocations.set(declaration.id, { artifact: key, line: declaration.lineNumber });
    }
  }

  for (const [artifact, record] of Object.entries(records)) {
    const allowed = DECLARATION_OWNERS[artifact] || new Set();
    for (const declaration of record.declarations) {
      if (!allowed.has(declaration.kind)) {
        issues.push(issue('ID_WRONG_ARTIFACT', declaration.id + ' must be declared in its owning blueprint artifact', {
          id: declaration.id, artifact, expectedArtifact: Object.entries(DECLARATION_OWNERS).find(([, kinds]) => kinds.has(declaration.kind))?.[0] || null, line: declaration.lineNumber,
        }));
      }
    }
  }

  const declaredByKind = kind => new Set([...idLocations.keys()].filter(id => idKind(id) === kind));
  const frIds = declaredByKind('FR');
  const ujIds = declaredByKind('UJ');
  const featIds = declaredByKind('FEAT');

  for (const declaration of records.prd.declarations.filter(item => item.kind === 'FR')) {
    const block = blockFor(records.prd.entries, declaration);
    const hasJourney = [...block.matchAll(/\bUJ-\d+\b/gi)].length > 0;
    const hasConstraint = /\b(?:product|user-facing)\s+constraint\b|\bconstraint\b/i.test(block);
    if (!hasJourney && !hasConstraint) issues.push(issue('FR_UNLINKED', 'FR must reference a UJ or explicit product constraint', { id: declaration.id, artifact: 'prd', line: declaration.lineNumber }));
  }

  for (const declaration of records.prd.declarations.filter(item => item.kind === 'UJ')) {
    const block = blockFor(records.prd.entries, declaration);
    const journeyHasFr = /\bFR-[A-Za-z0-9][A-Za-z0-9._-]*\b/i.test(block);
    const crossLinked = new RegExp('\\b' + declaration.id + '\\b', 'i').test(records.featureMap.entries.map(item => item.line).join('\\n'));
    if (!journeyHasFr && !crossLinked) issues.push(issue('UJ_UNCOVERED', 'UJ must be covered by at least one FR or feature-map link', { id: declaration.id, artifact: 'prd', line: declaration.lineNumber }));
  }

  for (const declaration of records.featureMap.declarations.filter(item => item.kind === 'FEAT')) {
    const block = blockFor(records.featureMap.entries, declaration);
    const linked = [...block.matchAll(/\b(?:FR|UJ)-\d+\b/gi)].map(match => match[0].toUpperCase());
    if (!linked.length) issues.push(issue('FEAT_UNLINKED', 'FEAT must reference at least one FR or UJ', { id: declaration.id, artifact: 'featureMap', line: declaration.lineNumber }));
    if (!/(?:MVP|DEFER|UNKNOWN|status|状态|acceptance|验收|evidence|证据)/i.test(block)) {
      issues.push(issue('FEAT_MISSING_STATUS_OR_ACCEPTANCE', 'FEAT must declare delivery status and acceptance evidence', { id: declaration.id, artifact: 'featureMap', line: declaration.lineNumber }));
    }
    for (const id of linked) if (!frIds.has(id) && !ujIds.has(id)) issues.push(issue('UNKNOWN_REFERENCE', 'FEAT references an undeclared FR/UJ', { id: declaration.id, reference: id, artifact: 'featureMap', line: declaration.lineNumber }));
  }

  const allBlueprintText = Object.values(records).map(record => record.entries.map(item => item.line).join('\n')).join('\n');
  const declaredAny = new Set(idLocations.keys());
  for (const id of collectIds(allBlueprintText)) {
    const kind = idKind(id);
    if (['FR', 'UJ', 'FEAT', 'RULE', 'SM', 'OQ', 'AD'].includes(kind) && !declaredAny.has(id)) {
      issues.push(issue('UNKNOWN_REFERENCE', 'Blueprint references an undeclared ID', { reference: id }));
    }
  }

  if (previousFiles) {
    const previousRecords = {};
    try {
      for (const key of ARTIFACTS) {
        const previous = readBounded(previousFiles[key], 'previous.' + key);
        previousRecords[key] = { declarations: declaredIds(stripNoise(previous.text)) };
      }
      for (const [artifact, previous] of Object.entries(previousRecords)) {
        const currentIds = new Set(records[artifact].declarations.map(item => item.id));
        const currentText = normalized[artifact].text;
        for (const oldDeclaration of previous.declarations) {
          if (!currentIds.has(oldDeclaration.id) && !new RegExp('(?:^|\\n)[^\\n]*\\[RETIRED\\][^\\n]*\\b' + oldDeclaration.id + '\\b', 'i').test(currentText)) {
            issues.push(issue('STABLE_ID_REMOVED', 'Existing blueprint ID must be preserved or explicitly retired', { id: oldDeclaration.id, artifact, line: oldDeclaration.lineNumber }));
          }
        }
      }
    } catch (error) {
      issues.push(issue('INVALID_PREVIOUS_BLUEPRINT', error.message));
    }
  }

  let prototype = null;
  let prototypeValue = null;
  if (prototypeBaseline) {
    try {
      const file = readBounded(prototypeBaseline, 'prototypeBaseline');
      prototypeValue = JSON.parse(file.text);
      prototype = collectPrototypeIds(prototypeValue);
    } catch (error) {
      issues.push(issue('INVALID_PROTOTYPE_BASELINE', error.message));
    }
  }
  if (contractFile) {
    try {
      const loaded = loadBlueprintContract(contractFile);
      const contractValidation = validateBlueprintContract(loaded.value);
      if (contractValidation.status !== 'PASS') {
        for (const item of contractValidation.issues) {
          issues.push(issue('BLUEPRINT_CONTRACT_INVALID', item.message || item.code, { field: item.field }));
        }
      } else {
        for (const key of ARTIFACTS) {
          if (!matchesDeclaredPath(normalized[key].path, loaded.value.artifacts[key])) {
            issues.push(issue('BLUEPRINT_ARTIFACT_MISMATCH', 'Manifest artifact path does not match supplied input', {
              artifact: key,
              declared: loaded.value.artifacts[key],
              supplied: normalized[key].path,
            }));
          }
        }
        if (loaded.value.prototype.status === 'present') {
          if (!prototypeBaseline) {
            issues.push(issue('BLUEPRINT_PROTOTYPE_MISMATCH', 'Manifest declares a prototype baseline but no baseline input was supplied'));
          } else if (!matchesDeclaredPath(prototypeBaseline, loaded.value.prototype.baselineRef)) {
            issues.push(issue('BLUEPRINT_PROTOTYPE_MISMATCH', 'Manifest prototype baseline does not match supplied input', {
              declared: loaded.value.prototype.baselineRef,
              supplied: path.resolve(prototypeBaseline),
            }));
          }
        } else if (prototypeBaseline) {
          issues.push(issue('BLUEPRINT_PROTOTYPE_MISMATCH', 'Prototype baseline supplied while manifest says not-provided'));
        }
      }
    } catch (error) {
      issues.push(issue('BLUEPRINT_CONTRACT_INVALID', error.message));
    }
  }

  if (prototype) {
    for (const [artifact, record] of Object.entries(records)) {
      const refs = record.entries.flatMap(item => [...item.line.matchAll(PROTOTYPE_ID_RE)].map(match => match[0].toUpperCase()));
      for (const reference of refs) {
        const kind = reference.split('-')[0];
        if (!prototype[kind]?.has(reference)) issues.push(issue('UNKNOWN_PROTOTYPE_REFERENCE', 'Blueprint references an undeclared prototype ID', { artifact, reference }));
      }
    }
  }

  const counts = {};
  for (const kind of ID_KINDS) counts[kind] = [...idLocations.keys()].filter(id => idKind(id) === kind).length;
  return report(issues, { files: Object.fromEntries(Object.entries(normalized).map(([key, value]) => [key, value.path])), ids: counts, prototypeBaseline: prototypeBaseline ? path.resolve(prototypeBaseline) : null, previousRoot: previousFiles ? path.dirname(path.resolve(previousFiles.brief)) : null, contract: contractFile ? path.resolve(contractFile) : null });
}

export function validateBlueprintSetFromOptions(options) {
  return validateBlueprintSet({
    files: { brief: options.brief, prd: options.prd, featureMap: options.featureMap, architecture: options.architecture },
    prototypeBaseline: options.prototype,
    previousFiles: options.previousFiles,
    contractFile: options.contract,
  });
}

export function main(argv = process.argv.slice(2)) {
  let result;
  try {
    const options = parseOptions(argv);
    if (options.help) {
      console.log(usage());
      return 0;
    }
    result = validateBlueprintSetFromOptions(options);
  } catch (error) {
    result = report([issue(error.message === 'INPUT_REQUIRED' ? 'INPUT_REQUIRED' : 'INVALID_ARGUMENTS', error.message)]);
  }
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  if (result.status !== 'PASS') process.exitCode = 1;
  return result.status === 'PASS' ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main();
