import app from './app.js';
import { env } from './config/env.js';

const start = async (): Promise<void> => {
  try {
    await app.listen({
      port: env.PORT,
      host: env.HOST,
    });
  } catch (error) {
    app.log.error(error, 'Failed to start HireLoop Backend');
    process.exit(1);
  }
};

void start();
