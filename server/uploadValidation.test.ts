import assert from 'node:assert/strict';
import { assertUploadMimeMatches, assertUploadSize, decodeStrictBase64, sanitizeUploadFileName } from './uploadValidation.ts';

assert.deepEqual(decodeStrictBase64(Buffer.from('hello').toString('base64')), Buffer.from('hello'));
assert.deepEqual(
  decodeStrictBase64(`data:text/plain;base64,${Buffer.from('hello').toString('base64')}`),
  Buffer.from('hello'),
);
assert.throws(() => decodeStrictBase64('%%%not-base64%%%'), /valid canonical base64/);
assert.throws(() => decodeStrictBase64('aGVsbG8'), /valid canonical base64/);
assert.throws(() => decodeStrictBase64(''), /non-empty/);

assertUploadMimeMatches('text/plain', Buffer.from('Urdu story text'));
assert.throws(
  () => assertUploadMimeMatches('text/plain', Buffer.concat([Buffer.from('A'.repeat(4096)), Buffer.from([0]), Buffer.from('hidden binary') ])),
  /do not match/,
  'NUL bytes must be rejected even when they occur after the first 4 KB',
);
assertUploadMimeMatches('application/pdf', Buffer.from('%PDF-1.7 test'));
assertUploadMimeMatches('image/png', Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]));
assertUploadMimeMatches('video/mp4', Buffer.from([0,0,0,24,0x66,0x74,0x79,0x70]));
assert.throws(
  () => assertUploadMimeMatches('image/png', Buffer.from('not an image')),
  /do not match/,
);
assert.throws(
  () => assertUploadMimeMatches('audio/unknown', Buffer.from('anything')),
  /Unsupported file MIME/,
);
assertUploadSize('image/png', 10 * 1024 * 1024);
assert.throws(() => assertUploadSize('image/jpeg', 10 * 1024 * 1024 + 1), /must not exceed 10 MB/);
assertUploadSize('video/mp4', 35 * 1024 * 1024);
assert.throws(() => assertUploadSize('video/mp4', 35 * 1024 * 1024 + 1), /must not exceed 35 MB/);
assert.throws(() => assertUploadSize('image/png', 0), /at least 1 byte/);
console.log('Upload validation tests passed.');

assert.equal(sanitizeUploadFileName('folder/story.pdf'), 'story.pdf');
assert.equal(sanitizeUploadFileName('folder\\\\story.pdf'), 'story.pdf');
assert.equal(sanitizeUploadFileName('  episode.mp4  '), 'episode.mp4');
assert.equal(sanitizeUploadFileName('a'.repeat(250) + '.mp4').length, 200);
assert.throws(() => sanitizeUploadFileName(''), /Invalid upload file name/);
assert.throws(() => sanitizeUploadFileName('   '), /Invalid upload file name/);
assert.throws(() => sanitizeUploadFileName('story\nname.txt'), /Invalid upload file name/);
assert.throws(() => sanitizeUploadFileName('.'), /Invalid upload file name/);
