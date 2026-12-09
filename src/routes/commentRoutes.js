import express from 'express';
import {
  editComment,
  getOneComment,
  getReplies,
  likeComment,
  removeComment,
  unlikeComment,
} from '../controllers/commentController.js';
import { optionalAuth, protect, requireVerifiedEmail } from '../middleware/authMiddleware.js';
import { validate, validateQuery } from '../middleware/validate.js';
import { listRepliesQuerySchema, updateCommentSchema } from '../validators/commentValidators.js';

const router = express.Router();

// Reading is public ("likedByMe" is filled in when logged in)
router.get('/:id', optionalAuth, getOneComment);
router.get('/:id/replies', optionalAuth, validateQuery(listRepliesQuerySchema), getReplies);

// Writing needs a verified account
router.patch('/:id', protect, requireVerifiedEmail, validate(updateCommentSchema), editComment);
router.post('/:id/like', protect, requireVerifiedEmail, likeComment);
router.delete('/:id/like', protect, requireVerifiedEmail, unlikeComment);

// Deleting only needs a login: even an unverified user may remove their own words,
// and admins moderate (the service checks author-or-admin)
router.delete('/:id', protect, removeComment);

export default router;
