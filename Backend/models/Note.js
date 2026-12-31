const mongoose = require('mongoose');

/**
 * What a person has distilled from one content item. The layers follow
 * progressive summarization: the text, bold passages, highlights, a summary.
 */
const NoteSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.ObjectId, ref: 'User', required: true },
  content: { type: mongoose.Schema.ObjectId, ref: 'Content', required: true, unique: true },
  // `start` and `end` index into the text; `quote` finds the passage again after an edit.
  marks: [{
    _id: false,
    start: { type: Number, required: true },
    end: { type: Number, required: true },
    level: { type: String, enum: ['bold', 'highlight'], required: true },
    quote: { type: String, required: true },
  }],
  summary: { type: String, default: '' },
  // Raised by every save, so two open tabs can't silently overwrite each other.
  revision: { type: Number, default: 0 },
}, { timestamps: true });

NoteSchema.index({ user: 1 });

module.exports = mongoose.model('Note', NoteSchema);
