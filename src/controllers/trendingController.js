import { saveListResults } from '../services/movieService.js';
import { fetchTmdbTrending } from '../services/tmdb.js';
import {
  getMostRecommended,
  getTrendingHere,
  loadMoviesInOrder,
  TRENDING_WEIGHTS,
} from '../services/trendingService.js';
import { createCache } from '../utils/memoryCache.js';
import { toPublicMovie } from './movieController.js';

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

// TMDB's list changes slowly; our own rankings change as users act, so cache them briefly
const worldwideCache = createCache({ ttlMs: 60 * MINUTE });
const hereCache = createCache({ ttlMs: 5 * MINUTE });

// GET /trending/worldwide?window=week&page=1
// What's trending on TMDB (all its users worldwide), today or this week
const getTrendingWorldwide = async (req, res) => {
  const { window = 'week', page } = req.validatedQuery;

  const body = await worldwideCache.wrap(`${window}:${page}`, async () => {
    const list = await fetchTmdbTrending(window, page);
    const saved = await saveListResults(list.results);
    return {
      window,
      movies: saved.map(toPublicMovie),
      pagination: {
        page,
        limit: 20,
        total: list.total_results,
        totalPages: Math.min(list.total_pages, 500),
      },
    };
  });

  res.json(body);
};

// GET /trending/here?days=7&limit=20
// What OUR users are watching, recommending and saving in the last `days` days
const getTrendingHereMovies = async (req, res) => {
  const { days, limit } = req.validatedQuery;

  const body = await hereCache.wrap(`${days}:${limit}`, async () => {
    const since = new Date(Date.now() - days * DAY);
    const ranked = await loadMoviesInOrder(await getTrendingHere({ since, limit }));
    return {
      days,
      scoring: TRENDING_WEIGHTS,
      movies: ranked.map(({ movie, score, activity }) => ({
        ...toPublicMovie(movie),
        trending: { score, ...activity },
      })),
    };
  });

  res.json(body);
};

// GET /movies/most-recommended?minVotes=3&limit=20
// Movies with the best 👍 rate among our users (fairly ranked, see trendingService.wilsonScore)
const getMostRecommendedMovies = async (req, res) => {
  const { minVotes, limit } = req.validatedQuery;

  const body = await hereCache.wrap(`recommended:${minVotes}:${limit}`, async () => {
    const ranked = await loadMoviesInOrder(await getMostRecommended({ minVotes, limit }));
    return {
      minVotes,
      movies: ranked.map(({ movie, recommendation }) => ({ ...toPublicMovie(movie), recommendation })),
    };
  });

  res.json(body);
};

export { getTrendingWorldwide, getTrendingHereMovies, getMostRecommendedMovies };
