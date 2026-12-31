const mongoose = require('mongoose');

const FolderSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.ObjectId, ref: 'User', required: true },
  name: { type: String, required: true, trim: true },
  // Archiving is a date, not a kind, so restoring a folder puts it back where it was.
  kind: { type: String, enum: ['project', 'area', 'resource'], default: 'resource' },
  goal: { type: String, trim: true },
  deadline: { type: Date },
  archivedAt: { type: Date },
}, { timestamps: true });

FolderSchema.index({ user: 1, name: 1 }, { unique: true });

module.exports = mongoose.model('Folder', FolderSchema);
