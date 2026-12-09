// A user's activity on movies: watched, 👍/👎, watchlist. Plus each movie's totals.
import { prisma } from '../config/db.js';

// What we send as "me" when the user has never touched the movie
const EMPTY_ME = { watched: false, recommend: null, inWatchlist: false };

const toPublicMe = (row) =>
  row ? { watched: row.watched, recommend: row.recommend, inWatchlist: row.inWatchlist } : { ...EMPTY_ME };

// Error with a status, so the controller can turn it into a 400
class UserMovieError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

// Gets the user's current status for a movie
const getMyStatus = async (userId, movieId) => {
  const row = await prisma.userMovie.findUnique({ where: { userId_movieId: { userId, movieId } } });
  return toPublicMe(row);
};

// Applies changes like { watched: true, recommend: 'UP' } and enforces the rules:
//   - 👍/👎 means you've watched it, so it also sets watched = true
//   - un-watching clears your 👍/👎
//   - marking as watched takes it off your watchlist (unless you also set inWatchlist)
// Returns the new "me".
const updateMyStatus = async (userId, movieId, changes) => {
  if (changes.watched === false && changes.recommend) {
    throw new UserMovieError("You can't recommend a movie you haven't watched");
  }

  const where = { userId_movieId: { userId, movieId } };
  const current = await prisma.userMovie.findUnique({ where });
  const now = new Date();

  const next = {
    watched: current?.watched ?? false,
    recommend: current?.recommend ?? null,
    inWatchlist: current?.inWatchlist ?? false,
    watchedAt: current?.watchedAt ?? null,
    recommendedAt: current?.recommendedAt ?? null,
    watchlistedAt: current?.watchlistedAt ?? null,
  };

  if ('watched' in changes) next.watched = changes.watched;
  if ('recommend' in changes) next.recommend = changes.recommend;
  if ('inWatchlist' in changes) next.inWatchlist = changes.inWatchlist;

  // Rules. Only a 👍/👎 sent NOW marks the movie as watched; otherwise an old 👍
  // would undo { watched: false }
  if (changes.recommend) next.watched = true;
  if (!next.watched) next.recommend = null;
  const justWatched = next.watched && !current?.watched;
  if (justWatched && !('inWatchlist' in changes)) next.inWatchlist = false;

  // Timestamps: set when something becomes true / changes, cleared when it's removed
  if (!next.watched) next.watchedAt = null;
  else if (justWatched) next.watchedAt = now;

  if (!next.recommend) next.recommendedAt = null;
  else if (next.recommend !== current?.recommend) next.recommendedAt = now;

  if (!next.inWatchlist) next.watchlistedAt = null;
  else if (!current?.inWatchlist) next.watchlistedAt = now;

  // Nothing left? Delete the row instead of keeping an empty one
  if (!next.watched && !next.recommend && !next.inWatchlist) {
    if (current) await prisma.userMovie.delete({ where });
    return toPublicMe(null);
  }

  const row = await prisma.userMovie.upsert({
    where,
    create: { userId, movieId, ...next },
    update: next,
  });
  return toPublicMe(row);
};

// Totals for a movie's page
const getMovieStats = async (movieId) => {
  const [watched, thumbsUp, thumbsDown, inWatchlists, comments] = await Promise.all([
    prisma.userMovie.count({ where: { movieId, watched: true } }),
    prisma.userMovie.count({ where: { movieId, recommend: 'UP' } }),
    prisma.userMovie.count({ where: { movieId, recommend: 'DOWN' } }),
    prisma.userMovie.count({ where: { movieId, inWatchlist: true } }),
    prisma.comment.count({ where: { movieId, deletedAt: null } }), // comments + replies
  ]);
  return { watched, thumbsUp, thumbsDown, inWatchlists, comments };
};

// A page of the user's movies matching a filter, newest first
const listMyMovies = async (userId, { filter, orderBy, page, limit }) => {
  const where = { userId, ...filter };
  const [rows, total] = await Promise.all([
    prisma.userMovie.findMany({
      where,
      include: { movie: true },
      orderBy,
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.userMovie.count({ where }),
  ]);

  return {
    rows,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
};

export { UserMovieError, getMyStatus, updateMyStatus, getMovieStats, listMyMovies, toPublicMe };
