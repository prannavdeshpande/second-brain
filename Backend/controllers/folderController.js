const Folder = require('../models/Folder');
const Content = require('../models/Content');
const { HttpError, str, id } = require('../utils/http');

const readName = (req) => str(req.body.name, 'Name', { required: true, max: 100 });

const rejectDuplicate = (error) => {
  throw error.code === 11000 ? new HttpError(409, 'You already have a folder with this name') : error;
};

exports.listFolders = async (req, res) => {
  const [folders, counts] = await Promise.all([
    Folder.find({ user: req.user._id }).sort({ name: 1 }).lean(),
    Content.aggregate([
      { $match: { user: req.user._id, status: { $ne: 'deleting' }, folder: { $ne: null } } },
      { $group: { _id: '$folder', count: { $sum: 1 } } },
    ]),
  ]);
  const byFolder = new Map(counts.map((c) => [String(c._id), c.count]));
  res.json({
    success: true,
    data: folders.map(({ _id, name, createdAt }) => ({ _id, name, createdAt, itemCount: byFolder.get(String(_id)) || 0 })),
  });
};

exports.createFolder = async (req, res) => {
  const { _id, name, createdAt } = await Folder.create({ user: req.user._id, name: readName(req) }).catch(rejectDuplicate);
  res.status(201).json({ success: true, data: { _id, name, createdAt, itemCount: 0 } });
};

exports.renameFolder = async (req, res) => {
  const folder = await Folder.findOneAndUpdate(
    { _id: id(req.params.id), user: req.user._id }, { name: readName(req) }, { returnDocument: 'after' }
  ).catch(rejectDuplicate);
  if (!folder) throw new HttpError(404, 'Folder not found');
  const itemCount = await Content.countDocuments({ user: req.user._id, folder: folder._id, status: { $ne: 'deleting' } });
  res.json({ success: true, data: { _id: folder._id, name: folder.name, createdAt: folder.createdAt, itemCount } });
};

/** The folder's content is kept and moves to the top level. */
exports.deleteFolder = async (req, res) => {
  const folder = await Folder.findOneAndDelete({ _id: id(req.params.id), user: req.user._id });
  if (!folder) throw new HttpError(404, 'Folder not found');
  await Content.updateMany({ user: req.user._id, folder: folder._id }, { $unset: { folder: 1 } });
  res.json({ success: true, message: 'Folder deleted' });
};
