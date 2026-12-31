const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const UserSchema = new mongoose.Schema({
  name: { type: String, default: 'New User', trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, select: false },
  avatar: { type: String },
  googleId: { type: String, unique: true, sparse: true },
  githubId: { type: String, unique: true, sparse: true },
  // Language code for answers and summaries. Unset: that of the question, or of the item.
  language: { type: String },
  // Included in tokens; raising it signs the user out everywhere.
  tokenVersion: { type: Number, default: 0 },
  dismissedTopics: { type: [String], select: false, default: undefined },
}, {
  timestamps: true,
  toJSON: {
    transform: (doc, { password, tokenVersion, dismissedTopics, googleId, githubId, __v, ...user }) => ({
      ...user,
      providers: [googleId && 'google', githubId && 'github'].filter(Boolean),
    }),
  },
});

UserSchema.pre('save', async function () {
  if (this.password && this.isModified('password')) {
    this.password = await bcrypt.hash(this.password, 10);
  }
});

module.exports = mongoose.model('User', UserSchema);
