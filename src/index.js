// Starts the server. The app itself (routes, middleware) is built in app.js.
import 'dotenv/config'; // must be first so every module sees the env vars
import app from './app.js';
import { connectDB, disconnectDB } from './config/db.js';

if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET is not set. Add it to your .env file');
  process.exit(1);
}

const PORT = process.env.PORT || 5001;

connectDB();

const server = app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
  console.log(`API docs: http://localhost:${PORT}/docs`);
});

// Handle unhandled promise rejections
process.on('unhandledRejection', async (err) => {
  console.error(`Unhandled Rejection: ${err.message}`);
  server.close(async () => {
    await disconnectDB();
    process.exit(1);
  });
});

// Handle uncaught exceptions
process.on('uncaughtException', async (err) => {
  console.error(`Uncaught Exception: ${err.message}`);
  await disconnectDB();
  process.exit(1);
});

// Graceful shutdown (hosting platforms send SIGTERM when redeploying)
process.on('SIGTERM', async () => {
  console.log('SIGTERM received. Shutting down gracefully...');
  server.close(async () => {
    console.log('Closed out remaining connections.');
    await disconnectDB();
    process.exit(0);
  });
});
