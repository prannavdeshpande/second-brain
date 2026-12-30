const Folder = require('../models/Folder');
const Content = require('../models/Content');
const { HttpError, str, bool, id } = require('../utils/http');

const readName = (req) => str(req.body.name, 'Name', { required: true, max: 100 });

const KINDS = ['project', 'area', 'resource'];

const view = (folder, itemCount) => ({
  _id: folder._id,
  name: folder.name,
  kind: folder.kind ?? 'resource', // folders made before kinds existed
  goal: folder.goal ?? null,
  deadline: folder.deadline ?? null,
  archivedAt: folder.archivedAt ?? null,
  createdAt: folder.createdAt,
  itemCount,
});

function readDetails(body) {
  const kind = str(body.kind, 'Kind', { max: 20 });
  if (kind && !KINDS.includes(kind)) throw new HttpError(400, `Kind must be one of: ${KINDS.join(', ')}`);
  const set = kind ? { kind } : {};
  const unset = {};
  if (body.goal !== undefined) {
    const goal = str(body.goal, 'Goal', { max: 500 });
    if (goal) set.goal = goal; else unset.goal = 1;
  }
  if (body.deadline !== undefined) {
    const deadline = str(body.deadline, 'Deadline', { max: 40 });
    if (deadline && !/^\d{4}-\d\d-\d\d/.test(deadline)) throw new HttpError(400, 'Deadline must be a date such as 2026-01-31');
    if (deadline && Number.isNaN(Date.parse(deadline))) throw new HttpError(400, 'Deadline is not a valid date');
    if (deadline) set.deadline = new Date(deadline); else unset.deadline = 1;
  }
  return { set, unset };
}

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
    data: folders.map((folder) => view(folder, byFolder.get(String(folder._id)) || 0)),
  });
};

exports.createFolder = async (req, res) => {
  const folder = await Folder.create({ user: req.user._id, name: readName(req), ...readDetails(req.body).set }).catch(rejectDuplicate);
  res.status(201).json({ success: true, data: view(folder, 0) });
};

exports.updateFolder = async (req, res) => {
  const { set, unset } = readDetails(req.body);
  if (req.body.name !== undefined) set.name = readName(req);
  const archived = bool(req.body.archived, 'archived');
  if (archived) set.archivedAt = new Date();
  if (archived === false) unset.archivedAt = 1;
  if (!Object.keys({ ...set, ...unset }).length) throw new HttpError(400, 'Nothing to update');
  const folder = await Folder.findOneAndUpdate(
    { _id: id(req.params.id), user: req.user._id }, { $set: set, $unset: unset }, { returnDocument: 'after', runValidators: true }
  ).catch(rejectDuplicate);
  if (!folder) throw new HttpError(404, 'Folder not found');
  const itemCount = await Content.countDocuments({ user: req.user._id, folder: folder._id, status: { $ne: 'deleting' } });
  res.json({ success: true, data: view(folder, itemCount) });
};

/** The folder's content is kept and moves to the top level. */
exports.deleteFolder = async (req, res) => {
  const folder = await Folder.findOneAndDelete({ _id: id(req.params.id), user: req.user._id });
  if (!folder) throw new HttpError(404, 'Folder not found');
  await Content.updateMany({ user: req.user._id, folder: folder._id }, { $unset: { folder: 1 } });
  res.json({ success: true, message: 'Folder deleted' });
};
