const crypto = require('crypto');
const Chat = require('../models/Chat');
const Notebook = require('../models/Notebook');
const Content = require('../models/Content');
const Note = require('../models/Note');
const { jwtSecret } = require('../config/env');
const { readText, isPlain } = require('../services/noteText');
const { HttpError, str, id } = require('../utils/http');

const MAX_ITEMS = 50;
// A MongoDB document holds 16 MB, and a character can take 3 bytes.
const MAX_SHARED_CHARS = 3_000_000;

const hash = (token) => crypto.createHash('sha256').update(token).digest('hex');
/** Rebuilt for the owner when needed, so the database never holds a working link. */
const tokenFor = (notebook, nonce) => crypto.createHmac('sha256', jwtSecret).update(`notebook:${notebook._id}:${nonce}`).digest('base64url');

async function readItems(value, userId) {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new HttpError(400, 'items must be a list');
  const ids = [...new Map(value.map((item) => [String(item), id(item, 'item')])).values()];
  if (ids.length > MAX_ITEMS) throw new HttpError(400, `A notebook holds at most ${MAX_ITEMS} items`);
  // Only the person's own content: something shared with them is not theirs to pass on.
  const owned = await Content.countDocuments({ _id: { $in: ids }, user: userId, status: { $ne: 'deleting' } });
  if (owned !== ids.length) throw new HttpError(400, 'Some items were not found');
  return ids;
}

async function readChanges(req, { creating = false } = {}) {
  const { title, intro, draft, items } = req.body;
  if (draft !== undefined && typeof draft !== 'string') throw new HttpError(400, 'Draft must be text');
  if (draft?.length > 200000) throw new HttpError(400, 'Draft must be at most 200000 characters');
  const changes = {
    title: creating || title !== undefined ? str(title, 'Title', { required: true, max: 200 }) : undefined,
    intro: intro === undefined ? undefined : str(intro, 'Intro', { max: 2000 }) ?? '',
    draft,
    items: await readItems(items, req.user._id),
  };
  for (const key of Object.keys(changes)) if (changes[key] === undefined) delete changes[key];
  if (!Object.keys(changes).length) throw new HttpError(400, 'Nothing to update');
  return changes;
}

async function findOwned(req) {
  const notebook = await Notebook.findOne({ _id: id(req.params.id), user: req.user._id });
  if (!notebook) throw new HttpError(404, 'Notebook not found');
  return notebook;
}

function shareView(notebook) {
  if (!notebook.share) return null;
  const token = tokenFor(notebook, notebook.share.nonce);
  return {
    // Null when the server's secret has changed since: the old link still works, but can't be shown.
    token: hash(token) === notebook.share.tokenHash ? token : null,
    updatedAt: notebook.share.updatedAt,
  };
}

async function detail(notebook) {
  const [contents, notes] = await Promise.all([
    Content.find({ _id: { $in: notebook.items }, status: { $ne: 'deleting' } }, 'title description contentType fileType source status').lean(),
    Note.find({ content: { $in: notebook.items } }).lean(),
  ]);
  const contentById = new Map(contents.map((c) => [String(c._id), c]));
  const noteById = new Map(notes.map((n) => [String(n.content), n]));
  const { _id, title, intro, draft, createdAt, updatedAt } = notebook;
  return {
    _id, title, intro, draft, createdAt, updatedAt,
    share: shareView(notebook),
    items: notebook.items.map(String).filter((key) => contentById.has(key)).map((key) => {
      const note = noteById.get(key);
      return {
        ...contentById.get(key),
        summary: note?.summary ?? '',
        highlights: (note?.marks ?? []).filter((m) => m.level === 'highlight').map((m) => m.quote),
      };
    }),
  };
}

exports.listNotebooks = async (req, res) => {
  const notebooks = await Notebook.aggregate([
    { $match: { user: req.user._id } },
    { $sort: { updatedAt: -1 } },
    { $limit: 200 },
    { $project: {
      title: 1, intro: 1, createdAt: 1, updatedAt: 1, itemCount: { $size: '$items' }, isShared: { $gt: ['$share.tokenHash', null] },
    } },
  ]);
  res.json({ success: true, data: notebooks });
};

exports.createNotebook = async (req, res) => {
  const notebook = await Notebook.create({ ...await readChanges(req, { creating: true }), user: req.user._id });
  res.status(201).json({ success: true, data: await detail(notebook) });
};

exports.getNotebook = async (req, res) => {
  res.json({ success: true, data: await detail(await findOwned(req)) });
};

exports.updateNotebook = async (req, res) => {
  const { _id } = await findOwned(req);
  const updated = await Notebook.findOneAndUpdate({ _id }, { $set: await readChanges(req) }, { returnDocument: 'after' });
  if (!updated) throw new HttpError(404, 'Notebook not found');
  res.json({ success: true, data: await detail(updated) });
};

