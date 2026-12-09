import { prisma } from '../config/db.js';
import { ROLES } from '../validators/userValidators.js';

// Never send password or reset-token fields to the client
const userFields = {
  id: true,
  email: true,
  name: true,
  role: true,
  isEmailVerified: true,
  createdAt: true,
  updatedAt: true,
};

// GET /users?page=1&limit=20&role=ADMIN   (admin only)
const listUsers = async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
  const where = ROLES.includes(req.query.role) ? { role: req.query.role } : {};

  const [users, total] = await prisma.$transaction([
    prisma.user.findMany({
      where,
      select: userFields,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.user.count({ where }),
  ]);

  res.json({
    users,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });
};

// GET /users/:id   (admin only)
const getUser = async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.params.id },
    select: userFields,
  });

  if (!user) {
    return res.status(404).json({ message: 'User not found' });
  }

  res.json({ user });
};

// PATCH /users/:id/role   (admin only)   body: { role }
const updateUserRole = async (req, res) => {
  const { id } = req.params;
  const { role } = req.body;

  // Stops an admin from accidentally demoting themselves and locking everyone out
  if (id === req.user.id) {
    return res.status(400).json({ message: 'You cannot change your own role' });
  }

  const existing = await prisma.user.findUnique({ where: { id }, select: { id: true } });
  if (!existing) {
    return res.status(404).json({ message: 'User not found' });
  }

  const user = await prisma.user.update({
    where: { id },
    data: { role },
    select: userFields,
  });

  res.json({ message: `Role updated to ${role}`, user });
};

// DELETE /users/:id   (admin only)
const deleteUser = async (req, res) => {
  const { id } = req.params;

  if (id === req.user.id) {
    return res.status(400).json({ message: 'You cannot delete your own account here' });
  }

  const existing = await prisma.user.findUnique({ where: { id }, select: { id: true } });
  if (!existing) {
    return res.status(404).json({ message: 'User not found' });
  }

  await prisma.user.delete({ where: { id } });
  res.json({ message: 'User deleted' });
};

export { listUsers, getUser, updateUserRole, deleteUser };
