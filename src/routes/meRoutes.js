import express from 'express';
import { getMyWatched, getMyWatchlist } from '../controllers/userMovieController.js';
import { protect } from '../middleware/authMiddleware.js';
import { validateQuery } from '../middleware/validate.js';
import { myListQuerySchema } from '../validators/movieValidators.js';

const router = express.Router();

// Everything under /me is about the logged-in user
router.use(protect);

router.get('/watchlist', validateQuery(myListQuerySchema), getMyWatchlist);
router.get('/watched', validateQuery(myListQuerySchema), getMyWatched);

export default router;
