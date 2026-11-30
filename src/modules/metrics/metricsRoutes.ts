import express, { type RequestHandler } from 'express';
import type { MetricsService } from './metricsService.ts';

const methodNotAllowed: RequestHandler = (req, res) => {
  res
    .status(405)
    .set('Allow', 'GET, HEAD')
    .json({ error: 'Method Not Allowed', message: `${req.method} is not supported on ${req.path}` });
};

export function metricsRoutes(service: MetricsService) {
  const router = express.Router();

  router
    .route('/producers/awards-intervals')
    .get((_req, res) => {
      res.json(service.getAwardIntervals());
    })
    .all(methodNotAllowed);

  router
    .route('/health')
    .get((_req, res) => {
      res.json(service.getHealth());
    })
    .all(methodNotAllowed);

  return router;
}
