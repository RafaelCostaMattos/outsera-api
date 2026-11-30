import type { AwardIntervalRow, MetricsRepository } from './metricsRepository.ts';

// Key order follows the response format of the specification.
const toAwardInterval = ({ producer, interval, previousWin, followingWin }: AwardIntervalRow) => ({
  producer,
  interval,
  previousWin,
  followingWin,
});

export function createMetricsService(repository: MetricsRepository) {
  return {
    getAwardIntervals() {
      const rows = repository.findExtremeAwardIntervals();
      return {
        min: rows.filter((row) => row.isMin).map(toAwardInterval),
        max: rows.filter((row) => row.isMax).map(toAwardInterval),
      };
    },

    // Reads the database on purpose: a healthy answer also proves the database is reachable.
    getHealth() {
      return { status: 'ok', ...repository.findLastIngestionRun() };
    },
  };
}

export type MetricsService = ReturnType<typeof createMetricsService>;
