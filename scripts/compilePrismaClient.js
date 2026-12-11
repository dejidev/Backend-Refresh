// Turns Prisma's generated TypeScript client (src/generated/prisma/*.ts) into plain .js files.
//
// Why: Node 24 can run .ts files directly, so locally everything works. But hosts that bundle
// the app (Vercel) only copy files they can trace from your JavaScript imports, and they don't
// follow a .js -> .ts import, so the Prisma client goes missing in production
// ("Cannot find module .../src/generated/prisma/client"). Plain .js files are traced normally.
//
// Runs as part of `npm run build`, right after `prisma generate`. Uses Node's own type stripper,
// so there is no extra dependency.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../src/generated/prisma/', import.meta.url));

// './enums.ts' -> './enums.js' (only relative imports; packages are left alone)
const RELATIVE_TS_IMPORT = /((?:from|import)\s*\(?\s*)(['"])(\.{1,2}\/[^'"]+)\.ts\2/g;

const walk = async (dir) => {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = await Promise.all(
    entries.map((entry) => {
      const path = join(dir, entry.name);
      return entry.isDirectory() ? walk(path) : [path];
    })
  );
  return files.flat();
};

const tsFiles = (await walk(ROOT))
  .filter((file) => file.endsWith('.ts') && !file.endsWith('.d.ts'));

if (tsFiles.length === 0) {
  console.error('No generated Prisma files found. Run `prisma generate` first.');
  process.exit(1);
}

for (const file of tsFiles) {
  const source = await readFile(file, 'utf8');
  const js = stripTypeScriptTypes(source).replace(RELATIVE_TS_IMPORT, '$1$2$3.js$2');
  await writeFile(file.replace(/\.ts$/, '.js'), js);
}

console.log(`✔ Compiled ${tsFiles.length} Prisma client files to .js`);