exports.deleteNotebook = async (req, res) => {
  await Notebook.deleteOne({ _id: (await findOwned(req))._id });
  res.json({ success: true, message: 'Notebook deleted' });
};

/** What a reader will see. Leaves out ids, folders, tags, file names and the owner's email. */
async function copyFor(notebook, user) {
  const { items, title, intro, draft } = await detail(notebook);
  const shared = [];
  let size = draft.length;
  for (const item of items) {
    let text;
    if (isPlain(item)) {
      const content = await Content.findOne({ _id: item._id, status: { $ne: 'deleting' } });
      if (!content) continue;
      ({ text } = await readText(content));
    }
    size += (text?.length ?? 0) + item.summary.length + item.highlights.join('').length;
    if (size > MAX_SHARED_CHARS) throw new HttpError(413, 'This notebook is too large to share. Remove some items.');
    shared.push({
      content: item._id,
      title: item.title,
      contentType: item.contentType,
      fileType: item.fileType,
      url: item.contentType === 'file' ? undefined : item.source,
      summary: item.summary,
      highlights: item.highlights,
      text,
    });
  }
  return { title, intro, draft, author: user.name, items: shared, updatedAt: new Date() };
}

/** Saves the copy, then drops items that were deleted while it was being made. */
async function saveShare(filter, share) {
  const updated = await Notebook.findOneAndUpdate(filter, { $set: { share } }, { returnDocument: 'after', timestamps: false });
  if (!updated) throw new HttpError(409, 'Sharing was changed somewhere else. Reload and try again.');
  const ids = share.items.map((item) => item.content);
  const alive = new Set((await Content.find({ _id: { $in: ids }, status: { $ne: 'deleting' } }).distinct('_id')).map(String));
  const gone = ids.filter((key) => !alive.has(String(key)));
  if (gone.length) await exports.forgetItems(gone);
  return updated;
}

exports.shareNotebook = async (req, res) => {
  const notebook = await findOwned(req);
  if (notebook.share) throw new HttpError(409, 'This notebook already has a link');
  const nonce = crypto.randomBytes(16).toString('hex');
  const share = { ...await copyFor(notebook, req.user), nonce, tokenHash: hash(tokenFor(notebook, nonce)) };
  const updated = await saveShare({ _id: notebook._id, share: { $exists: false } }, share);
  res.status(201).json({ success: true, data: shareView(updated) });
};

exports.updateShare = async (req, res) => {
  const notebook = await findOwned(req);
  if (!notebook.share) throw new HttpError(409, 'This notebook is not shared');
  const { nonce, tokenHash } = notebook.share;
  const share = { ...await copyFor(notebook, req.user), nonce, tokenHash };
  // Matching the hash means a link stopped in the meantime stays stopped.
  const updated = await saveShare({ _id: notebook._id, 'share.tokenHash': tokenHash }, share);
  res.json({ success: true, data: shareView(updated) });
};

exports.unshareNotebook = async (req, res) => {
  const notebook = await findOwned(req);
  await Notebook.updateOne({ _id: notebook._id }, { $unset: { share: 1 } }, { timestamps: false });
  res.json({ success: true, message: 'The link no longer works' });
};

exports.getPublicNotebook = async (req, res) => {
  res.set({ 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store' });
  const { token } = req.params;
  const notebook = /^[\w-]{43}$/.test(token) && await Notebook.findOne({ 'share.tokenHash': hash(token) }, 'share').lean();
  if (!notebook) throw new HttpError(404, 'This link does not exist or is no longer shared');
  const { title, intro, draft, author, items, updatedAt } = notebook.share;
  res.json({
    success: true,
    data: { title, intro, draft, author, updatedAt, items: items.map(({ content, ...item }) => item) },
  });
};

/** Deleted content also leaves notebooks and the copies people can open. */
exports.forgetItems = (ids) => Promise.all([forgetInChats(ids), forgetInNotebooks(ids)]);

/** An answer stays, but not the passage it was taken from. */
const forgetInChats = (ids) => Chat.updateMany(
  { 'messages.sources.contentId': { $in: ids } },
  { $pull: { 'messages.$[].sources': { contentId: { $in: ids } } } },
  { timestamps: false }
);

const forgetInNotebooks = (ids) => Notebook.updateMany(
  { $or: [{ items: { $in: ids } }, { 'share.items.content': { $in: ids } }] },
  [{ $set: {
    items: { $filter: { input: '$items', cond: { $not: { $in: ['$$this', ids] } } } },
    share: { $cond: [
      { $ifNull: ['$share', false] },
      { $mergeObjects: ['$share', { items: { $filter: { input: '$share.items', cond: { $not: { $in: ['$$this.content', ids] } } } } }] },
      '$$REMOVE',
    ] },
  } }],
  { timestamps: false, updatePipeline: true }
);
