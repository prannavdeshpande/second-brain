const mongoose = require('mongoose');

/** A conversation about the person's saved content. */
const ChatSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true, trim: true },
  // Set if the whole chat is about one item.
  about: { type: mongoose.Schema.ObjectId, ref: 'Content' },
  messages: [{
    question: { type: String, required: true },
    // From the person's notes, and what AI added from its own knowledge.
    answer: { type: String, default: '' },
    general: { type: String, default: '' },
    sources: [{
      _id: false,
      index: Number,
      contentId: mongoose.Schema.ObjectId,
      title: String,
      contentType: { type: String },
      source: String,
      page: Number,
      score: Number,
      snippet: String,
    }],
    createdAt: { type: Date, default: Date.now },
  }],
}, { timestamps: true });

ChatSchema.index({ user: 1, updatedAt: -1 });
ChatSchema.index({ 'messages.sources.contentId': 1 });

module.exports = mongoose.model('Chat', ChatSchema);
