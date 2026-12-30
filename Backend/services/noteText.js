const ml = require('./mlService');
const uploads = require('./uploads');
const { HttpError } = require('../utils/http');

const MAX_BYTES = 1024 * 1024;
const PLAIN = ['md', 'txt'];

const isPlain = (content) => content.contentType === 'file' && PLAIN.includes(content.fileType);

async function readStart(stream) {
  const chunks = [];
  let size = 0;
  // Leaving the loop early also closes the stream.
  for await (const chunk of stream) {
    chunks.push(chunk);
    size += chunk.length;
    if (size > MAX_BYTES) break;
  }
  return Buffer.concat(chunks);
}

/**
 * The text of an item, with `\n` line endings. `editable` is false when saving it
 * back would lose something: it was cut short, or the file isn't UTF-8 text.
 */
async function readText(content) {
  const target = { _id: content._id, user: content.user._id };
  try {
    if (isPlain(content) && (content.stagedFile || content.status === 'ready')) {
      const stream = content.stagedFile ? uploads.read(content.stagedFile) : await ml.openOriginal(target);
      const bytes = await readStart(stream);
      const truncated = bytes.length > MAX_BYTES;
      const text = new TextDecoder().decode(bytes.subarray(0, MAX_BYTES)).replace(/\r\n?/g, '\n');
      return { text, truncated, editable: !truncated && !text.includes('\uFFFD') };
    }
    if (content.status !== 'ready') throw new HttpError(409, 'This item has not been processed yet');
    const { text } = await ml.text(target);
    return { text: text.slice(0, MAX_BYTES), truncated: text.length > MAX_BYTES, editable: false };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw error.status === 404
      ? new HttpError(404, 'The text of this item is not available')
      : new HttpError(503, 'The text is temporarily unavailable');
  }
}

/** Find marked passages again after the text changed; those that are gone are dropped. */
function moveMarks(marks, text) {
  return marks.flatMap(({ start, level, quote }) => {
    const before = text.lastIndexOf(quote, start);
    const after = text.indexOf(quote, start);
    if (before < 0 && after < 0) return [];
    const at = after < 0 || (before >= 0 && start - before < after - start) ? before : after;
    return [{ start: at, end: at + quote.length, level, quote }];
  });
}

module.exports = { readText, moveMarks, isPlain, MAX_BYTES };
