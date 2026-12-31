const User = require('../models/User');
const Activity = require('../models/Activity');
const Content = require('../models/Content');
const Folder = require('../models/Folder');
const Note = require('../models/Note');
const Notebook = require('../models/Notebook');
const Chat = require('../models/Chat');
const Subscription = require('../models/Subscription');
const stripeService = require('../services/stripe');
const { enqueue } = require('../services/queue');
const { getPlan } = require('../services/plans');
const { checkPassword } = require('./authController');
const { readLanguage } = require('../utils/language');
const { HttpError, str } = require('../utils/http');

exports.getProfile = async (req, res) => {
  const [{ plan, contentLimit, subscription }, hasPassword] = await Promise.all([
    getPlan(req.user._id),
    User.exists({ _id: req.user._id, password: { $type: 'string' } }),
  ]);
  res.json({
    success: true,
    data: {
      ...req.user.toJSON(),
      hasPassword: Boolean(hasPassword),
      plan,
      contentLimit,
      subscription: subscription && {
        plan: subscription.plan, status: subscription.status, currentPeriodEnd: subscription.currentPeriodEnd,
      },
    },
  });
};

exports.updateProfile = async (req, res) => {
  const { name, language } = req.body;
  if (name === undefined && language === undefined) throw new HttpError(400, 'Nothing to update');
  if (name !== undefined) req.user.name = str(name, 'Name', { required: true, max: 100 });
  if (language !== undefined) req.user.language = readLanguage(language) ?? undefined;
  await req.user.save();
  await exports.getProfile(req, res);
};

exports.getActivity = async (req, res) => {
  const activities = await Activity.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(20);
  res.json({ success: true, data: activities });
};

exports.getStats = async (req, res) => {
  const group = (key) => [{ $group: { _id: key, count: { $sum: 1 } } }, { $sort: { count: -1, _id: 1 } }, { $limit: 10 }];
  const count = (condition) => ({ $sum: { $cond: [condition, 1, 0] } });
  const [result] = await Content.aggregate([
    { $match: { user: req.user._id, status: { $ne: 'deleting' } } },
    {
      $facet: {
        totals: [{
          $group: {
            _id: null,
            totalContents: { $sum: 1 },
            favorites: count('$isFavorite'),
            shared: count({ $gt: [{ $size: { $ifNull: ['$sharedWith', []] } }, 0] }),
            public: count('$isPublic'),
            storageBytes: { $sum: { $ifNull: ['$size', 0] } },
          },
        }],
        types: group({ $ifNull: ['$fileType', '$contentType'] }),
        tags: [{ $unwind: '$tags' }, ...group('$tags')],
      },
    },
  ]);
  const { _id, ...totals } = result.totals[0]
    || { totalContents: 0, favorites: 0, shared: 0, public: 0, storageBytes: 0 };
  const named = (rows) => rows.map((row) => ({ name: row._id, count: row.count }));
  res.json({ success: true, data: { ...totals, types: named(result.types), tags: named(result.tags) } });
};

exports.exportData = async (req, res) => {
  const owned = { user: req.user._id };
  const [contents, folders, activity, notes, notebooks, chats] = await Promise.all([
    Content.find({ ...owned, status: { $ne: 'deleting' } },
      'title description tags contentType source fileType size aiSummary folder isPublic isFavorite createdAt updatedAt').lean(),
    Folder.find(owned, 'name kind goal deadline archivedAt createdAt').lean(),
    Activity.find(owned, 'action title createdAt').lean(),
    Note.find(owned, 'content marks summary updatedAt').lean(),
    Notebook.find(owned, 'title intro draft items createdAt updatedAt').lean(),
    Chat.find(owned, 'title about messages createdAt updatedAt').lean(),
  ]);
  res.attachment('second-brain-export.json');
  res.json({ exportedAt: new Date(), user: req.user, folders, contents, activity, notes, notebooks, chats });
};

exports.deleteAccount = async (req, res) => {
  const user = await User.findById(req.user.id).select('+password');
  if (user.password && !await checkPassword(user, req.body.password)) throw new HttpError(403, 'Password is incorrect');

  const subscription = await Subscription.findOne({ user: user._id });
  if (subscription?.stripeCustomerId) {
    // First, because an account that no longer exists must not keep being billed.
    try {
      await stripeService.getStripe().customers.del(subscription.stripeCustomerId);
    } catch (error) {
      if (error.code !== 'resource_missing') {
        console.error('Could not delete Stripe customer:', error);
        throw new HttpError(502, 'Your subscription could not be cancelled, so your account was not deleted. Try again.');
      }
    }
  }
  // Before the user as well as after: a crash in between must not leave content without
  // an owner, and an upload may finish just before the user goes.
  const removeContent = () => Content.updateMany({ user: user._id }, { status: 'deleting' });
  await removeContent();
  await User.deleteOne({ _id: user._id });
  await removeContent();
  await Promise.all([
    Content.updateMany({ sharedWith: user._id }, { $pull: { sharedWith: user._id } }),
    ...[Folder, Activity, Subscription, Note, Notebook, Chat].map((Model) => Model.deleteMany({ user: user._id })),
  ]);
  for (const contentId of await Content.find({ user: user._id }).distinct('_id')) await enqueue(contentId);
  res.json({ success: true, message: 'Account deleted' });
};
