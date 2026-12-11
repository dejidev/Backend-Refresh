// Builds the Express app: middleware, routes, error handling.
// It does NOT start the server (index.js does), so tests can import the app and
// send requests to it with Supertest without opening a port.
import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import swaggerUi from 'swagger-ui-express';

import authRoutes from './routes/authRoutes.js';
import userRoutes from './routes/userRoutes.js';
import movieRoutes from './routes/movieRoutes.js';
import meRoutes from './routes/meRoutes.js';
import trendingRoutes from './routes/trendingRoutes.js';
import commentRoutes from './routes/commentRoutes.js';
import devRoutes from './routes/devRoutes.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';
import { openApiSpec } from './docs/openapi.js';

const isProduction = process.env.NODE_ENV === 'production';

// Which websites (frontends) may call this API from the browser.
// CORS_ORIGINS="https://my-app.com,https://www.my-app.com" (falls back to CLIENT_URL).
// Outside production, any http://localhost:<port> is allowed too, for local frontend work.
const allowedOrigins = (process.env.CORS_ORIGINS || process.env.CLIENT_URL || '')
  .split(',')
  .map((origin) => origin.trim().replace(/\/$/, ''))
  .filter(Boolean);
const LOCALHOST = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

const isAllowedOrigin = (origin) =>
  allowedOrigins.includes(origin) || (!isProduction && LOCALHOST.test(origin));

const app = express();

// Needed for correct req.protocol / rate-limit IPs when running behind a proxy (Render, Railway, etc.)
if (isProduction) {
  app.set('trust proxy', 1);
}

// Security headers (hides "X-Powered-By: Express", stops clickjacking, MIME sniffing, ...)
app.use(helmet());

app.use(
  cors({
    // No Origin header = not a browser (curl, Requestly, another server): CORS doesn't apply
    origin: (origin, callback) => callback(null, !origin || isAllowedOrigin(origin)),
    credentials: true, // let the browser send our login cookie
  })
);

// CSRF guard. The login cookie is SameSite=None in production (the frontend lives on another
// site), so a browser would also attach it to a form another website submits to us. CORS only
// stops other sites *reading* responses, not sending requests, so refuse any request that
// changes data and comes from a website that isn't ours or on the allowed list.
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
app.use((req, res, next) => {
  const origin = req.get('origin');
  if (SAFE_METHODS.has(req.method) || !origin) return next(); // no Origin = not a browser
  const ownOrigin = `${req.protocol}://${req.get('host')}`; // e.g. the /docs page on this API
  if (origin === ownOrigin || isAllowedOrigin(origin)) return next();
  res.status(403).json({ message: 'Requests from this website are not allowed' });
});

// A general safety net against one IP hammering the API. Generous: a movie page alone
// makes ~5 requests. Login/register and commenting have their own stricter limits.
app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: isProduction ? 1000 : 10_000,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { message: 'Too many requests. Please slow down and try again in a few minutes.' },
  })
);

app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: false, limit: '10kb' })); // HTML forms / Postman "x-www-form-urlencoded"
app.use(cookieParser());

// Health check: hosting platforms ping this to see if the app is alive
app.get('/', (req, res) => {
  res.json({ status: 'ok', docs: '/docs' });
});

// API documentation: the interactive page, and the raw OpenAPI file (for code generators, Postman, ...)
app.get('/docs/openapi.json', (req, res) => res.json(openApiSpec));
app.use('/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec, { customSiteTitle: 'Backend Refresh API' }));

app.use('/auth', authRoutes);
app.use('/users', userRoutes);
app.use('/movies', movieRoutes);
app.use('/me', meRoutes);
app.use('/trending', trendingRoutes);
app.use('/comments', commentRoutes);

// Helper pages for local testing only (e.g. /dev/google-login). Never on the live site.
if (!isProduction) {
  app.use('/dev', devRoutes);
}

app.use(notFound);
app.use(errorHandler);

export default app;
