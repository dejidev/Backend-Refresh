// Fills the database with real movies from TMDB, with FULL details (runtime, genres).
//
//   npm run import-movies                 -> 5 pages of popular movies (100 movies)
//   npm run import-movies -- 10           -> 10 pages (200 movies)
//   npm run import-movies -- 3 top_rated  -> 3 pages of top rated movies
//
// Lists: popular, top_rated, now_playing, upcoming
// Safe to run again: existing movies are updated, never duplicated.
import { prisma } from '../src/config/db.js';
import { fetchTmdbMovieList } from '../src/services/tmdb.js';
import { saveFromTmdb } from '../src/services/movieService.js';

const LISTS = ['popular', 'top_rated', 'now_playing', 'upcoming'];
const CONCURRENCY = 5; // movies fetched at the same time; keeps us well under TMDB's rate limit

const pages = Number(process.argv[2] ?? 5);
const list = process.argv[3] ?? 'popular';

if (!Number.isInteger(pages) || pages < 1 || pages > 50 || !LISTS.includes(list)) {
  console.error(`Usage: npm run import-movies -- [pages 1-50] [${LISTS.join('|')}]`);
  process.exit(1);
}

// Runs task(item) for every item, at most `limit` at a time
const runInBatches = async (items, limit, task) => {
  for (let i = 0; i < items.length; i += limit) {
    await Promise.all(items.slice(i, i + limit).map(task));
  }
};

const before = await prisma.movie.count();
let imported = 0;
const failed = [];

try {
  for (let page = 1; page <= pages; page++) {
    const { results, total_pages: totalPages } = await fetchTmdbMovieList(list, page);

    // The list only has short info; fetch each movie's full details
    await runInBatches(results, CONCURRENCY, async (result) => {
      try {
        await saveFromTmdb(result.id);
        imported++;
      } catch (error) {
        failed.push(`${result.title} (${result.id}): ${error.message}`);
      }
    });

    console.log(`Page ${page}/${pages}: ${imported} movies imported so far`);
    if (page >= totalPages) break;
  }

  const after = await prisma.movie.count();
  console.log(`\n✔ Done. ${imported} movies imported from "${list}" (${after - before} new).`);
  console.log(`  Movies in database: ${after}`);
  if (failed.length) {
    console.log(`\n✖ ${failed.length} failed:\n  ${failed.join('\n  ')}`);
    process.exitCode = 1;
  }
} catch (error) {
  console.error('Import stopped:', error.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
