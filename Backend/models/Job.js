const mongoose = require('mongoose');

const JobSchema = new mongoose.Schema({
  content: { type: mongoose.Schema.ObjectId, ref: 'Content', required: true },
  status: { type: String, enum: ['queued', 'running', 'done'], default: 'queued' },
  active: { type: Boolean, default: true },
  attempts: { type: Number, default: 0 },
  runAt: { type: Date, default: Date.now },
  lockToken: { type: String },
  leaseUntil: { type: Date },
  finishedAt: { type: Date },
}, { timestamps: true });

// At most one live job per content item.
JobSchema.index({ content: 1 }, { unique: true, partialFilterExpression: { active: true } });
JobSchema.index({ active: 1, runAt: 1 });
JobSchema.index({ finishedAt: 1 }, { expireAfterSeconds: 7 * 24 * 3600 });

module.exports = mongoose.model('Job', JobSchema);
