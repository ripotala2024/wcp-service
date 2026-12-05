// Bounded, duplicate-key rejecting JSON for evidence/contract inputs. All parse
// errors are fixed diagnostics: native SyntaxError messages can expose input.
export function parseContractJSON(input) {
  const fail = () => { throw new Error('INVALID_CONTRACT_JSON'); };
  if (typeof input !== 'string' || Buffer.byteLength(input) > 4 * 1024 * 1024) fail();
  let cursor = 0;
  const whitespace = () => { while (/[\x20\t\r\n]/.test(input[cursor] || '\0')) cursor++; };
  const string = () => {
    if (input[cursor] !== '"') fail();
    const start = cursor++;
    while (cursor < input.length) {
      const char = input[cursor++];
      if (char === '\\') { cursor++; continue; }
      if (char === '"') {
        try { return JSON.parse(input.slice(start, cursor)); } catch { fail(); }
      }
      if (char.charCodeAt(0) < 32) fail();
    }
    fail();
  };
  const value = depth => {
    if (depth > 64) fail();
    whitespace();
    if (input[cursor] === '"') { string(); return; }
    if (input[cursor] === '{') {
      cursor++; whitespace();
      const keys = new Set();
      if (input[cursor] === '}') { cursor++; return; }
      while (cursor < input.length) {
        whitespace(); const key = string();
        if (keys.has(key)) fail(); keys.add(key);
        whitespace(); if (input[cursor++] !== ':') fail();
        value(depth + 1); whitespace();
        if (input[cursor] === '}') { cursor++; return; }
        if (input[cursor++] !== ',') fail();
      }
      fail();
    }
    if (input[cursor] === '[') {
      cursor++; whitespace();
      if (input[cursor] === ']') { cursor++; return; }
      while (cursor < input.length) {
        value(depth + 1); whitespace();
        if (input[cursor] === ']') { cursor++; return; }
        if (input[cursor++] !== ',') fail();
      }
      fail();
    }
    const literal = input.slice(cursor).match(/^(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)/);
    if (!literal) fail();
    cursor += literal[0].length;
  };
  value(0); whitespace(); if (cursor !== input.length) fail();
  try { return JSON.parse(input); } catch { fail(); }
}
