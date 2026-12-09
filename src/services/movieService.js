// Saving TMDB movies into our database, and finding movies by id.
// Used by the movie controller and the import script.
import { prisma } from '../config/db.js';
import { fetchTmdbMovie, getGenreMap, pickTrailerKey, toMovieData } from './tmdb.js';

// Largest value a PostgreSQL INTEGER (Prisma Int) can hold
const MAX_INT = 2_147_483_647;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TMDB_ID_PATTERN = /^\d+$/;

// Works out what kind of id a URL contains: our UUID, a TMDB id, or nonsense
const parseMovieId = (id) => {
  if (UUID_PATTERN.test(id)) return { id };
  if (TMDB_ID_PATTERN.test(id) && Number(id) > 0 && Number(id) <= MAX_INT) {
    return { tmdbId: Number(id) };
  }
  return null;
};

// Fetches one movie's FULL details (incl. trailer) from TMDB and saves it (insert or update).
// upsert also makes two people opening the same new movie at once safe.
const saveFromTmdb = async (tmdbId) => {
  const tmdbMovie = await fetchTmdbMovie(tmdbId);
  const data = {
    ...toMovieData(tmdbMovie),
    trailerKey: pickTrailerKey(tmdbMovie.videos),
    detailsFetchedAt: new Date(),
  };

  return prisma.movie.upsert({
    where: { tmdbId: data.tmdbId },
    create: data,
    update: data,
  });
};

// Saves a page of TMDB *list* results (popular, search, discover, trending).
// List results have no runtime or trailer, so when a movie already exists we never
// overwrite its good data with missing data. Returns the saved movies in the same order.
const saveListResults = async (results) => {
  const genreMap = await getGenreMap();

  // No transaction needed: each movie is saved on its own, so they run in parallel
  return Promise.all(
    results.map((result) => {
      const data = toMovieData(result, genreMap);

      const update = { ...data };
      if (update.runtime === null) delete update.runtime;
      if (update.genres.length === 0) delete update.genres;

      return prisma.movie.upsert({
        where: { tmdbId: data.tmdbId },
        create: data,
        update,
      });
    })
  );
};

// Finds a movie by URL id (our UUID or a TMDB id). A TMDB id we haven't saved yet
// is fetched from TMDB and saved. Returns null if the movie doesn't exist.
const findOrCreateMovie = async (rawId) => {
  const parsed = parseMovieId(rawId);
  if (!parsed) return null;

  const movie = await prisma.movie.findUnique({ where: parsed });
  if (movie || parsed.id) return movie; // found, or an unknown UUID

  try {
    return await saveFromTmdb(parsed.tmdbId);
  } catch (error) {
    if (error.status === 404) return null; // TMDB doesn't know it either
    throw error; // TMDB down etc.
  }
};

// Finds the TMDB id for a URL id, without calling TMDB.
// Our UUID -> look it up; a TMDB number -> use it directly. Returns null if unknown.
const resolveTmdbId = async (rawId) => {
  const parsed = parseMovieId(rawId);
  if (!parsed) return null;
  if (parsed.tmdbId) return parsed.tmdbId;

  const movie = await prisma.movie.findUnique({ where: { id: parsed.id }, select: { tmdbId: true } });
  return movie?.tmdbId ?? null;
};

export { parseMovieId, saveFromTmdb, saveListResults, findOrCreateMovie, resolveTmdbId };
