import { findOrCreateMovie } from '../services/movieService.js';
import { getMovieStats, listMyMovies, toPublicMe, updateMyStatus } from '../services/userMovieService.js';
import { toPublicMovie } from './movieController.js';

// PUT /movies/:id/me   (logged in + verified email)
// body: any of { watched: true|false, recommend: "UP"|"DOWN"|null, inWatchlist: true|false }
const setMyMovieStatus = async (req, res) => {
  const movie = await findOrCreateMovie(req.params.id);
  if (!movie) {
    return res.status(404).json({ message: 'Movie not found' });
  }

  let me;
  try {
    me = await updateMyStatus(req.user.id, movie.id, req.body);
  } catch (error) {
    if (error.status === 400) {
      return res.status(400).json({ message: error.message });
    }
    throw error;
  }

  const stats = await getMovieStats(movie.id);
  res.json({ me, stats });
};

// Shared by the two list endpoints below
const sendMyList = (filter, orderBy) => async (req, res) => {
  const { page, limit } = req.validatedQuery;
  const { rows, pagination } = await listMyMovies(req.user.id, { filter, orderBy, page, limit });

  res.json({
    movies: rows.map((row) => ({ ...toPublicMovie(row.movie), me: toPublicMe(row) })),
    pagination,
  });
};

// GET /me/watchlist   (logged in) - most recently added first
const getMyWatchlist = sendMyList({ inWatchlist: true }, { watchlistedAt: 'desc' });

// GET /me/watched   (logged in) - most recently watched first
const getMyWatched = sendMyList({ watched: true }, { watchedAt: 'desc' });

export { setMyMovieStatus, getMyWatchlist, getMyWatched };
