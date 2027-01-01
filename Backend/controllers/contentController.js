const { pipeline } = require('stream/promises');
const Content = require('../models/Content');
const Folder = require('../models/Folder');
const User = require('../models/User');
const Activity = require('../models/Activity');
const ml = require('../services/mlService');
const uploads = require('../services/uploads');
const { enqueue } = require('../services/queue');
const { forgetItems } = require('./notebookController');
const { readText } = require('../services/noteText');
const { highlightsOf } = require('../services/highlights');
const { hasRoom } = require('../services/plans');
const { languageName } = require('../utils/language');
const { HttpError, str, bool, id, tags, paging } = require('../utils/http');

const logActivity = async (userId, action, { _id, title }) => {
  try {
    await Activity.create({ user: userId, action, content: _id, title });
  } catch (error) {
    console.error('Failed to log activity:', error);
  }
};

const canRetry = (c) => ['failed', 'cancelled'].includes(c.status) && (c.contentType !== 'file' || Boolean(c.stagedFile));

/** What the API exposes. Sharing details and processing state are for the owner only. */
function view(content, userId, marked) {
  const { _id, title, description, contentType, source, fileType, size, image, excerpt, createdAt, updatedAt, isPublic } = content;
  const shared = {
    _id, title, description, tags: content.tags, contentType, source, fileType, size, image, excerpt, isPublic, createdAt, updatedAt,
  };
  const owner = content.user; // null if the account has just been deleted
  if (String(owner?._id || owner) !== String(userId)) {
    return { ...shared, isOwner: false, owner: owner?.name ? { name: owner.name } : undefined };
  }
  const { status, error, isFavorite, folder, sharedWith, aiSummary, isPartial, stage } = content;
  return {
    ...shared, isOwner: true, status, error, aiSummary, isPartial, isFavorite,
    stage: status === 'processing' ? stage : undefined, ...marked,
    folder: folder ?? null, sharedWith, canRetry: canRetry(content),
  };
}

async function findOwned(req) {
  const content = await Content.findOne({ _id: id(req.params.id), user: req.user._id, status: { $ne: 'deleting' } });
  if (!content) throw new HttpError(404, 'Content not found');
  return content;
}

async function findVisible(req) {
  const content = await Content.findOne({
    _id: id(req.params.id),
    $or: [
      { user: req.user._id, status: { $ne: 'deleting' } },
      { status: 'ready', $or: [{ sharedWith: req.user._id }, { isPublic: true }] },
    ],
  }).populate('user', 'name');
  if (!content?.user) throw new HttpError(404, 'Content not found');
  return content;
}

async function readFolder(value, userId) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const folder = await Folder.findOne({ _id: id(value, 'folder'), user: userId });
  if (!folder) throw new HttpError(400, 'Folder not found');
  return folder._id;
}

function readUrl(value) {
  const text = str(value, 'url', { max: 2048 });
  if (!text) return undefined;
  if (!URL.canParse(text) || !['http:', 'https:'].includes(new URL(text).protocol)) {
    throw new HttpError(400, 'Enter a valid http or https URL');
  }
  return text;
}

exports.requireRoom = async (req, res, next) => {
  if (!await hasRoom(req.user._id)) throw new HttpError(403, 'Your plan\'s content limit has been reached. Upgrade to add more.');
  next();
};

/** Save the item and return at once; a worker does the indexing. */
exports.uploadContent = async (req, res) => {
  const { file } = req;
  let content;
  try {
    const url = readUrl(req.body.url);
    if (Boolean(file) === Boolean(url)) throw new HttpError(400, 'Provide either a file or a URL');
    content = await Content.create({
      user: req.user._id,
      title: str(req.body.title, 'Title', { required: true, max: 300 }),
      description: str(req.body.description, 'Description', { max: 5000 }),
      tags: tags(req.body.tags),
      folder: await readFolder(req.body.folder, req.user._id),
      isPublic: bool(req.body.isPublic, 'isPublic'),
      source: file ? file.originalname : url,
      contentType: file ? 'file' : 'url',
      ...(file && { fileType: file.extension, size: file.size, stagedFile: file.id }),
    });
  } catch (error) {
    if (file) await uploads.remove(file.id);
    throw error;
  }
  // The account may have been deleted while the file was uploading.
  if (!await User.exists({ _id: req.user._id })) {
    await Content.updateOne({ _id: content._id }, { status: 'deleting' });
    await enqueue(content._id);
    throw new HttpError(401, 'Not authorized to access this route');
  }
  // If this fails the item is still saved, and the sweep will enqueue it.
  await enqueue(content._id).catch((error) => console.error('Enqueue failed:', error));
  await logActivity(req.user._id, 'add_content', content);
  res.status(201).json({ success: true, data: view(content, req.user._id) });
};

