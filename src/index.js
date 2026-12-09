import 'dotenv/config'; // must be first so every module sees the env vars
import express from 'express';
import cookieParser from 'cookie-parser';
import { connectDB, disconnectDB } from './config/db.js';

import authRoutes from './routes/authRoutes.js';
import userRoutes from './routes/userRoutes.js';
import movieRoutes from './routes/movieRoutes.js';
import meRoutes from './routes/meRoutes.js';
import trendingRoutes from './routes/trendingRoutes.js';
import commentRoutes from './routes/commentRoutes.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';

if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET is not set. Add it to your .env file');
  process.exit(1);
}

const app = express();
const PORT = process.env.PORT || 5001;

// Needed for correct req.protocol / rate-limit IPs when running behind a proxy (Render, Railway, etc.)
if (process.env.NODE_ENV === 'production') {
  app.set('trust proxy', 1);
}

connectDB();

app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: false, limit: '10kb' })); // HTML forms / Postman "x-www-form-urlencoded"
app.use(cookieParser());

app.get('/', (req, res) => {
  res.send('Hello World!');
});

app.use('/auth', authRoutes);
app.use('/users', userRoutes);
app.use('/movies', movieRoutes);
app.use('/me', meRoutes);
app.use('/trending', trendingRoutes);
app.use('/comments', commentRoutes);

app.use(notFound);
app.use(errorHandler);

const server = app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});


//Handle unhandled promise rejections
process.on("unhandledRejection", async (err) => {
  console.error(`Unhandled Rejection: ${err.message}`);
  server.close(async () => {
    await disconnectDB();
    process.exit(1);
  });
});

// Handle uncaught exceptions
process.on("uncaughtException", async (err) => {
  console.error(`Uncaught Exception: ${err.message}`);
  await disconnectDB();
  process.exit(1);
})


//Graceful shutdown
process.on("SIGTERM", async () => {
  console.log("SIGTERM received. Shutting down gracefully...");
  server.close(async () => {
    console.log('Closed out remaining connections.');
    await disconnectDB();
    process.exit(0);
  });
});
