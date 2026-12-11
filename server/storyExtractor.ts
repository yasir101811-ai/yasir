import JSZip from 'jszip';

export interface StoryExtractionResult {
  sourceType: 'txt' | 'docx' | 'pdf';
  fileName: string;
  byteSize: number;
  pageCount: number;
  characterCount: number;
  wordCount: number;
  extractedText: string;
  warnings: string[];
}

function decodeXmlEntities(text: string): string {
  // Decode exactly one XML entity layer. Sequential replacements would
  // incorrectly decode text such as &amp;#65; twice into "A".
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (entity, token: string) => {
    switch (token) {
      case 'amp': return '&';
      case 'lt': return '<';
      case 'gt': return '>';
      case 'quot': return '"';
      case 'apos': return "'";
      default: {
        const codePoint = token.startsWith('#x')
          ? Number.parseInt(token.slice(2), 16)
          : Number.parseInt(token.slice(1), 10);
        const isValidXml10Character =
          codePoint === 0x9 ||
          codePoint === 0xa ||
          codePoint === 0xd ||
          (codePoint >= 0x20 && codePoint <= 0xd7ff) ||
          (codePoint >= 0xe000 && codePoint <= 0xfffd) ||
          (codePoint >= 0x10000 && codePoint <= 0x10ffff);
        if (!Number.isInteger(codePoint) || !isValidXml10Character) {
          throw new Error('DOCX contains an invalid XML character reference.');
        }
        return String.fromCodePoint(codePoint);
      }
    }
  });
}

export async function extractStoryFromBuffer(
  buffer: Buffer,
  fileName: string,
  mimeType?: string
): Promise<StoryExtractionResult> {
  const lower = fileName.toLowerCase();
  const warnings: string[] = [];

  // 1. Plain Text (.txt)
  if (lower.endsWith('.txt') || mimeType === 'text/plain') {
    let decodedText: string;
    try {
      decodedText = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch {
      throw new Error('The uploaded TXT file is not valid UTF-8. Save it as UTF-8 and upload it again.');
    }
    const text = decodedText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
    if (!text.trim()) {
      throw new Error('The uploaded TXT file is empty.');
    }
    const words = text.split(/\s+/).filter(Boolean).length;
    return {
      sourceType: 'txt',
      fileName,
      byteSize: buffer.length,
      pageCount: 1,
      characterCount: text.length,
      wordCount: words,
      extractedText: text,
      warnings,
    };
  }

  // 2. Word Document (.docx)
  if (
    lower.endsWith('.docx') ||
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    let zip: JSZip;
    try {
      zip = await JSZip.loadAsync(buffer);
    } catch {
      throw new Error('The uploaded file is not a valid DOCX archive (corrupted or legacy .doc format).');
    }
    const docEntry = zip.file('word/document.xml');
    if (!docEntry) {
      throw new Error('DOCX archive is missing word/document.xml.');
    }
    const xml = await docEntry.async('string');

    // Extract paragraphs cleanly preserving line breaks and Urdu Unicode text
    const paragraphMatches = xml.match(/<w:p\b[\s\S]*?<\/w:p>/g) ?? [];
    const paragraphs: string[] = [];
    for (const pXml of paragraphMatches) {
      const runTexts: string[] = [];
      const tokenRegex = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:br\b[^>]*\/>|<w:tab\b[^>]*\/>/g;
      let match: RegExpExecArray | null;
      while ((match = tokenRegex.exec(pXml)) !== null) {
        if (match[1] !== undefined) {
          runTexts.push(decodeXmlEntities(match[1]));
        } else if (match[0].startsWith('<w:br')) {
          runTexts.push('\n');
        } else {
          runTexts.push('\t');
        }
      }
      // Keep empty paragraphs: their position carries intentional story pacing and spacing.
      paragraphs.push(runTexts.join(''));
    }

    const text = paragraphs.join('\n\n');
    warnings.push(
      'DOCX extraction reads main-document paragraph text only; headers, footers, footnotes, comments, and embedded images are not included.'
    );
    if (!text.trim()) {
      throw new Error('No readable text was found inside the DOCX document.');
    }
    const words = text.split(/\s+/).filter(Boolean).length;
    return {
      sourceType: 'docx',
      fileName,
      byteSize: buffer.length,
      pageCount: Math.max(1, Math.ceil(words / 350)),
      characterCount: text.length,
      wordCount: words,
      extractedText: text,
      warnings,
    };
  }

  // 3. PDF Document (.pdf)
  if (lower.endsWith('.pdf') || mimeType === 'application/pdf') {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(buffer),
      useSystemFonts: true,
      disableFontFace: true,
    });
    const pdfDoc = await loadingTask.promise;
    const totalPages = pdfDoc.numPages;
    const pageTexts: string[] = [];
    const emptyPages: number[] = [];

    try {
      for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
        const page = await pdfDoc.getPage(pageNum);
        const content = await page.getTextContent();
        let lastY: number | null = null;
        let line = '';
        const lines: string[] = [];

        for (const item of content.items) {
          if (!('str' in item)) continue;
          const y = Array.isArray(item.transform) ? item.transform[5] : null;
          if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
            if (line.trim()) lines.push(line.trim());
            line = item.str;
          } else {
            line += (line && item.str && !line.endsWith(' ') && !item.str.startsWith(' ') ? ' ' : '') + item.str;
          }
          lastY = y;
        }
        if (line.trim()) lines.push(line.trim());

        const pageText = lines.join('\n').trim();
        if (!pageText) {
          emptyPages.push(pageNum);
        } else {
          pageTexts.push(pageText);
        }
      }

    } finally {
      await pdfDoc.cleanup();
    }

    const fullText = pageTexts.join('\n\n').trim();
    if (!fullText) {
      throw new Error(
        `This PDF (${totalPages} page${totalPages === 1 ? '' : 's'}) appears to be scanned or image-only with no extractable text layer. OCR is not connected in Free Mode.`
      );
    }
    warnings.push(
      'PDF text is reconstructed from page layout; spacing and reading order may differ from the original document.'
    );
    if (emptyPages.length > 0) {
      warnings.push(
        `Pages with no extractable text (possibly scanned images): ${emptyPages.join(', ')}. OCR is not connected in Free Mode.`
      );
    }

    const words = fullText.split(/\s+/).filter(Boolean).length;
    return {
      sourceType: 'pdf',
      fileName,
      byteSize: buffer.length,
      pageCount: totalPages,
      characterCount: fullText.length,
      wordCount: words,
      extractedText: fullText,
      warnings,
    };
  }

  throw new Error(
    `Unsupported story file format "${fileName}". Only TXT, DOCX, and readable PDF files are supported.`
  );
}
