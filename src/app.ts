import express, { type ErrorRequestHandler } from 'express';
import { loadConfig } from './config/env.ts';
import { createDatabase } from './database/database.ts';
import { ingestMovies } from './modules/ingestion/ingestionService.ts';
import { createMetricsRepository } from './modules/metrics/metricsRepository.ts';
import { metricsRoutes } from './modules/metrics/metricsRoutes.ts';
import { createMetricsService } from './modules/metrics/metricsService.ts';

// The cause goes to the server log only; the client gets a stable, generic body.
const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ error: 'Internal Server Error', message: 'An unexpected error occurred' });
};

// Each instance owns its private in-memory database, loaded from the CSV before any request is served.
export async function buildApp({ csvPath = loadConfig().csvFilePath }: { csvPath?: string } = {}) {
  const db = createDatabase();
  await ingestMovies(db, csvPath);

  const app = express();
  app.disable('x-powered-by');
  // Exposed so whoever owns the instance can close its database (the 500 integration test relies on it).
  app.locals.db = db;

  app.use(metricsRoutes(createMetricsService(createMetricsRepository(db))));
  app.use((req, res) => {
    res.status(404).json({ error: 'Not Found', message: `Route ${req.method} ${req.path} not found` });
  });
  app.use(errorHandler);

  return app;
}
