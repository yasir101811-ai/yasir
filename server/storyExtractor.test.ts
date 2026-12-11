import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { extractStoryFromBuffer } from './storyExtractor.ts';

const original = '\uFEFF  پہلی سطر\r\nدوسری سطر  \r\n\r\n';
const result = await extractStoryFromBuffer(
  Buffer.from(original, 'utf8'),
  'urdu-story.txt',
  'text/plain',
);

assert.equal(result.sourceType, 'txt');
assert.equal(result.extractedText, '  پہلی سطر\nدوسری سطر  \n\n');
assert.equal(result.characterCount, result.extractedText.length);
assert.equal(result.wordCount, 4);
assert.equal(result.byteSize, Buffer.byteLength(original, 'utf8'));
await assert.rejects(
  () => extractStoryFromBuffer(Buffer.from(' \r\n  ', 'utf8'), 'empty.txt', 'text/plain'),
  /empty/,
);

await assert.rejects(
  () => extractStoryFromBuffer(Buffer.from('not a zip archive'), 'broken.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
  /not a valid DOCX archive/,
);

const incompleteDocx = new JSZip();
incompleteDocx.file('word/styles.xml', '<w:styles/>');
const incompleteDocxBytes = await incompleteDocx.generateAsync({ type: 'nodebuffer' });
await assert.rejects(
  () => extractStoryFromBuffer(incompleteDocxBytes, 'missing-document.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
  /missing word\/document.xml/,
);

await assert.rejects(
  () => extractStoryFromBuffer(Buffer.from([0xc3, 0x28]), 'invalid-utf8.txt', 'text/plain'),
  /not valid UTF-8/,
);

const docx = new JSZip();
const documentXml = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">',
  '<w:body>',
  '<w:p><w:r><w:t xml:space="preserve">  آغاز</w:t></w:r><w:r><w:tab/></w:r><w:r><w:t>درمیان</w:t></w:r><w:r><w:br/></w:r><w:r><w:t>اگلا &amp; متن  </w:t></w:r></w:p>',
  '<w:p></w:p>',
  '<w:p><w:r><w:t>اردو پیراگراف  &amp;#65;</w:t></w:r></w:p>',
  '</w:body>',
  '</w:document>',
].join('');
docx.file('word/document.xml', documentXml);
const docxBytes = await docx.generateAsync({ type: 'nodebuffer' });
const docxResult = await extractStoryFromBuffer(
  docxBytes,
  'urdu-story.docx',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
);
assert.equal(docxResult.extractedText, '  آغاز\tدرمیان\nاگلا & متن  \n\n\n\nاردو پیراگراف  &#65;');
assert.equal(docxResult.wordCount, 7);

// XML 1.0 permits tab, LF, and CR as numeric character references.
const whitespaceDocx = new JSZip();
whitespaceDocx.file('word/document.xml', [
  '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>',
  '<w:p><w:r><w:t>A&#9;B&#10;C&#13;D</w:t></w:r></w:p>',
  '</w:body></w:document>',
].join(''));
const whitespaceBytes = await whitespaceDocx.generateAsync({ type: 'nodebuffer' });
const whitespaceResult = await extractStoryFromBuffer(whitespaceBytes, 'whitespace.docx');
assert.equal(whitespaceResult.extractedText, 'A\\tB\\nC\\rD');

const invalidXmlDocx = new JSZip();
invalidXmlDocx.file('word/document.xml', [
  '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>',
  '<w:p><w:r><w:t>Invalid &#1; character</w:t></w:r></w:p>',
  '</w:body></w:document>',
].join(''));
const invalidXmlBytes = await invalidXmlDocx.generateAsync({ type: 'nodebuffer' });
await assert.rejects(
  () => extractStoryFromBuffer(invalidXmlBytes, 'invalid-xml.docx'),
  /invalid XML character reference/,
);


function makePdf(objects: string[]): Buffer {
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (let index = 0; index < objects.length; index++) {
    offsets.push(Buffer.byteLength(pdf, 'binary'));
    pdf += (index + 1) + ' 0 obj\n' + objects[index] + '\nendobj\n';
  }
  const xrefOffset = Buffer.byteLength(pdf, 'binary');
  pdf += 'xref\n0 ' + (objects.length + 1) + '\n0000000000 65535 f \n';
  for (const offset of offsets.slice(1)) pdf += String(offset).padStart(10, '0') + ' 00000 n \n';
  pdf += 'trailer\n<< /Size ' + (objects.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xrefOffset + '\n%%EOF\n';
  return Buffer.from(pdf, 'binary');
}

const pdfBuffer = makePdf([
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 6 0 R >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 7 0 R >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  '<< /Length 41 >>\nstream\nBT /F1 12 Tf 50 750 Td (Hello PDF) Tj ET\nendstream',
  '<< /Length 0 >>\nstream\n\nendstream',
]);
const pdfResult = await extractStoryFromBuffer(pdfBuffer, 'sample.pdf', 'application/pdf');
assert.equal(pdfResult.sourceType, 'pdf');
assert.equal(pdfResult.pageCount, 2);
assert.match(pdfResult.extractedText, /Hello PDF/);
assert.deepEqual(pdfResult.warnings, [
  'PDF text is reconstructed from page layout; spacing and reading order may differ from the original document.',
  'Pages with no extractable text (possibly scanned images): 2. OCR is not connected in Free Mode.',
]);

const imageOnlyPdf = makePdf([
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> /Contents 4 0 R >>',
  '<< /Length 0 >>\nstream\n\nendstream',
]);
await assert.rejects(
  () => extractStoryFromBuffer(imageOnlyPdf, 'scanned.pdf', 'application/pdf'),
  /scanned or image-only/,
);

console.log('Story extractor tests passed.');
