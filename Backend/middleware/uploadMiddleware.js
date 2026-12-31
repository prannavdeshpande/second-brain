const path = require('path');
const multer = require('multer');
const uploads = require('../services/uploads');
const { HttpError } = require('../utils/http');

// Keep in step with extract.py
const EXTENSIONS = new Set([
  'pdf', 'docx', 'pptx', 'xlsx', 'epub', 'eml', 'html', 'htm', 'csv', 'txt', 'md',
  'jpg', 'jpeg', 'png', 'gif', 'bmp', 'tiff', 'webp', 'heic', 'heif',
  'mp3', 'mp4', 'wav', 'm4a', 'flac', 'ogg', 'aac', 'mov', 'webm',
]);

const extensionOf = (name) => path.extname(name).slice(1).toLowerCase();

const storage = {
  _handleFile(req, file, cb) {
    const upload = uploads.write(file.originalname);
    const discard = () => uploads.discard(upload).catch((error) => console.error('Discarding an upload failed:', error));
    file.stream.on('error', (error) => { discard(); cb(error); });
    // The client went away part-way through.
    req.once('close', () => { if (!req.complete) discard(); });
    upload.on('error', cb);
    upload.on('finish', () => cb(null, {
      id: upload.id, size: upload.length, extension: extensionOf(file.originalname),
    }));
    file.stream.pipe(upload);
  },
  _removeFile(req, file, cb) {
    uploads.remove(file.id).then(() => cb(null), cb);
  },
};

module.exports = multer({
  storage,
  defParamCharset: 'utf8',
  limits: { fileSize: 50 * 1024 * 1024, files: 1 },
  fileFilter(req, file, cb) {
    const extension = extensionOf(file.originalname);
    if (EXTENSIONS.has(extension)) cb(null, true);
    else cb(new HttpError(415, `Files of type .${extension} are not supported`));
  },
});
