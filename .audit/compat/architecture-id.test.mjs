import assert from 'node:assert/strict';
import { validateBlueprint } from './validate-blueprint.mjs';
const decision = (id, fields = true) => `### ${id} — decision\n- Status: [ADOPTED]\n- Binds: scope\n- Prevents: conflict\n${fields ? '- Rule: invariant\n' : ''}`;
const test = (name, text, status, code) => {
  const result = validateBlueprint(text);
  assert.equal(result.status, status, name);
  if (code) assert.ok(result.issues.some(i => i.code === code), name + ': missing ' + code);
  console.log('PASS ' + name);
};
test('unpadded original IDs', decision('AD-1') + decision('AD-2'), 'PASS');
test('existing padded IDs', decision('AD-001') + decision('AD-002'), 'PASS');
test('zero forbidden', decision('AD-000'), 'FAIL', 'INVALID_DECISION_ID');
test('numeric alias collision', decision('AD-001') + decision('AD-1'), 'FAIL', 'INVALID_DECISION_ORDER');
test('descending padded IDs', decision('AD-002') + decision('AD-001'), 'FAIL', 'INVALID_DECISION_ORDER');
test('missing mandatory Rule', decision('AD-001', false), 'FAIL', 'MISSING_DECISION_FIELD');
test('unsafe number forbidden', decision('AD-9007199254740992'), 'FAIL', 'INVALID_DECISION_ORDER');
test('unresolved placeholder', decision('AD-001') + 'TODO', 'FAIL', 'UNRESOLVED_PLACEHOLDER');
test('existing stack pinning guard', decision('AD-001') + '\n## Stack\n| Name | Version |\n| --- | --- |\n| Java | latest |', 'FAIL', 'UNPINNED_STACK_VERSION');
