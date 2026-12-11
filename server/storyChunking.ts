export interface StoryChunk {
  index: number;
  sourceStart: number;
  sourceEnd: number;
  contextStart: number;
  contextEnd: number;
  sourceText: string;
  contextText: string;
}

export interface StoryChunkOptions {
  maxChunkChars?: number;
  contextChars?: number;
}

function safeEnd(text: string, start: number, proposedEnd: number): number {
  let end = Math.min(text.length, proposedEnd);
  // JavaScript offsets are UTF-16 code units. Never split a surrogate pair.
  if (end < text.length && end > start) {
    const previous = text.charCodeAt(end - 1);
    const next = text.charCodeAt(end);
    if (previous >= 0xd800 && previous <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) end -= 1;
  }
  return end;
}

function preferredBoundary(text: string, start: number, hardEnd: number): number {
  const minimum = start + Math.floor((hardEnd - start) * 0.65);
  const window = text.slice(minimum, hardEnd);
  const patterns = [/\\n\\s*\\n/g, /\\n/g, /[.!?۔؟]["'”’)]?\\s+/g, /\\s+/g];
  for (const pattern of patterns) {
    let match: RegExpExecArray | null;
    let last = -1;
    while ((match = pattern.exec(window)) !== null) last = minimum + match.index + match[0].length;
    if (last > minimum) return safeEnd(text, start, last);
  }
  return safeEnd(text, start, hardEnd);
}

/**
 * Splits a source story into lossless, non-overlapping core ranges.
 * Context overlap is supplied separately and must never be concatenated into
 * the canonical source: callers should persist sourceText/ranges as authority.
 */
export function splitStoryIntoChunks(
  source: string,
  options: StoryChunkOptions = {},
): StoryChunk[] {
  const maxChunkChars = options.maxChunkChars ?? 24000;
  const contextChars = options.contextChars ?? 1200;
  if (!Number.isInteger(maxChunkChars) || maxChunkChars < 2) {
    throw new Error('maxChunkChars must be an integer of at least 2.');
  }
  if (!Number.isInteger(contextChars) || contextChars < 0) {
    throw new Error('contextChars must be a non-negative integer.');
  }
  if (source.length === 0) return [];

  const chunks: StoryChunk[] = [];
  let start = 0;
  while (start < source.length) {
    const hardEnd = safeEnd(source, start, Math.min(source.length, start + maxChunkChars));
    if (hardEnd <= start) throw new Error('Unable to create a safe Unicode chunk boundary.');
    const end = hardEnd === source.length ? hardEnd : preferredBoundary(source, start, hardEnd);
    const contextStart = Math.max(0, start - contextChars);
    const contextEnd = Math.min(source.length, end + contextChars);
    chunks.push({
      index: chunks.length,
      sourceStart: start,
      sourceEnd: end,
      contextStart,
      contextEnd,
      sourceText: source.slice(start, end),
      contextText: source.slice(contextStart, contextEnd),
    });
    start = end;
  }
  return chunks;
}

/** Reconstructs the exact source from canonical core chunks, not context text. */
export function reconstructStoryFromChunks(chunks: StoryChunk[]): string {
  const ordered = [...chunks].sort((a, b) => a.index - b.index);
  let expectedStart = 0;
  let result = '';
  for (let position = 0; position < ordered.length; position += 1) {
    const chunk = ordered[position];
    if (chunk.index !== position
      || chunk.sourceStart !== expectedStart
      || chunk.sourceEnd <= chunk.sourceStart) {
      throw new Error('Story chunks are missing, overlapping, or out of order.');
    }
    if (chunk.sourceText.length !== chunk.sourceEnd - chunk.sourceStart) {
      throw new Error('Story chunk text does not match its declared source range.');
    }
    if (!Number.isInteger(chunk.contextStart)
      || !Number.isInteger(chunk.contextEnd)
      || chunk.contextStart < 0
      || chunk.contextStart > chunk.sourceStart
      || chunk.contextEnd < chunk.sourceEnd
      || chunk.contextEnd - chunk.contextStart !== chunk.contextText.length) {
      throw new Error('Story chunk context range is invalid.');
    }
    const coreOffset = chunk.sourceStart - chunk.contextStart;
    if (chunk.contextText.slice(coreOffset, coreOffset + chunk.sourceText.length) !== chunk.sourceText) {
      throw new Error('Story chunk context does not contain its exact source text.');
    }
    if (result.length > 0) {
      const previous = result.charCodeAt(result.length - 1);
      const current = chunk.sourceText.charCodeAt(0);
      if (previous >= 0xd800 && previous <= 0xdbff && current >= 0xdc00 && current <= 0xdfff) {
        throw new Error('Story chunk boundary splits a Unicode surrogate pair.');
      }
    }
    result += chunk.sourceText;
    expectedStart = chunk.sourceEnd;
  }
  return result;
}

/**
 * Verifies a chunk set against the authoritative submitted source. This is
 * stricter than reconstruction alone: every core and overlap range must match
 * the original source byte-for-code-unit, and the final coverage must be exact.
 * Call this before persisting or sending any chunk to an AI provider.
 */
export function validateStoryChunksAgainstSource(source: string, chunks: StoryChunk[]): void {
  if (source.length === 0) {
    if (chunks.length !== 0) throw new Error('Empty source must not have story chunks.');
    return;
  }
  const reconstructed = reconstructStoryFromChunks(chunks);
  if (reconstructed !== source) {
    throw new Error('Story chunks do not reconstruct the exact authoritative source.');
  }
  for (const chunk of chunks) {
    if (chunk.sourceStart < 0 || chunk.sourceEnd > source.length
      || source.slice(chunk.sourceStart, chunk.sourceEnd) !== chunk.sourceText) {
      throw new Error('Story chunk core range does not match the authoritative source.');
    }
    if (chunk.contextEnd > source.length
      || source.slice(chunk.contextStart, chunk.contextEnd) !== chunk.contextText) {
      throw new Error('Story chunk context range does not match the authoritative source.');
    }
  }
}
