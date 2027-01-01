const mongoose = require('mongoose');

/**
 * `status` is the single source of truth for processing. Jobs only say "look at
 * this item"; the worker decides what to do from the status it finds.
 *
 *   queued -> processing -> ready | failed
 *   queued | processing -> cancelling -> cancelled
 *   failed | cancelled -> queued            (retry)
 *   anything -> deleting -> (removed)
 */
const STATUSES = ['queued', 'processing', 'ready', 'failed', 'cancelling', 'cancelled', 'deleting'];

const ContentSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.ObjectId, ref: 'User', required: true },
  folder: { type: mongoose.Schema.ObjectId, ref: 'Folder' },
  title: { type: String, required: true, trim: true },
  description: { type: String, trim: true, default: '' },
  tags: { type: [String], default: [] },
  contentType: { type: String, enum: ['file', 'url', 'youtube', 'twitter', 'instagram', 'unknown'], default: 'unknown' },
  source: { type: String, required: true },
  fileType: { type: String },
  size: { type: Number },
  s3Path: { type: String },
  // Upload waiting in GridFS until it has been indexed.
  stagedFile: { type: mongoose.Schema.ObjectId },
  status: { type: String, enum: STATUSES, default: 'queued', required: true },
  error: { type: String },
  // Written by AI, for the owner.
  aiSummary: { type: String },
  // The picture a web page gives to link previews.
  image: { type: String },
  // How the text of a file begins.
  excerpt: { type: String },
  // What is happening while the status is `processing`.
  stage: { type: String },
  // The site gave only a title and description.
  isPartial: { type: Boolean, default: false },
  // Raised for every attempt so the ML service can reject stale ones.
  generation: { type: Number, default: 0 },
  isPublic: { type: Boolean, default: false },
  isFavorite: { type: Boolean, default: false },
  lastOpenedAt: { type: Date },
  sharedWith: [{ type: mongoose.Schema.ObjectId, ref: 'User' }],
}, { timestamps: true });

ContentSchema.index({ user: 1, createdAt: -1 });
ContentSchema.index({ user: 1, lastOpenedAt: -1 });
ContentSchema.index({ sharedWith: 1, createdAt: -1 });
ContentSchema.index({ isPublic: 1, createdAt: -1 }, { partialFilterExpression: { isPublic: true } });
ContentSchema.index({ status: 1, updatedAt: 1 });
ContentSchema.index({ stagedFile: 1 }, { sparse: true });

module.exports = mongoose.model('Content', ContentSchema);
module.exports.UNSETTLED = ['queued', 'processing', 'cancelling', 'deleting'];
