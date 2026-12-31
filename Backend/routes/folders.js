const express = require('express');
const folders = require('../controllers/folderController');
const { protect } = require('../middleware/authMiddleware');
const { asyncHandler } = require('../utils/http');

const router = express.Router();
router.use(protect);

router.route('/').get(asyncHandler(folders.listFolders)).post(asyncHandler(folders.createFolder));
router.route('/:id').put(asyncHandler(folders.updateFolder)).delete(asyncHandler(folders.deleteFolder));

module.exports = router;
