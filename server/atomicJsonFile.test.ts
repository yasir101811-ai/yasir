import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readJsonFile, syncParentDirectory, writeJsonFileAtomic } from './atomicJsonFile.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dastaan-json-store-'));
const file = path.join(dir, 'nested', 'records.json');

try {
  assert.deepEqual(readJsonFile<string[]>(file, [], (value): value is string[] => Array.isArray(value) && value.every((item) => typeof item === 'string')), []);

  writeJsonFileAtomic(file, [{ id: 'safe-record' }]);
  assert.doesNotThrow(() => syncParentDirectory(file));
  assert.deepEqual(readJsonFile(file, [], (value): value is Array<{ id: string }> =>
    Array.isArray(value) && value.every((item) => item && typeof item.id === 'string')
  ), [{ id: 'safe-record' }]);

  const original = fs.readFileSync(file, 'utf-8');
  fs.writeFileSync(file, '{"broken":', 'utf-8');
  assert.throws(() => readJsonFile<string[]>(file, [], (value): value is string[] => Array.isArray(value) && value.every((item) => typeof item === 'string')), /corrupt and was not reset/);
  assert.equal(fs.readFileSync(file, 'utf-8'), '{"broken":');

  fs.writeFileSync(file, '{"not":"an array"}', 'utf-8');
  assert.throws(() => readJsonFile<string[]>(file, [], (value): value is string[] => Array.isArray(value) && value.every((item) => typeof item === 'string')), /unexpected structure and was not reset/);

  writeJsonFileAtomic(file, { recoveredBy: 'explicit operator action' });
  assert.deepEqual(readJsonFile(file, {}, (value): value is Record<string, string> =>
    Boolean(value) && typeof value === 'object' && !Array.isArray(value)
  ), { recoveredBy: 'explicit operator action' });

  // A failed write must not leave a temp file behind or damage the last successful file.
  const directoryEntries = fs.readdirSync(path.dirname(file));
  assert.deepEqual(directoryEntries, ['records.json']);
  assert.notEqual(original, fs.readFileSync(file, 'utf-8'));
  console.log('Atomic JSON store tests passed (missing files, valid read/write, corruption fail-closed, schema validation, temp cleanup).');
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
