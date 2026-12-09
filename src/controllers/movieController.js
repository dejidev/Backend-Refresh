import { prisma } from '../config/db.js';
import {
  discoverTmdbMovies,
  fetchCredits,
  fetchTmdbMovieList,
  fetchWatchProviders,
  getGenreMap,
  searchTmdbMovies,
} from '../services/tmdb.js';
import { parseMovieId, resolveTmdbId, saveFromTmdb, saveListResults } from '../services/movieService.js';
import { createCache } from '../utils/memoryCache.js';

const HOUR = 60 * 60 * 1000;

// Refresh a saved movie's full details from TMDB when they're older than this
const REFRESH_AFTER_MS = 7 * 24 * HOUR;

// TMDB never returns more than 500 pages of a list
const MAX_TMDB_PAGE = 500;

// Country used for "where to watch" when the client doesn't send one
const DEFAULT_COUNTRY = process.env.DEFAULT_COUNTRY || 'NG';

// Short-lived memory caches so repeat requests don't call TMDB again
const listCache = createCache({ ttlMs: HOUR }); // popular, search, browse pages
const castCache = createCache({ ttlMs: 24 * HOUR });
const providersCache = createCache({ ttlMs: 6 * HOUR });

// Shape sent to the client (see SCOPE.md, "Movie")
const toPublicMovie = (movie) => ({
  id: movie.id,
  tmdbId: movie.tmdbId,
  title: movie.title,
  overview: movie.overview,
  posterPath: movie.posterPath,
  backdropPath: movie.backdropPath,
  // "2010-07-15" instead of a full timestamp; it's a date, not a moment in time
  releaseDate: movie.releaseDate ? movie.releaseDate.toISOString().slice(0, 10) : null,
  runtime: movie.runtime,
  genres: movie.genres,
  tmdbRating: movie.tmdbRating,
  tmdbVoteCount: movie.tmdbVoteCount,
  trailer: movie.trailerKey ? { site: 'YouTube', key: movie.trailerKey } : null,
});

// Pagination object from a TMDB list response
const toPagination = (page, tmdbList) => ({
  page,
  limit: 20,
  total: tmdbList.total_results,
  totalPages: Math.min(tmdbList.total_pages, MAX_TMDB_PAGE),
});

// Full details (runtime, trailer) are missing for movies saved from a list, or may be stale
const needsRefresh = (movie) =>
  !movie.detailsFetchedAt || Date.now() - movie.detailsFetchedAt.getTime() > REFRESH_AFTER_MS;

// GET /movies/:id
// :id is either our UUID or a TMDB id (a number like 27205).
// The first time a TMDB movie is requested, we fetch it from TMDB and save it (cache).
const getMovie = async (req, res) => {
  const parsed = parseMovieId(req.params.id);
  if (!parsed) {
    return res.status(404).json({ message: 'Movie not found' });
  }

  let movie = await prisma.movie.findUnique({ where: parsed });

  if (!movie) {
    if (parsed.id) {
      return res.status(404).json({ message: 'Movie not found' }); // our UUID, but no such movie
    }
    // A TMDB id we haven't saved yet: get it from TMDB and save it
    try {
      movie = await saveFromTmdb(parsed.tmdbId);
    } catch (error) {
      if (error.status === 404) {
        return res.status(404).json({ message: 'Movie not found' });
      }
      throw error; // TMDB down etc. -> error handler (502)
    }
  } else if (needsRefresh(movie)) {
    try {
      movie = await saveFromTmdb(movie.tmdbId);
    } catch (error) {
      // TMDB being down shouldn't break the page: serve the copy we have
      console.error(`Could not refresh movie ${movie.tmdbId} from TMDB:`, error.message);
    }
  }

  res.json({ movie: toPublicMovie(movie) });
};

// GET /movies/popular?page=1
// Popular movies from TMDB (20 per page). Each movie is saved to our database,
// so every movie returned has our id and can be opened with GET /movies/:id.
const getPopularMovies = async (req, res) => {
  const { page } = req.validatedQuery;

  const body = await listCache.wrap(`popular:${page}`, async () => {
    const list = await fetchTmdbMovieList('popular', page);
    const saved = await saveListResults(list.results);
    return { movies: saved.map(toPublicMovie), pagination: toPagination(page, list) };
  });

  res.json(body);
};

