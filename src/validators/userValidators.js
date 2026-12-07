import { z } from 'zod';

const ROLES = ['USER', 'ADMIN'];

const updateRoleSchema = z.object({
  role: z.enum(ROLES, { message: `Role must be one of: ${ROLES.join(', ')}` }),
});

export { ROLES, updateRoleSchema };
