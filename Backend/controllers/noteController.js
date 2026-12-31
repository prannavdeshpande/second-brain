const Content = require('../models/Content');
const Note = require('../models/Note');
const ml = require('../services/mlService');
const uploads = require('../services/uploads');
const { enqueue } = require('../services/queue');
const { readText, moveMarks, isPlain, MAX_BYTES } = require('../services/noteText');
const { findOwned, logActivity } = require('./contentController');
const { languageName } = require('../utils/language');
const { HttpError, str } = require('../utils/http');

const MAX_MARKS = 500;
const MAX_QUOTE = 5000;
const CONFLICT = 'This note was changed somewhere else. Reload it to see the latest version.';

const stageOf = ({ marks, summary }) => {
  if (summary) return 4;
  if (marks.some((m) => m.level === 'highlight')) return 3;
  return marks.length ? 2 : 1;
};

const view = (note) => ({
  marks: note?.marks ?? [],
  summary: note?.summary ?? '',
  revision: note?.revision ?? 0,
  stage: note ? stageOf(note) : 1,
});

function readRevision(value) {
  if (!Number.isInteger(value) || value < 0) throw new HttpError(400, 'revision must be a whole number');
  return value;
}

function readMarks(value) {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new HttpError(400, 'marks must be a list');
  if (value.length > MAX_MARKS) throw new HttpError(400, `Use at most ${MAX_MARKS} marks`);
  return value.map((mark) => {
    const { start, end, level, quote } = mark ?? {};
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start
      || !['bold', 'highlight'].includes(level) || typeof quote !== 'string'
      || quote.length !== end - start || quote.length > MAX_QUOTE) {
      throw new HttpError(400, 'Invalid mark');
    }
    return { start, end, level, quote };
  }).sort((a, b) => a.start - b.start);
}

/** Saves only if nobody else has since `revision`. A first save creates the note. */
async function save(content, revision, changes) {
  try {
    const note = await Note.findOneAndUpdate(
      { content: content._id, revision },
      { $set: changes, $inc: { revision: 1 }, $setOnInsert: { user: content.user } },
      { returnDocument: 'after', upsert: revision === 0 }
    );
    if (note) return note;
  } catch (error) {
    if (error.code !== 11000) throw error;
  }
  throw new HttpError(409, CONFLICT);
}

exports.getNote = async (req, res) => {
  const content = await findOwned(req);
  const [{ text, truncated, editable }, note] = await Promise.all([
    readText(content), Note.findOne({ content: content._id }),
  ]);
  // Not an edit, so `updatedAt` stays as it was.
  await Content.updateOne({ _id: content._id }, { lastOpenedAt: new Date() }, { timestamps: false });
  const data = { text, truncated, editable, ...view(note) };
  // The text can change under the marks, for example when a file is read again.
  data.marks = moveMarks(data.marks, text);
  res.json({ success: true, data });
};

exports.updateNote = async (req, res) => {
  const revision = readRevision(req.body.revision);
  const marks = readMarks(req.body.marks);
  const summary = req.body.summary === undefined ? undefined : str(req.body.summary, 'Summary', { max: 10000 }) ?? '';
  if (marks === undefined && summary === undefined) throw new HttpError(400, 'Nothing to update');
  const content = await findOwned(req);
  const note = await save(content, revision, { ...(marks && { marks }), ...(summary !== undefined && { summary }) });
  res.json({ success: true, data: view(note) });
};

/** Replaces the file and indexes it again, so search and answers use the new text. */
exports.updateText = async (req, res) => {
  const revision = readRevision(req.body.revision);
  const { text: raw } = req.body;
  if (typeof raw !== 'string' || !raw.trim()) throw new HttpError(400, 'Text is required');
  const text = raw.replace(/\r\n?/g, '\n');
  const bytes = Buffer.from(text);
  if (bytes.length > MAX_BYTES) throw new HttpError(413, 'The text is larger than 1 MB');

  const content = await findOwned(req);
  if (!isPlain(content)) throw new HttpError(400, 'Only Markdown and text notes can be edited');
  const settled = ['ready', 'failed', 'cancelled'];
  if (!settled.includes(content.status)) throw new HttpError(409, 'This note is still being processed. Try again in a moment.');
  if (!(await readText(content)).editable) throw new HttpError(400, 'This file is too large or not plain text, so it cannot be edited here');

  const current = await Note.findOne({ content: content._id });
  if ((current?.revision ?? 0) !== revision) throw new HttpError(409, CONFLICT);
  const marks = moveMarks(current?.marks ?? [], text);

  const upload = uploads.write(content.source);
  await new Promise((resolve, reject) => { upload.on('error', reject).on('finish', resolve).end(bytes); });
  let updated;
  let note;
  try {
    note = await save(content, revision, { marks });
    updated = await Content.findOneAndUpdate(
      { _id: content._id, status: content.status, generation: content.generation, stagedFile: content.stagedFile ?? null },
      { $set: { stagedFile: upload.id, size: bytes.length, status: 'queued' }, $unset: { error: 1, aiSummary: 1 } },
      { returnDocument: 'after' }
    );
    if (!updated) throw new HttpError(409, CONFLICT);
  } catch (error) {
    await uploads.remove(upload.id);
    throw error;
  }
  await uploads.remove(content.stagedFile);
  await enqueue(content._id).catch((error) => console.error('Enqueue failed:', error));
  await logActivity(req.user._id, 'edit_content', updated);
  res.json({ success: true, data: { ...view(note), marksLost: (current?.marks.length ?? 0) - marks.length } });
};

/** A suggestion only: nothing is saved until the person saves it. */
exports.suggestSummary = async (req, res) => {
  const content = await findOwned(req);
  if (content.status !== 'ready') throw new HttpError(409, 'This item has not been processed yet');
  const note = await Note.findOne({ content: content._id });
  const highlights = (note?.marks ?? []).filter((m) => m.level === 'highlight').map((m) => m.quote).join('\n- ').slice(0, 1500);
  let summary;
  try {
    ({ summary } = await ml.summarize(content, { language: languageName(req.user.language), focus: highlights }));
  } catch (error) {
    throw new HttpError(503, error.message);
  }
  if (!summary) throw new HttpError(422, 'This item has too little text to summarize');
  // It goes into a plain text box, where Markdown would show as asterisks.
  res.json({ success: true, data: { summary: summary.replaceAll('**', '') } });
};

exports.stageOf = stageOf;
