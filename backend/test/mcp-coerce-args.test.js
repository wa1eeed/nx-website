'use strict';
/* Stale-client tolerance: a client whose cached tool schema predates a new array/object argument sends it as a
 * JSON string. The server parses it back before validation; real strings are never touched. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { coerceArgs } = require('../src/mcp/server');

const schema = { type: 'object', properties: {
  styles: { type: ['array', 'null'] }, head: { type: 'object' }, name: { type: 'string' },
  ref: { type: ['string', 'integer'] }, either: { type: ['string', 'array'] }, n: { type: 'integer' } } };

test('JSON strings become arrays/objects only where the schema expects them', () => {
  const out = coerceArgs(schema, { styles: '["/assets/css/home-v2.css?v=1"]', head: ' {"title":"x"} ', name: '["kept"]', ref: '{"a":1}', either: '["kept"]', n: '5' });
  assert.deepEqual(out.styles, ['/assets/css/home-v2.css?v=1']);
  assert.deepEqual(out.head, { title: 'x' });
  assert.equal(out.name, '["kept"]');
  assert.equal(out.ref, '{"a":1}');
  assert.equal(out.either, '["kept"]');
  assert.equal(out.n, '5');
});

test('null string clears a nullable array; invalid JSON and plain text are left for validation', () => {
  assert.equal(coerceArgs(schema, { styles: 'null' }).styles, null);
  assert.equal(coerceArgs(schema, { styles: '[broken' }).styles, '[broken');
  assert.equal(coerceArgs(schema, { styles: 'hello' }).styles, 'hello');
});

test('unknown arguments and the original object are untouched', () => {
  const args = { other: '[1]', styles: '[]' };
  const out = coerceArgs(schema, args);
  assert.equal(out.other, '[1]');
  assert.equal(args.styles, '[]');
  assert.deepEqual(out.styles, []);
});
