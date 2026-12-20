import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { APP_LICENSE } from '../data/app-license.ts';

test('the license shipped in offline Credits matches the project license', () => {
  const source = readFileSync(new URL('../../LICENSE', import.meta.url), 'utf8');
  assert.equal(APP_LICENSE, source);
});
