import path from 'node:path';

export type SupportedUploadMime =
  | 'image/png'
  | 'image/jpeg'
  | 'image/webp'
  | 'audio/mpeg'
  | 'audio/wav'
  | 'audio/x-wav'
  | 'audio/mp4'
  | 'audio/ogg'
  | 'audio/webm'
  | 'video/mp4'
  | 'video/webm'
  | 'text/plain'
  | 'application/pdf'
  | 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const SUPPORTED_MIME_TYPES = new Set<SupportedUploadMime>([
  'image/png', 'image/jpeg', 'image/webp',
  'audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/mp4', 'audio/ogg', 'audio/webm',
  'video/mp4', 'video/webm', 'text/plain', 'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

export function decodeStrictBase64(input: unknown): Buffer {
  if (typeof input !== 'string' || input.length === 0) {
    throw new Error('File data must be a non-empty base64 string.');
  }
  const payload = input.startsWith('data:')
    ? (() => {
        const comma = input.indexOf(',');
        if (comma < 0 || !/^data:[^;,]+;base64$/i.test(input.slice(0, comma))) {
          throw new Error('File data URL must use base64 encoding.');
        }
        return input.slice(comma + 1);
      })()
    : input;
  if (!payload || payload.length % 4 !== 0
      || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(payload)) {
    throw new Error('File data is not valid canonical base64.');
  }
  const bytes = Buffer.from(payload, 'base64');
  if (bytes.length === 0 || bytes.toString('base64') !== payload) {
    throw new Error('File data is empty or invalid base64.');
  }
  return bytes;
}

function startsWith(bytes: Buffer, signature: number[]): boolean {
  return signature.every((value, index) => bytes[index] === value);
}

export function assertUploadMimeMatches(mime: string, bytes: Buffer): asserts mime is SupportedUploadMime {
  if (!SUPPORTED_MIME_TYPES.has(mime as SupportedUploadMime)) {
    throw new Error(`Unsupported file MIME type: ${mime}`);
  }
  const ascii = (start: number, length: number) => bytes.subarray(start, start + length).toString('ascii');
  let valid = false;
  switch (mime) {
    case 'image/png': valid = startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]); break;
    case 'image/jpeg': valid = startsWith(bytes, [0xff, 0xd8, 0xff]); break;
    case 'image/webp': valid = ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP'; break;
    case 'audio/wav':
    case 'audio/x-wav': valid = ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WAVE'; break;
    case 'audio/mpeg': valid = ascii(0, 3) === 'ID3' || (bytes.length > 1 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0); break;
    case 'audio/ogg': valid = ascii(0, 4) === 'OggS'; break;
    case 'audio/webm':
    case 'video/webm': valid = startsWith(bytes, [0x1a, 0x45, 0xdf, 0xa3]); break;
    case 'audio/mp4':
    case 'video/mp4': valid = ascii(4, 4) === 'ftyp'; break;
    case 'application/pdf': valid = ascii(0, 5) === '%PDF-'; break;
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
      // DOCX is an OOXML ZIP container; validate the ZIP signature here.
      valid = startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]); break;
    case 'text/plain': valid = !bytes.subarray(0, Math.min(bytes.length, 4096)).includes(0); break;
  }
  if (!valid) throw new Error(`File contents do not match the declared MIME type (${mime}).`);
}


export function assertUploadSize(mime: string, byteSize: number): void {
  if (!Number.isSafeInteger(byteSize) || byteSize < 1) {
    throw new Error('File must contain at least 1 byte.');
  }
  if (mime.startsWith('image/') && byteSize > 10 * 1024 * 1024) {
    throw new Error('Character reference images must not exceed 10 MB.');
  }
  if (byteSize > 35 * 1024 * 1024) {
    throw new Error('File must not exceed 35 MB.');
  }
}

/** Return a bounded basename safe for metadata and download headers. */
export function sanitizeUploadFileName(input: unknown): string {
  if (typeof input !== 'string' || !input.trim() || /[\\x00-\\x1f\\x7f]/.test(input)) {
    throw new Error('Invalid upload file name.');
  }
  const normalized = input.replace(/\\\\/g, '/');
  const name = path.posix.basename(normalized).trim();
  if (!name || name === '.' || name === '..') {
    throw new Error('Invalid upload file name.');
  }
  return name.slice(0, 200);
}
