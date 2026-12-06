#!/usr/bin/env node
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseContractJSON } from '../../scripts/lib/contract-json.mjs';

const arrayFields = ['behavior', 'rules', 'states', 'permissions', 'exceptions', 'acceptance'];
const required = ['featureRef', 'title', ...arrayFields, 'docsImpact', 'contractVersion'];
const prefixes = { behavior: 'B|BHV', rules: 'R|RULE', states: 'S|ST', permissions: 'P|PERM', exceptions: 'E|EX', acceptance: 'AC' };
const headings = { behavior: 'Behavior|行为', rules: 'Rules|规则', states: 'States(?: and transitions)?|状态(?:与转换)?', permissions: 'Permissions|权限', exceptions: 'Exceptions(?: and recovery)?|异常(?:与恢复)?' };
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = value => typeof value === 'string' && value.trim().length > 0;

function parseJSON(input) {
  try { return parseContractJSON(input); }
  catch { throw new Error('invalid Feature JSON; source content is not included in diagnostics'); }
}

// Deliberately parse only the flat scalar/string-array YAML emitted by dev-spec
// and dev-refine. No tags, aliases, coercion, execution, or generic YAML loader.
function scalar(value) {
  const raw = value.trim();
  if (!raw || /^[!&*|>]/.test(raw)) throw new Error('unsupported YAML scalar; use a quoted string or JSON contract');
  if (raw.startsWith('"')) return parseJSON(raw);
  if (raw.startsWith("'")) {
    if (!raw.endsWith("'")) throw new Error('unterminated YAML string');
    const content = raw.slice(1, -1);
    if (/'(?!')/.test(content.replace(/''/g, ''))) throw new Error('invalid YAML single-quoted string');
    return content.replace(/''/g, "'");
  }
  if (raw.startsWith('[') || raw.startsWith('{')) return parseJSON(raw);
  const plain = raw.replace(/\s+#.*$/, '').trim();
  if (/^(?:null|~|true|false|[-+]?\d+(?:\.\d+)?)$/i.test(plain)) throw new Error('YAML contract values must be explicit strings');
  if (/:\s/.test(plain)) throw new Error('quote YAML strings containing colon-space');
  return plain;
}

export function extractFeatureSpec(input) {
  if (typeof input !== 'string') throw new Error('Feature contract input must be text');
  const content = input.replace(/^\uFEFF/, '').trimStart();
  if (content.startsWith('{')) return parseJSON(content);
  const frontmatter = content.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!frontmatter) throw new Error('expected JSON or one leading YAML Feature contract');
  const value = Object.create(null);
  let activeArray;
  for (const line of frontmatter[1].split(/\r?\n/)) {
    if (/^\s*(?:#.*)?$/.test(line)) continue;
    const item = line.match(/^[ ]{2}-[ ]+(.*)$/);
    if (item) {
      if (!activeArray) throw new Error('array item has no owning Feature field');
      value[activeArray].push(scalar(item[1]));
      continue;
    }
    const field = line.match(/^([A-Za-z][A-Za-z0-9]*):(?:[ ]+(.*))?$/);
    if (!field) throw new Error('unsupported YAML layout; use the documented flat contract or JSON');
    const key = field[1];
    if (Object.hasOwn(value, key)) throw new Error('duplicate Feature field');
    activeArray = undefined;
    if (!field[2]?.trim()) {
      if (!arrayFields.includes(key)) throw new Error('empty or unsupported Feature field');
      value[key] = [];
      activeArray = key;
    } else value[key] = scalar(field[2]);
  }
  return value;
}

function narrative(body) {
  let fence;
  return body.replace(/<!--[\s\S]*?(?:-->|$)/g, '').split(/\r?\n/).map(line => {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})/);
    if (fence) { if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length) fence = undefined; return ''; }
    if (marker) { fence = marker[1]; return ''; }
    if (/^(?: {4}|\t| {0,3}>)/.test(line)) return '';
    return line;
  }).join('\n');
}

function hasReason(value, field, body) {
  if (object(value.notApplicable) && text(value.notApplicable[field])) return true;
  if (!headings[field] || typeof body !== 'string') return false;
  const section = narrative(body).match(new RegExp('^## (?:' + headings[field] + ')\\s*\\r?\\n([\\s\\S]*?)(?=^## |$(?![\\s\\S]))', 'im'))?.[1];
  return Boolean(section && /^\s*(?:[-*]\s+)?(?:not applicable|不适用|N\/A)\s*[:：—-]\s*\S.{2,}/im.test(section));
}


