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

const docx = new JSZip();
const documentXml = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">',
  '<w:body>',
  '<w:p><w:r><w:t xml:space="preserve">  آغاز</w:t></w:r><w:r><w:tab/></w:r><w:r><w:t>درمیان</w:t></w:r><w:r><w:br/></w:r><w:r><w:t>اگلا &amp; متن  </w:t></w:r></w:p>',
  '<w:p><w:r><w:t>اردو پیراگراف  </w:t></w:r></w:p>',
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
assert.equal(docxResult.extractedText, '  آغاز\tدرمیان\nاگلا & متن  \n\nاردو پیراگراف  ');
assert.equal(docxResult.wordCount, 7);

console.log('Story extractor tests passed.');
