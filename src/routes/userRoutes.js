import express from 'express';
import { listUsers, getUser, updateUserRole, deleteUser } from '../controllers/userController.js';
import { protect, authorize } from '../middleware/authMiddleware.js';
import { validate } from '../middleware/validate.js';
import { updateRoleSchema } from '../validators/userValidators.js';

const router = express.Router();

// Every route below needs a logged-in ADMIN
router.use(protect, authorize('ADMIN'));

router.get('/', listUsers);
router.get('/:id', getUser);
router.patch('/:id/role', validate(updateRoleSchema), updateUserRole);
router.delete('/:id', deleteUser);

export default router;
