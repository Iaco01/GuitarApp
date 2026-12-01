// Round 17 tester, minor bug 6: in the "add a chord" search, "A#" / "AM" show ready shapes but no variant chips (Bb, Bbm, Bb7... do show).
// `todo`: not part of `npm test` (run: node --test "test/regression/*.test.js"). Pure, no real fixture involved.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chordSuggestions, presetChords } from '../../src/sheet.js';

test('A# gives the same variant chips as Bb', { todo: 'round 17 bug 6' }, () => {
  assert.ok(presetChords('A#').length > 0);
  assert.ok(chordSuggestions('A#').length > 0, 'A# has shapes but no chips');
});
test('uppercase "AM" behaves like "Am" for the chips', { todo: 'round 17 bug 6' }, () => {
  assert.deepEqual(chordSuggestions('AM'), chordSuggestions('Am'));
});