// GET /movies/genres
const getGenres = async (req, res) => {
  const genreMap = await getGenreMap();
  res.json({ genres: [...genreMap.values()].sort() });
};

// GET /movies?search=batman&genre=Action&year=2022&sort=popular&page=1
// - With search: searches TMDB by title (sort is ignored; results come by relevance).
//   genre then narrows down that page of results.
// - Without search: browses TMDB's whole catalogue with the genre/year filters and sort.
// Every movie returned is saved to our database.
const listMovies = async (req, res) => {
  const { search, genre, year, sort = 'popular', page } = req.validatedQuery;

  let genreId;
  if (genre) {
    const genreMap = await getGenreMap();
    const match = [...genreMap].find(([, name]) => name.toLowerCase() === genre.toLowerCase());
    if (!match) {
      return res.status(400).json({
        message: `Unknown genre "${genre}". Use one of: ${[...genreMap.values()].sort().join(', ')}`,
      });
    }
    genreId = match[0];
  }

  const cacheKey = JSON.stringify({ search, genreId, year, sort, page });

  const body = await listCache.wrap(cacheKey, async () => {
    let list;
    let results;

    if (search) {
      list = await searchTmdbMovies({ query: search, year, page });
      results = genreId ? list.results.filter((movie) => movie.genre_ids?.includes(genreId)) : list.results;
    } else {
      list = await discoverTmdbMovies({ genreId, year, sort, page });
      results = list.results;
    }

    const saved = await saveListResults(results);
    return { movies: saved.map(toPublicMovie), pagination: toPagination(page, list) };
  });

  res.json(body);
};

// GET /movies/:id/cast
// Top 10 actors, from TMDB
const getCast = async (req, res) => {
  const tmdbId = await resolveTmdbId(req.params.id);
  if (!tmdbId) {
    return res.status(404).json({ message: 'Movie not found' });
  }

  try {
    const cast = await castCache.wrap(tmdbId, async () => {
      const credits = await fetchCredits(tmdbId);
      return credits.cast
        .sort((a, b) => a.order - b.order)
        .slice(0, 10)
        .map((person) => ({
          name: person.name,
          character: person.character || null,
          profilePath: person.profile_path || null,
        }));
    });
    res.json({ cast });
  } catch (error) {
    if (error.status === 404) {
      return res.status(404).json({ message: 'Movie not found' });
    }
    throw error;
  }
};

// GET /movies/:id/where-to-watch?country=NG
// Official services where the movie can be streamed, rented or bought (data: JustWatch via TMDB)
const getWhereToWatch = async (req, res) => {
  const tmdbId = await resolveTmdbId(req.params.id);
  if (!tmdbId) {
    return res.status(404).json({ message: 'Movie not found' });
  }

  const country = req.validatedQuery.country ?? DEFAULT_COUNTRY;

  let allCountries;
  try {
    allCountries = await providersCache.wrap(tmdbId, async () => (await fetchWatchProviders(tmdbId)).results ?? {});
  } catch (error) {
    if (error.status === 404) {
      return res.status(404).json({ message: 'Movie not found' });
    }
    throw error;
  }

  const here = allCountries[country] ?? {};
  const toProviders = (list = []) =>
    list
      .sort((a, b) => a.display_priority - b.display_priority)
      .map((provider) => ({ name: provider.provider_name, logoPath: provider.logo_path || null }));

  res.json({
    country,
    // false = no official options known in this country (TMDB's data for some countries,
    // e.g. Nigeria, is thin). Show availableIn so the user can see where it is available.
    available: country in allCountries,
    // JustWatch page listing every option for this movie in this country
    link: here.link ?? null,
    stream: toProviders(here.flatrate), // included in a subscription (Netflix, Prime, ...)
    free: toProviders([...(here.free ?? []), ...(here.ads ?? [])]), // free, sometimes with ads
    rent: toProviders(here.rent),
    buy: toProviders(here.buy),
    // Other countries where it's available, so the app can suggest switching
    availableIn: Object.keys(allCountries).sort(),
    source: 'JustWatch',
  });
};

export { getMovie, getPopularMovies, getGenres, listMovies, getCast, getWhereToWatch, toPublicMovie };
