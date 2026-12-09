import express from 'express';
import {
  getCast,
  getGenres,
  getMovie,
  getPopularMovies,
  getWhereToWatch,
  listMovies,
} from '../controllers/movieController.js';
import { validateQuery } from '../middleware/validate.js';
import { countryQuerySchema, listMoviesQuerySchema, pageQuerySchema } from '../validators/movieValidators.js';

const router = express.Router();

// Fixed paths must come BEFORE /:id, or "popular" and "genres" would be treated as an :id
router.get('/', validateQuery(listMoviesQuerySchema), listMovies);
router.get('/genres', getGenres);
router.get('/popular', validateQuery(pageQuerySchema), getPopularMovies);

router.get('/:id', getMovie);
router.get('/:id/cast', getCast);
router.get('/:id/where-to-watch', validateQuery(countryQuerySchema), getWhereToWatch);

export default router;
