import express from 'express';
import rateLimit from 'express-rate-limit';
import {
  getCast,
  getGenres,
  getMovie,
  getPopularMovies,
  getWhereToWatch,
  listMovies,
} from '../controllers/movieController.js';
import { setMyMovieStatus } from '../controllers/userMovieController.js';
import { getMostRecommendedMovies } from '../controllers/trendingController.js';
import { getMovieComments, postComment } from '../controllers/commentController.js';
import { optionalAuth, protect, requireVerifiedEmail } from '../middleware/authMiddleware.js';
import { validate, validateQuery } from '../middleware/validate.js';
import {
  countryQuerySchema,
  listMoviesQuerySchema,
  mostRecommendedQuerySchema,
  myMovieSchema,
  pageQuerySchema,
} from '../validators/movieValidators.js';
import { createCommentSchema, listCommentsQuerySchema } from '../validators/commentValidators.js';

const router = express.Router();

// Anti-spam: each user can post at most this many comments/replies per minute.
// Counted per account (not per IP), so people sharing one Wi-Fi don't block each other.
const commentLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: process.env.NODE_ENV === 'production' ? 5 : 100,
  keyGenerator: (req) => req.user.id,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { message: 'You are commenting too fast. Please wait a minute.' },
});

// Fixed paths must come BEFORE /:id, or "popular" and "genres" would be treated as an :id
router.get('/', validateQuery(listMoviesQuerySchema), listMovies);
router.get('/genres', getGenres);
router.get('/popular', validateQuery(pageQuerySchema), getPopularMovies);
router.get('/most-recommended', validateQuery(mostRecommendedQuerySchema), getMostRecommendedMovies);

router.get('/:id', optionalAuth, getMovie); // "me" is included when logged in
router.get('/:id/cast', getCast);
router.get('/:id/where-to-watch', validateQuery(countryQuerySchema), getWhereToWatch);

// Watched / 👍👎 / watchlist: verified users only
router.put('/:id/me', protect, requireVerifiedEmail, validate(myMovieSchema), setMyMovieStatus);

// Discussion: reading is public, posting needs a verified account
router.get('/:id/comments', optionalAuth, validateQuery(listCommentsQuerySchema), getMovieComments);
router.post(
  '/:id/comments',
  protect,
  requireVerifiedEmail,
  commentLimiter,
  validate(createCommentSchema),
  postComment
);

export default router;
