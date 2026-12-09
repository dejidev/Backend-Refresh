import express from 'express';
import { getTrendingHereMovies, getTrendingWorldwide } from '../controllers/trendingController.js';
import { validateQuery } from '../middleware/validate.js';
import { trendingHereQuerySchema, trendingWorldwideQuerySchema } from '../validators/movieValidators.js';

const router = express.Router();

router.get('/worldwide', validateQuery(trendingWorldwideQuerySchema), getTrendingWorldwide);
router.get('/here', validateQuery(trendingHereQuerySchema), getTrendingHereMovies);

export default router;
