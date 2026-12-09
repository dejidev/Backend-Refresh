// "Trending here" and "most recommended": rankings built from OUR users' activity.
// These use raw SQL: counting with conditions (COUNT ... FILTER) across many rows is
// exactly what the database is good at, and Prisma's query builder can't express it.
import { prisma } from '../config/db.js';

// Points per action in the trending window. Trending = attention, so 👎 still counts a little,
// and a comment (people talking about it) counts as much as a watch.
const TRENDING_WEIGHTS = { thumbsUp: 3, watched: 2, comments: 2, thumbsDown: 1, watchlisted: 1 };

// Movies ranked by activity since `since`. Returns [{ movieId, score, activity }], best first.
// Two activity sources (UserMovie and Comment) are counted separately, then joined per movie.
// FULL OUTER JOIN keeps movies that appear in only one of them; COALESCE turns their missing counts into 0.
const getTrendingHere = async ({ since, limit }) => {
  const w = TRENDING_WEIGHTS;

  const rows = await prisma.$queryRaw`
    WITH user_movie AS (
      SELECT "movieId",
        COUNT(*) FILTER (WHERE "watchedAt" >= ${since})::int                               AS watched,
        COUNT(*) FILTER (WHERE "recommend" = 'UP'   AND "recommendedAt" >= ${since})::int AS "thumbsUp",
        COUNT(*) FILTER (WHERE "recommend" = 'DOWN' AND "recommendedAt" >= ${since})::int AS "thumbsDown",
        COUNT(*) FILTER (WHERE "inWatchlist" AND "watchlistedAt" >= ${since})::int        AS watchlisted
      FROM "UserMovie"
      WHERE "watchedAt" >= ${since} OR "recommendedAt" >= ${since} OR "watchlistedAt" >= ${since}
      GROUP BY "movieId"
    ),
    comment AS (
      SELECT "movieId", COUNT(*)::int AS comments
      FROM "Comment"
      WHERE "createdAt" >= ${since} AND "deletedAt" IS NULL
      GROUP BY "movieId"
    ),
    activity AS (
      SELECT COALESCE(um."movieId", c."movieId") AS "movieId",
        COALESCE(um.watched, 0)       AS watched,
        COALESCE(um."thumbsUp", 0)    AS "thumbsUp",
        COALESCE(um."thumbsDown", 0)  AS "thumbsDown",
        COALESCE(um.watchlisted, 0)   AS watchlisted,
        COALESCE(c.comments, 0)       AS comments
      FROM user_movie um
      FULL OUTER JOIN comment c ON c."movieId" = um."movieId"
    )
    SELECT *,
      (${w.watched} * watched + ${w.thumbsUp} * "thumbsUp" + ${w.comments} * comments
       + ${w.thumbsDown} * "thumbsDown" + ${w.watchlisted} * watchlisted)::int AS score
    FROM activity
    ORDER BY score DESC, "thumbsUp" DESC
    LIMIT ${limit}
  `;

  return rows.map(({ movieId, score, ...activity }) => ({ movieId, score, activity }));
};

// Wilson score lower bound (95% confidence): the lowest 👍 rate we can be fairly sure of.
// 1 👍 of 1 -> 0.21, but 95 of 100 -> 0.89. So many votes beat a lucky few.
// https://www.evanmiller.org/how-not-to-sort-by-average-rating.html
const wilsonScore = (up, total) => {
  if (total === 0) return 0;
  const z = 1.96;
  const p = up / total;
  return (p + (z * z) / (2 * total) - z * Math.sqrt((p * (1 - p) + (z * z) / (4 * total)) / total)) /
    (1 + (z * z) / total);
};

// Movies our users recommend most, fairly ranked. Only movies with at least `minVotes` 👍/👎.
const getMostRecommended = async ({ minVotes, limit }) => {
  const rows = await prisma.$queryRaw`
    SELECT "movieId",
      COUNT(*) FILTER (WHERE "recommend" = 'UP')::int   AS "thumbsUp",
      COUNT(*) FILTER (WHERE "recommend" = 'DOWN')::int AS "thumbsDown"
    FROM "UserMovie"
    WHERE "recommend" IS NOT NULL
    GROUP BY "movieId"
    HAVING COUNT(*) >= ${minVotes}
  `;

  return rows
    .map(({ movieId, thumbsUp, thumbsDown }) => {
      const total = thumbsUp + thumbsDown;
      return {
        movieId,
        score: wilsonScore(thumbsUp, total),
        recommendation: { thumbsUp, thumbsDown, percent: Math.round((thumbsUp / total) * 100) },
      };
    })
    .sort((a, b) => b.score - a.score || b.recommendation.thumbsUp - a.recommendation.thumbsUp)
    .slice(0, limit);
};

// Loads the movies for ranked rows, keeping the ranking order
const loadMoviesInOrder = async (rankedRows) => {
  const movies = await prisma.movie.findMany({ where: { id: { in: rankedRows.map((row) => row.movieId) } } });
  const byId = new Map(movies.map((movie) => [movie.id, movie]));
  return rankedRows.filter((row) => byId.has(row.movieId)).map((row) => ({ ...row, movie: byId.get(row.movieId) }));
};

export { TRENDING_WEIGHTS, getTrendingHere, getMostRecommended, wilsonScore, loadMoviesInOrder };
