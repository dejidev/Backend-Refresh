// Change a user's role from the command line. Use it to create your first admin.
//
//   npm run set-role -- ada@example.com ADMIN
//   npm run set-role -- ada@example.com USER
//
// The user must already exist (register first).
import { prisma } from '../src/config/db.js';
import { ROLES } from '../src/validators/userValidators.js';

const [email, role = 'ADMIN'] = process.argv.slice(2);

if (!email || !ROLES.includes(role)) {
  console.error(`Usage: npm run set-role -- <email> [${ROLES.join('|')}]`);
  process.exit(1);
}

try {
  const user = await prisma.user.update({
    where: { email: email.trim().toLowerCase() },
    data: { role },
    select: { email: true, role: true },
  });
  console.log(`✔ ${user.email} is now ${user.role}`);
} catch (error) {
  if (error.code === 'P2025') {
    console.error(`No user found with email ${email}. Register that account first.`);
  } else {
    console.error(error.message);
  }
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