async function list(req, res, filter, sort = { createdAt: -1, _id: -1 }) {
  const { limit, page, skip } = paging(req.query);
  const q = str(req.query.q, 'q', { max: 200 });
  const tag = str(req.query.tag, 'tag', { max: 50 });
  const type = str(req.query.type, 'type', { max: 20 });
  const and = [filter];
  if (q) {
    const pattern = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    and.push({ $or: [{ title: pattern }, { description: pattern }, { tags: pattern }] });
  }
  if (tag) and.push({ tags: tag });
  if (type) and.push({ $or: [{ contentType: type }, { fileType: type }] });
  const where = { $and: and };
  const [items, total] = await Promise.all([
    Content.find(where).populate('user', 'name').sort(sort).skip(skip).limit(limit),
    Content.countDocuments(where),
  ]);
  const marked = await highlightsOf(items.map((item) => item._id), req.user._id);
  res.json({
    success: true, count: items.length, total, page, pages: Math.ceil(total / limit),
    data: items.map((item) => view(item, req.user._id, marked.get(item.id))),
  });
}

exports.getAllContent = (req, res) => {
  const filter = { user: req.user._id, status: { $ne: 'deleting' } };
  const folder = str(req.query.folder, 'folder');
  if (folder) filter.folder = folder === 'none' ? null : id(folder, 'folder');
  const favorite = bool(req.query.favorite, 'favorite');
  if (favorite !== undefined) filter.isFavorite = favorite;
  const sort = str(req.query.sort, 'sort') ?? 'created';
  if (!['created', 'opened'].includes(sort)) throw new HttpError(400, 'sort must be created or opened');
  if (sort === 'created') return list(req, res, filter);
  filter.lastOpenedAt = { $ne: null };
  return list(req, res, filter, { lastOpenedAt: -1, _id: -1 });
};

exports.getSharedContent = (req, res) => list(req, res, { sharedWith: req.user._id, status: 'ready' });
exports.getPublicContent = (req, res) => list(req, res, { isPublic: true, status: 'ready' });

exports.getContent = async (req, res) => {
  const content = await findVisible(req);
  const mine = content.user._id.equals(req.user._id);
  if (mine && content.status === 'ready') {
    // Not an edit, so `updatedAt` stays as it was.
    await Content.updateOne({ _id: content._id }, { lastOpenedAt: new Date() }, { timestamps: false });
  }
  const marked = mine ? await highlightsOf([content._id], req.user._id) : new Map();
  res.json({ success: true, data: view(content, req.user._id, marked.get(content.id)) });
};

exports.updateContent = async (req, res) => {
  const content = await findOwned(req);
  const { body } = req;
  const changes = {
    title: body.title === undefined ? undefined : str(body.title, 'Title', { required: true, max: 300 }),
    description: body.description === undefined ? undefined : str(body.description, 'Description', { max: 5000 }) || '',
    tags: tags(body.tags),
    isPublic: bool(body.isPublic, 'isPublic'),
    isFavorite: bool(body.isFavorite, 'isFavorite'),
    folder: await readFolder(body.folder, req.user._id),
  };
  for (const key of Object.keys(changes)) if (changes[key] === undefined) delete changes[key];
  if (!Object.keys(changes).length) throw new HttpError(400, 'Nothing to update');

  const updated = await Content.findOneAndUpdate(
    { _id: content._id, status: { $ne: 'deleting' } }, { $set: changes }, { returnDocument: 'after', runValidators: true }
  );
  if (!updated) throw new HttpError(404, 'Content not found');
  const { isFavorite, ...edits } = changes;
  if (isFavorite && !content.isFavorite) await logActivity(req.user._id, 'favorite_content', updated);
  if (Object.keys(edits).length) await logActivity(req.user._id, 'edit_content', updated);
  res.json({ success: true, data: view(updated, req.user._id) });
};

/** Hidden immediately; the worker then removes vectors, the original and the record. */
exports.deleteContent = async (req, res) => {
  const content = await findOwned(req);
  await Content.updateOne({ _id: content._id }, { status: 'deleting' });
  // Now, not when the worker gets to it: a shared page must lose the item at once.
  await forgetItems([content._id]);
  await enqueue(content._id);
  await logActivity(req.user._id, 'delete_content', content);
  res.json({ success: true, message: 'Content deleted successfully' });
};

exports.cancelContent = async (req, res) => {
  const content = await findOwned(req);
  const after = { returnDocument: 'after' };
  // Nothing has been sent to the ML service yet, so there is nothing to undo.
  let updated = await Content.findOneAndUpdate(
    { _id: content._id, status: 'queued', generation: 0 }, { status: 'cancelled' }, after
  );
  if (!updated) {
    updated = await Content.findOneAndUpdate(
      { _id: content._id, status: { $in: ['queued', 'processing'] } }, { status: 'cancelling' }, after
    );
    if (!updated) throw new HttpError(409, 'This content is not being processed');
    await enqueue(content._id);
  }
  res.json({ success: true, data: view(updated, req.user._id) });
};

