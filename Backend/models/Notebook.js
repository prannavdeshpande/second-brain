const mongoose = require('mongoose');

const NotebookSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true, trim: true },
  intro: { type: String, trim: true, default: '' },
  // The person's own writing, in Markdown.
  draft: { type: String, default: '' },
  items: [{ type: mongoose.Schema.ObjectId, ref: 'Content' }],
  // The public page shows this saved copy, never the live notebook.
  share: {
    type: new mongoose.Schema({
      nonce: { type: String, required: true },
      tokenHash: { type: String, required: true },
      updatedAt: { type: Date, required: true },
      title: String,
      intro: String,
      draft: String,
      author: String,
      items: [{
        _id: false,
        content: mongoose.Schema.ObjectId,
        title: String,
        contentType: String,
        fileType: String,
        url: String,
        summary: String,
        highlights: [String],
        text: String,
      }],
    }, { _id: false }),
  },
}, { timestamps: true });

NotebookSchema.index({ user: 1, updatedAt: -1 });
NotebookSchema.index({ items: 1 });
NotebookSchema.index({ 'share.tokenHash': 1 }, { unique: true, partialFilterExpression: { 'share.tokenHash': { $type: 'string' } } });

module.exports = mongoose.model('Notebook', NotebookSchema);
