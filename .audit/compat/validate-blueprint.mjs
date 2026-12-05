#!/usr/bin/env node
// Native, read-only architecture mechanics. Semantic decisions remain the Agent's responsibility.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const report = (issues, count = 0) => ({ status: issues.length ? 'FAIL' : 'PASS', validationScope: 'architecture-mechanics', hostVerification: 'NOT_RUN', decisionCount: count, issues });

export function validateBlueprint(text) {
  if (typeof text !== 'string' || !text.trim()) return report([{ code: 'EMPTY_ARCHITECTURE', line: 1 }]);
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  // Preserve line numbers while ignoring example code, diagrams and comments.
  let fence = null, comment = false;
  const scan = lines.map(line => {
    const match = line.match(/^\s*(`{3,}|~{3,})/);
    if (fence) { if (match && match[1][0] === fence[0] && match[1].length >= fence.length) fence = null; return ''; }
    if (match) { fence = match[1]; return ''; }
    if (comment) { if (line.includes('-->')) comment = false; return ''; }
    if (line.includes('<!--')) { if (!line.includes('-->')) comment = true; return ''; }
    return line;
  });
  const issues = [], decisions = [], seen = new Set();
  let previous = 0;
  for (let i = 0; i < scan.length; i++) {
    const line = scan[i];
    if (/\b(?:TBD|TODO|FIXME|XXX)\b|similar to AD-\d+|\{[a-z_][a-z0-9_ /.-]*\}/i.test(line)) issues.push({ code: 'UNRESOLVED_PLACEHOLDER', line: i + 1 });
    const match = line.match(/^#{2,6}\s+AD-0*([1-9]\d*)\b/);
    if (!match) { if (/^#{2,6}\s+AD-/.test(line)) issues.push({ code: 'INVALID_DECISION_ID', line: i + 1 }); continue; }
    const id = Number(match[1]);
    if (!Number.isSafeInteger(id) || seen.has(id) || id <= previous) issues.push({ code: 'INVALID_DECISION_ORDER', line: i + 1 });
    seen.add(id); previous = Math.max(previous, id);
    let end = i + 1;
    while (end < scan.length && !/^#{1,6}\s/.test(scan[end])) end++;
    const block = scan.slice(i + 1, end);
    for (const field of ['Binds', 'Prevents', 'Rule']) {
      const re = new RegExp('^\\s*(?:[-*]\\s+)?(?:\\*\\*)?' + field + '(?:\\*\\*)?\\s*(?::|—|–|-)\\s*(?:\\*\\*)?\\s*\\S', 'mi');
      if (!block.some(line => re.test(line))) issues.push({ code: 'MISSING_DECISION_FIELD', field, line: i + 1 });
    }
    if (!block.some(line => /^\s*(?:[-*]\s+)?(?:\*\*)?Status(?:\*\*)?\s*(?::|—|–|-)\s*(?:\*\*)?\s*\[(?:ADOPTED|PROPOSED|DEFERRED)\]/mi.test(line))) issues.push({ code: 'MISSING_DECISION_STATUS', line: i + 1 });
    decisions.push(id);
  }
  if (!decisions.length) issues.push({ code: 'NO_ARCHITECTURE_DECISIONS', line: 1 });
  // Only explicitly declared Stack tables are version-gated, not prose mentioning a technology.
  let stack = false, headers = null;
  for (let i = 0; i < scan.length; i++) {
    const line = scan[i];
    if (/^#{1,6}\s/.test(line)) { stack = /^##\s+Stack\b/i.test(line); headers = null; continue; }
    if (!stack || !/^\s*\|/.test(line) || /^[|\s:-]+$/.test(line)) continue;
    const cells = line.trim().replace(/^\||\|$/g, '').split('|').map(x => x.trim());
    if (!headers) {
      headers = { name: cells.findIndex(x => /^(name|technology)$/i.test(x)), version: cells.findIndex(x => /^version$/i.test(x)) };
      if (headers.name < 0 || headers.version < 0) issues.push({ code: 'INVALID_STACK_COLUMNS', line: i + 1 });
      continue;
    }
    if (headers.name >= 0 && cells[headers.name] && (headers.version < 0 || !cells[headers.version] || /^(latest|current|unpinned|n\/a|-|unknown)$/i.test(cells[headers.version]))) issues.push({ code: 'UNPINNED_STACK_VERSION', line: i + 1 });
  }
  if (fence || comment) issues.push({ code: 'UNCLOSED_MARKDOWN_BLOCK', line: lines.length });
  return report(issues, decisions.length);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let result;
  try {
    const args = process.argv.slice(2); let input;
    for (let i = 0; i < args.length; i++) {
      if (args[i] === '--input' && args[i + 1] && !args[i + 1].startsWith('--') && !input) input = args[++i];
      else if (args[i] !== '--json') throw new Error('args');
    }
    if (!input) throw new Error('args');
    const fd = fs.openSync(path.resolve(input), fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0));
    try {
      const stat = fs.fstatSync(fd);
      if (!stat.isFile() || stat.nlink !== 1 || stat.size > 4 * 1024 * 1024) throw new Error('input');
      result = validateBlueprint(fs.readFileSync(fd, 'utf8'));
    } finally { fs.closeSync(fd); }
  } catch { result = report([{ code: 'INVALID_INPUT', line: 1 }]); }
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  if (result.status !== 'PASS') process.exitCode = 1;
}
