import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { validateBlueprint } from '../../plugins/lingmiao-ai-bridge/skills/dev-blueprint/scripts/validate-blueprint.mjs';

const good = '# Architecture\n\n## AD-1. Owned writes\n- **Binds**: Order persistence\n- **Prevents**: Competing writers\n- **Rule**: Only the owner mutates records\n- **Status**: [ADOPTED]\n\n## Stack\n| Technology | Version |\n| --- | --- |\n| Node | 22.4.0 |\n';
test('blueprint machine gate validates native architecture without asserting semantic or host approval', () => {
  const result = validateBlueprint(good + '\n```mermaid\nTODO\n## AD-1. Example\n```\n');
  assert.equal(result.status, 'PASS'); assert.equal(result.decisionCount, 1);
  assert.equal(result.validationScope, 'architecture-mechanics'); assert.equal(result.hostVerification, 'NOT_RUN');
});
test('blueprint gate rejects empty decisions, placeholders, reused IDs, missing fields and unpinned stack', () => {
  for (const text of ['', '# No decisions', good.replace('**Rule**: Only the owner mutates records', '**Rule**:'), good.replace('[ADOPTED]', '[DONE]'), good + '\n## AD-1. Duplicate\n', good.replace('22.4.0', 'latest'), good.replace('Owned writes', 'TODO'), good + '\n```unclosed']) assert.equal(validateBlueprint(text).status, 'FAIL');
  assert.ok(validateBlueprint(good.replace('Technology | Version', 'Thing | Pin')).issues.some(x => x.code === 'INVALID_STACK_COLUMNS'));
  assert.equal(validateBlueprint(good.replace('AD-1.', 'AD-2.') + '\n## AD-1. Earlier\n').status, 'FAIL');
  assert.equal(validateBlueprint(good + '\n## AD-01. Noncanonical\n').status, 'FAIL');
  assert.equal(validateBlueprint(good + '\n## AD-unknown. Noncanonical\n').status, 'FAIL');
});
test('blueprint CLI is read-only, fails nonzero and never reflects invalid source content in diagnostics', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aib-blueprint-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const input = path.join(dir, 'architecture.md'), script = path.resolve('plugins/lingmiao-ai-bridge/skills/dev-blueprint/scripts/validate-blueprint.mjs');
  fs.writeFileSync(input, good); const run = () => spawnSync(process.execPath, [script, '--input', input, '--json'], { encoding: 'utf8' });
  assert.equal(run().status, 0); assert.equal(fs.readFileSync(input, 'utf8'), good);
  const secret = 'ghp_' + 's'.repeat(38); fs.writeFileSync(input, '# TODO ' + secret);
  const bad = run(); assert.equal(bad.status, 1); assert.ok(!bad.stdout.includes(secret)); assert.equal(bad.stderr, '');
  fs.unlinkSync(input); fs.symlinkSync(path.join(dir, 'missing'), input); assert.equal(run().status, 1);
});

test('architecture gate preserves existing zero-padded positive decision IDs without relaxing numeric identity or order', () => {
  const item = id => `## ${id}. Owned writes\n- Binds: Order persistence\n- Prevents: Competing writers\n- Rule: Only the owner mutates records\n- Status: [ADOPTED]\n`;
  const accepted = validateBlueprint(item('AD-001') + item('AD-002'));
  assert.equal(accepted.status, 'PASS');
  assert.equal(accepted.decisionCount, 2);
  for (const text of [item('AD-001') + item('AD-1'), item('AD-2') + item('AD-001'), item('AD-9007199254740992')]) {
    assert.ok(validateBlueprint(text).issues.some(x => x.code === 'INVALID_DECISION_ORDER'));
  }
  for (const id of ['AD-0', 'AD-000', 'AD-unknown']) {
    assert.ok(validateBlueprint(item(id)).issues.some(x => x.code === 'INVALID_DECISION_ID'));
  }
  assert.ok(validateBlueprint(item('AD-001').replace('- Rule: Only the owner mutates records\n', '')).issues.some(x => x.code === 'MISSING_DECISION_FIELD'));
});