const profiles = ['pc', 'mobile-web', 'wechat-mini-program', 'dingtalk-mini-program'];
const sourceKinds = ['boundary', 'docsImpact', 'featureMap', 'prototype', 'uiFidelity', 'blueprint', 'discovery', 'openQuestions', 'mvp', 'architecture', 'prd', 'brief'];
const digestPattern = /^[a-f0-9]{64}$/;
const idPattern = /^(?:B|BHV|R|RULE|S|ST|P|PERM|E|EX|AC)-[A-Za-z0-9][A-Za-z0-9._-]*$/;
const prototypeIdPattern = /^(?:PAGE|STATE|EVENT|OVERLAY)-[A-Za-z0-9][A-Za-z0-9._-]*$/;
const uniq = values => Array.isArray(values) && new Set(values).size === values.length;
const keysOnly = (value, keys) => object(value) && Object.keys(value).every(key => keys.includes(key));
export const featureDigest = content => createHash('sha256').update(content, 'utf8').digest('hex');
// UI implementation mappings and later visual evidence evolve after Spec. Bind the
// design scope and overlay catalog, not mutable implementation verification records.
export function featureSourceDigest(kind, content) {
  if (kind !== 'uiFidelity') return featureDigest(content);
  const value=parseContractJSON(content);
  const design={};
  for (const key of ['contractVersion','prototypeVersion','prototypeBaselineRef','targetProfiles','overlayCatalog','nativeDialogPolicy']) if (Object.hasOwn(value,key)) design[key]=value[key];
  return featureDigest(JSON.stringify(design));
}

export function featureIds(value) {
  const ids = new Map();
  for (const field of arrayFields) for (const item of Array.isArray(value?.[field]) ? value[field] : []) {
    const match = typeof item === 'string' && item.trim().match(/^((?:B|BHV|R|RULE|S|ST|P|PERM|E|EX|AC)-[A-Za-z0-9][A-Za-z0-9._-]*)(?=\s|:)/);
    if (match) ids.set(match[1], item.trim());
  }
  return ids;
}

function markdownBody(content) {
  return content.replace(/^\uFEFF/, '').trimStart().replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '');
}

// One explicit metadata block outside examples, blockquotes and comments.
// It carries links only, never requirement/acceptance prose or a task status.
export function extractFeatureLinks(content = '') {
  if (typeof content !== 'string' || content.trimStart().startsWith('{')) return null;
  const lines = markdownBody(content).split(/\r?\n/);
  const start = '<!-- AIB_FEATURE_LINKS_START -->';
  const end = '<!-- AIB_FEATURE_LINKS_END -->';
  let result = null, fence = null, comment = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const marker = line.match(/^ {0,3}(\x60{3,}|~{3,})(.*)$/);
    if (fence) {
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = null;
      continue;
    }
    if (comment) { if (line.includes('-->')) comment = false; continue; }
    if (marker) { fence = marker[1]; continue; }
    if (/^(?: {4}|\t| {0,3}>)/.test(line)) continue;
    if (line.trim() === start) {
      if (result !== null || !/^\x60{3}json\s*$/.test(lines[++i] || '')) throw new Error('invalid or repeated Feature links block');
      const json = [];
      while (++i < lines.length && !/^\x60{3}\s*$/.test(lines[i])) json.push(lines[i]);
      if (i >= lines.length || (lines[++i] || '').trim() !== end) throw new Error('unterminated Feature links block');
      result = parseContractJSON(json.join('\n'));
      if (!object(result)) throw new Error('Feature links must be an object');
      continue;
    }
    if (line.includes('AIB_FEATURE_LINKS_START') || line.includes('AIB_FEATURE_LINKS_END')) throw new Error('unexpected Feature links delimiter');
    if (line.includes('<!--') && !line.slice(line.indexOf('<!--')).includes('-->')) comment = true;
  }
  return result;
}

