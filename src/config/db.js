import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.ts';

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });

const prisma = new PrismaClient({
    adapter,
    // Every SQL query is very noisy, so it's opt-in: set LOG_QUERIES=true in .env to see them
    log: [
      ...(process.env.LOG_QUERIES === 'true' ? ['query'] : []),
      ...(process.env.NODE_ENV === 'development' ? ['info', 'warn'] : []),
      'error',
    ],
});

const connectDB = async () => {
    try {
        await prisma.$connect();
        console.log('Database connected');
    } catch (error) {
        console.error('Database connection error:', error);
        process.exit(1);
    }
};

const disconnectDB = async () => {
    try {
        await prisma.$disconnect();
        console.log('Database disconnected');
    }
    catch (error) {
        console.error('Database disconnection error:', error);
    }
};



export { prisma, connectDB, disconnectDB };