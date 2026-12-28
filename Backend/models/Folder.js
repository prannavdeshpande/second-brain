const mongoose = require('mongoose');

const FolderSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.ObjectId, ref: 'User', required: true },
  name: { type: String, required: true, trim: true },
}, { timestamps: true });

FolderSchema.index({ user: 1, name: 1 }, { unique: true });

module.exports = mongoose.model('Folder', FolderSchema);
