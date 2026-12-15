'use strict';
/* Static checks on the control panel script (no browser needed). admin.js is one closure, so two
 * function declarations with the same name silently replace each other: the later one wins
 * everywhere. That broke the request page in v1 of analytics 360 (two `visitCard`, owner 6.58). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const SRC = fs.readFileSync(path.join(__dirname, '../src/admin/public/admin.js'), 'utf8');

test('admin.js parses', () => { assert.doesNotThrow(() => new Function(SRC)); });

test('admin.js has no duplicate function names in the same scope level', () => {
  // top-level helpers of the panel closure are indented by exactly two spaces
  const names = [...SRC.matchAll(/^ {2}(?:async )?function ([A-Za-z0-9_$]+)\s*\(/gm)].map(m => m[1]);
  const dup = names.filter((n, i) => names.indexOf(n) !== i);
  assert.deepEqual(dup, [], `duplicate function declarations: ${dup.join(', ')}`);
});