export function validateFeatureLinks(value, {body = '', previous} = {}) {
  const errors = [];
  let links;
  try { links = extractFeatureLinks(body); }
  catch { return {status:'FAIL', errors:['invalid Feature links metadata'], historyStatus:'NOT_RUN'}; }
  if (!links) return {status:'NOT_RUN', errors:[], historyStatus:'NOT_RUN'};
  if (value.contractVersion !== 'dev-spec/v1' || !keysOnly(links, ['version','sources','acceptance','retired','upstream','prototype']) || links.version !== 'feature-links/v1') errors.push('invalid Feature links version or fields');
  const ids = featureIds(value), active = new Set(ids.keys()), ac = new Set([...active].filter(id => id.startsWith('AC-')));
  const requirements = new Set([...active].filter(id => !ac.has(id)));
  const sources = new Set(), seenAC = new Set(), covered = new Set(), retired = new Set(), upstream = new Set(), sourced = new Set(), targets = new Map(), coveredProfiles = new Set();
  if (!Array.isArray(links.sources)) errors.push('Feature links sources must be an array');
  else for (const entry of links.sources) {
    if (!keysOnly(entry,['kind','sha256']) || !sourceKinds.includes(entry.kind) || typeof entry.sha256 !== 'string' || !digestPattern.test(entry.sha256) || sources.has(entry.kind)) errors.push('invalid or repeated linked source');
    else sources.add(entry.kind);
  }
  for (const kind of ['boundary','docsImpact']) if (!sources.has(kind)) errors.push('required linked source is missing: ' + kind);
  const declaredPrototypeRefs = new Set(Array.isArray(links.prototype?.refs) ? links.prototype.refs : []), coveredPrototypeRefs = new Set();
  if (links.prototype !== undefined) {
    const p = links.prototype;
    if (!keysOnly(p,['version','profiles','refs']) || !text(p.version) || !Array.isArray(p.profiles) || !uniq(p.refs) || !p.refs.length || p.refs.some(id => typeof id !== 'string' || !prototypeIdPattern.test(id))) errors.push('invalid linked prototype');
    for (const profile of Array.isArray(p?.profiles) ? p.profiles : []) {
      if (!keysOnly(profile,['id','status','reason']) || !profiles.includes(profile.id) || targets.has(profile.id) || !['in-scope','planned','out-of-scope'].includes(profile.status) || (profile.reason !== undefined && !text(profile.reason))) errors.push('invalid or repeated target profile');
      else targets.set(profile.id,profile.status);
    }
    if (targets.size !== profiles.length) errors.push('all four target profiles must be declared');
    if (!sources.has('prototype') || !sources.has('uiFidelity')) errors.push('UI requires both prototype and UI fidelity source links');
  } else if (sources.has('prototype') || sources.has('uiFidelity')) errors.push('linked UI sources require prototype metadata');
  if (!Array.isArray(links.acceptance)) errors.push('Feature links acceptance must be an array');
  else for (const entry of links.acceptance) {
    if (!keysOnly(entry,['id','covers','evidenceRoute','profiles','prototypeRefs']) || !ac.has(entry.id) || seenAC.has(entry.id) || !uniq(entry.covers) || !entry.covers.length || entry.covers.some(id=>!requirements.has(id)) || !text(entry.evidenceRoute) || !uniq(entry.profiles) || entry.profiles.some(profile=>targets.get(profile)!=='in-scope') || (entry.prototypeRefs!==undefined && (!uniq(entry.prototypeRefs) || entry.prototypeRefs.some(ref=>!declaredPrototypeRefs.has(ref)))) || (entry.profiles.length>0 && !entry.prototypeRefs?.length) || (!entry.profiles.length && entry.prototypeRefs?.length)) {
      errors.push('invalid acceptance link, requirement reference, evidence route or target profile'); continue;
    }
    seenAC.add(entry.id); entry.covers.forEach(id=>covered.add(id)); entry.profiles.forEach(id=>coveredProfiles.add(id)); (entry.prototypeRefs || []).forEach(id=>coveredPrototypeRefs.add(id));
  }
  if (seenAC.size !== ac.size) errors.push('every active AC requires exactly one acceptance link');
  if ([...requirements].some(id=>!covered.has(id))) errors.push('active requirement without acceptance coverage');
  if ([...targets].some(([id,status])=>status==='in-scope'&&!coveredProfiles.has(id))) errors.push('in-scope profile without acceptance coverage');
  if ([...declaredPrototypeRefs].some(id=>!coveredPrototypeRefs.has(id))) errors.push('linked prototype reference lacks acceptance coverage');
  if (!Array.isArray(links.retired)) errors.push('retired IDs must be an array');
  else for (const entry of links.retired) {
    if (!keysOnly(entry,['id','reason']) || typeof entry.id!=='string' || !idPattern.test(entry.id) || active.has(entry.id) || retired.has(entry.id) || !text(entry.reason)) errors.push('invalid, reused or duplicate retired ID');
    else retired.add(entry.id);
  }
  if (!Array.isArray(links.upstream)) errors.push('upstream links must be an array');
  else for (const entry of links.upstream) {
    if (!keysOnly(entry,['ref','disposition','targets','reason']) || !text(entry.ref) || upstream.has(entry.ref) || !['mapped','inherited','not-applicable','deferred'].includes(entry.disposition) || !uniq(entry.targets) || entry.targets.some(id=>!active.has(id)) || !text(entry.reason) || (entry.disposition==='mapped' && !entry.targets.length) || (['not-applicable','deferred'].includes(entry.disposition)&&entry.targets.length)) {
      errors.push('invalid upstream disposition or reference'); continue;
    }
    upstream.add(entry.ref); entry.targets.forEach(id=>sourced.add(id));
  }
  if ([...requirements].some(id=>!sourced.has(id))) errors.push('active requirement without declared upstream or decision source');
  // Count explicit narrative definitions, not the frontmatter, fenced examples or link metadata.
  const definitions = new Set(narrative(markdownBody(body)).split(/\r?\n/).map(line=>line.match(/^\s*(?:(?:#{3,6}|[-*])\s+)?((?:B|BHV|R|RULE|S|ST|P|PERM|E|EX|AC)-[A-Za-z0-9][A-Za-z0-9._-]*)(?=\s|:|：|$)/)?.[1]).filter(Boolean));
  if ([...active].some(id=>!definitions.has(id))) errors.push('active contract ID lacks a narrative definition');
  let historyStatus = 'NOT_RUN', changes;
  if (previous !== undefined) {
    try {
      const prior = extractFeatureSpec(previous), priorLinks = extractFeatureLinks(previous);
      if (validateFeature(prior,{body:previous}).status!=='PASS' || prior.featureRef!==value.featureRef || prior.contractVersion!=='dev-spec/v1') throw new Error('invalid previous Feature');
      const old = featureIds(prior);
      const oldRetired = new Set((priorLinks?.retired || []).map(entry=>entry.id));
      if ([...old.keys()].some(id=>!active.has(id)&&!retired.has(id)) || [...oldRetired].some(id=>active.has(id)||!retired.has(id))) errors.push('historical ID was lost or reused');
      changes = {added:[...active].filter(id=>!old.has(id)), changed:[...active].filter(id=>old.has(id)&&old.get(id)!==ids.get(id)), retired:[...old.keys()].filter(id=>retired.has(id)), contentChanged:featureDigest(previous)!==featureDigest(body)};
      historyStatus = errors.length ? 'FAIL' : 'PASS';
    } catch { errors.push('previous Feature is invalid or not the same Feature'); historyStatus='FAIL'; }
  }
  return {status:errors.length?'FAIL':'PASS',errors,historyStatus,...(changes?{changes}:{}),specDigest:featureDigest(body)};
}

export function featureEvidenceRequirements(body) {
  const links = extractFeatureLinks(body);
  return links ? links.acceptance.map(item=>({id:item.id,profiles:item.profiles})) : [];
}

// A linked spec is not current merely because the acceptance IDs are unchanged.
export function validateFeatureEvidenceLinks(records, {specDigest, acceptance = []} = {}) {
  if (!specDigest) return [];
  const errors = [];
  for (const item of acceptance) {
    const passes = records.filter(record=>record?.status==='PASS' && record.featureSpecDigest===specDigest && record.acceptanceRefs?.includes(item.id));
    if (!passes.length || item.profiles.some(profile=>!passes.some(record=>record.targetProfile===profile && (!['wechat-mini-program','dingtalk-mini-program'].includes(profile) || (record.kind==='mini-program' && text(record.observation)))))) errors.push('current Feature acceptance lacks required revision/profile evidence');
  }
  return errors;
}

export function validateFeature(value, { body = '', enhanced = false, previous } = {}) {
  const errors = [];
  const acceptanceRefs = [];
  if (!object(value)) return { status: 'FAIL', errors: ['Feature contract must be an object'], acceptanceRefs, validationScope: 'machine-contract' };
  for (const key of required) if (!Object.hasOwn(value, key)) errors.push('missing ' + key);
  for (const key of Object.keys(value)) if (![...required, 'notApplicable'].includes(key)) errors.push('unknown Feature field');
  for (const key of ['featureRef', 'title']) if (!text(value[key])) errors.push(key + ' must be a nonblank string');
  if (!['dev-refine/v1', 'dev-spec/v1'].includes(value.contractVersion)) errors.push('contractVersion must be dev-refine/v1 or dev-spec/v1');
  if (!['none', 'readme', 'changelog', 'adr', 'api', 'ops', 'security'].includes(value.docsImpact)) errors.push('invalid docsImpact');
  if (value.notApplicable !== undefined && (!object(value.notApplicable) || Object.entries(value.notApplicable).some(([key, reason]) => !arrayFields.includes(key) || !text(reason)))) errors.push('notApplicable must map contract categories to nonblank reasons');
  const seen = new Set();
  for (const field of arrayFields) {
    if (!Array.isArray(value[field])) { errors.push(field + ' must be an array'); continue; }
    if (field === 'acceptance' && value.contractVersion === 'dev-spec/v1' && value[field].length === 0) errors.push('dev-spec handoff requires at least one acceptance criterion');
    if (field !== 'acceptance' && value[field].length === 0 && !hasReason(value, field, body)) errors.push(field + ' is empty without a not-applicable reason');
    for (const item of value[field]) {
      if (!text(item)) { errors.push(field + ' contains a blank or non-string entry'); continue; }
      const match = item.trim().match(new RegExp('^((?:' + prefixes[field] + ')-[A-Za-z0-9][A-Za-z0-9._-]*)(?:\\s*:\\s*|\\s+)(\\S[\\s\\S]*)$'));
      if (!match) { errors.push(field + ' requires stable IDs and descriptions'); continue; }
      if (seen.has(match[1])) errors.push(field + ' contains duplicate contract IDs');
      seen.add(match[1]);
      if (field === 'acceptance') acceptanceRefs.push(match[1]);
    }
  }
  const association = errors.length ? {status:'NOT_RUN',errors:[],historyStatus:'NOT_RUN'} : validateFeatureLinks(value, {body,previous});
  errors.push(...association.errors);
  if ((enhanced || previous !== undefined) && association.status === 'NOT_RUN') errors.push('enhanced Feature links metadata required');
  return {
    associationStatus: association.status, historyStatus: association.historyStatus,
    ...(association.specDigest ? {specDigest: association.specDigest} : {}), ...(association.changes ? {changes:association.changes} : {}),
    status: errors.length ? 'FAIL' : 'PASS', errors, acceptanceRefs: errors.length ? [] : acceptanceRefs,
    validationScope: 'machine-contract',
    manualChecks: ['approval and unresolved blockers', 'acceptance observability and evidence routes', 'prototype/architecture consistency', 'source truth and negative-scenario coverage'],
  };
}

export function validateFeatureFile(file, {enhanced=false,previous} = {}) {
  try {
    const body = fs.readFileSync(file, 'utf8');
    return validateFeature(extractFeatureSpec(body), { body,enhanced,previous:previous===undefined?undefined:fs.readFileSync(previous,'utf8') });
  } catch (error) {
    return { status: 'FAIL', errors: [error.message], acceptanceRefs: [], validationScope: 'machine-contract' };
  }
}

function main() {
  const args = process.argv.slice(2), options = {};
  let known = true;
  for (let i=0;i<args.length;i++) {
    if (args[i]==='--json') continue;
    if (args[i]==='--enhanced' && !options.enhanced) {options.enhanced=true;continue;}
    const [name,...rest]=args[i].split('=');
    if (!['--input','--previous'].includes(name) || Object.hasOwn(options,name)) {known=false;break;}
    const value=rest.length?rest.join('='):args[++i];
    if (!value || value.startsWith('--')) {known=false;break;}
    options[name]=value;
  }
  const result=known&&options['--input']?validateFeatureFile(path.resolve(options['--input']),{enhanced:options.enhanced,previous:options['--previous']}):{status:'FAIL',errors:['usage: validate-feature.mjs --input <feature-spec.md|json> [--enhanced] [--previous <file>] [--json]'],validationScope:'machine-contract'};
  console.log(JSON.stringify(result));
  process.exitCode = result.status === 'PASS' ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main();