exports.retryContent = async (req, res) => {
  const content = await findOwned(req);
  if (!canRetry(content)) {
    throw new HttpError(409, ['failed', 'cancelled'].includes(content.status)
      ? 'The original file is no longer available. Upload it again.'
      : 'Only failed or cancelled content can be retried');
  }
  const updated = await Content.findOneAndUpdate(
    { _id: content._id, status: content.status },
    { $set: { status: 'queued' }, $unset: { error: 1 } },
    { returnDocument: 'after' }
  );
  if (!updated) throw new HttpError(409, 'This content has just changed. Try again.');
  await enqueue(content._id);
  res.json({ success: true, data: view(updated, req.user._id) });
};

/** The text of an item, for reading it in the app. For everyone who can see the item. */
exports.readContent = async (req, res) => {
  const { text, truncated } = await readText(await findVisible(req));
  res.json({ success: true, data: { text, truncated } });
};

/** A small picture of a photo or of the first page of a PDF. */
exports.getCover = async (req, res) => {
  const content = await findVisible(req);
  if (content.contentType !== 'file' || content.status !== 'ready') throw new HttpError(404, 'This item has no cover');
  try {
    const picture = await ml.cover({ _id: content._id, user: content.user._id, fileType: content.fileType });
    res.set({ 'Content-Type': 'image/webp', 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
    res.send(Buffer.from(picture));
  } catch (error) {
    throw error.status === 404 ? new HttpError(404, 'This item has no cover') : new HttpError(503, 'Covers are temporarily unavailable');
  }
};

exports.downloadContent = async (req, res) => {
  const content = await findVisible(req);
  if (content.contentType !== 'file') throw new HttpError(400, 'Only uploaded files can be downloaded');
  let stream;
  if (content.stagedFile) {
    stream = uploads.read(content.stagedFile);
  } else {
    try {
      stream = await ml.openOriginal({ _id: content._id, user: content.user._id });
    } catch (error) {
      throw error.status === 404
        ? new HttpError(404, 'The original file is not available')
        : new HttpError(503, 'Downloads are temporarily unavailable');
    }
  }
  res.attachment(content.source);
  res.set({ 'Content-Type': 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' });
  await pipeline(stream, res);
};

/** `sharedWith` holds only ids; this gives the owner the emails to show beside them. */
exports.listShares = async (req, res) => {
  const { sharedWith } = await findOwned(req);
  const users = await User.find({ _id: { $in: sharedWith } }, 'email').sort({ email: 1 }).lean();
  res.json({ success: true, data: users.map(({ _id, email }) => ({ _id, email })) });
};

exports.shareContent = async (req, res) => {
  const content = await findOwned(req);
  const email = str(req.body.email, 'Email', { required: true, max: 254 });
  const recipient = await User.findOne({ email });
  if (!recipient) throw new HttpError(404, 'User with that email not found');
  if (recipient.id === req.user.id) throw new HttpError(400, 'You cannot share content with yourself');
  const updated = await Content.findOneAndUpdate(
    { _id: content._id, sharedWith: { $ne: recipient._id } },
    { $push: { sharedWith: recipient._id } },
    { returnDocument: 'after' }
  );
  if (!updated) throw new HttpError(400, 'Content already shared with this user');
  await logActivity(req.user._id, 'share_content', content);
  res.json({ success: true, message: `Content shared with ${email}`, data: view(updated, req.user._id) });
};

exports.unshareContent = async (req, res) => {
  const content = await findOwned(req);
  const updated = await Content.findOneAndUpdate(
    { _id: content._id }, { $pull: { sharedWith: id(req.params.userId, 'user') } }, { returnDocument: 'after' }
  );
  if (!updated) throw new HttpError(404, 'Content not found');
  res.json({ success: true, data: view(updated, req.user._id) });
};

/** Writes the summary again, or for the first time for items saved before summaries existed. */
exports.summarizeContent = async (req, res) => {
  const content = await findOwned(req);
  if (content.status !== 'ready') throw new HttpError(409, 'This item has not been processed yet');
  let summary;
  try {
    ({ summary } = await ml.summarize(content, { language: languageName(req.user.language) }));
  } catch (error) {
    throw new HttpError(503, error.message);
  }
  if (!summary) throw new HttpError(422, 'This item has too little text to summarize');
  // Not saved if the item was removed or processed again meanwhile.
  await Content.updateOne({ _id: content._id, generation: content.generation, status: 'ready' }, { aiSummary: summary });
  res.json({ success: true, data: { aiSummary: summary } });
};

/** The title, description and picture of a link, before it is saved. */
exports.previewLink = async (req, res) => {
  const url = readUrl(req.body.url);
  if (!url) throw new HttpError(400, 'URL is required');
  try {
    const { type, title, description, image } = await ml.preview(url);
    res.json({ success: true, data: { type, title: title.slice(0, 300), description: description.slice(0, 1000), image } });
  } catch (error) {
    throw new HttpError(error.permanent ? 422 : 503, error.message);
  }
};

exports.findOwned = findOwned;
exports.logActivity = logActivity;
