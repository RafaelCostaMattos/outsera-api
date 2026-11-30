import type Database from 'better-sqlite3';

export type AwardIntervalRow = {
  producer: string;
  interval: number;
  previousWin: number;
  followingWin: number;
  isMin: 0 | 1;
  isMax: 0 | 1;
};

export type IngestionRun = {
  rowsRead: number;
  validMoviesInserted: number;
  distinctProducers: number;
  ingestionDurationMs: number;
};

// Gold layer: one row per pair of consecutive wins of the same producer, keeping only the global extremes.
// shortcut: computed per request (microseconds at this scale, data is immutable after startup);
// materialize it into a table at the end of ingestion if the dataset grows.
const EXTREME_AWARD_INTERVALS = `
  WITH gaps AS (
    SELECT mp.producer_id,
           LAG(m.year) OVER (PARTITION BY mp.producer_id ORDER BY m.year ASC, m.id ASC) AS previousWin,
           m.year AS followingWin
    FROM movies m
    JOIN movie_producers mp ON mp.movie_id = m.id
    WHERE m.winner = 1
  ),
  intervals AS (
    SELECT producer_id, previousWin, followingWin,
           followingWin - previousWin AS "interval",
           MIN(followingWin - previousWin) OVER () AS minInterval,
           MAX(followingWin - previousWin) OVER () AS maxInterval
    FROM gaps
    WHERE previousWin IS NOT NULL
  )
  SELECT p.name AS producer, i."interval", i.previousWin, i.followingWin,
         i."interval" = i.minInterval AS isMin,
         i."interval" = i.maxInterval AS isMax
  FROM intervals i
  JOIN producers p ON p.id = i.producer_id
  WHERE i."interval" IN (i.minInterval, i.maxInterval)
  ORDER BY i.previousWin ASC, i.followingWin ASC, p.name ASC
`;

const LAST_INGESTION_RUN = `
  SELECT rows_read AS rowsRead,
         valid_movies_inserted AS validMoviesInserted,
         distinct_producers AS distinctProducers,
         ingestion_duration_ms AS ingestionDurationMs
  FROM ingestion_runs
  ORDER BY id DESC
  LIMIT 1
`;

// Read side: only talks to the database, never to the CSV.
export function createMetricsRepository(db: Database.Database) {
  const extremeAwardIntervals = db.prepare<[], AwardIntervalRow>(EXTREME_AWARD_INTERVALS);
  const lastIngestionRun = db.prepare<[], IngestionRun>(LAST_INGESTION_RUN);

  return {
    findExtremeAwardIntervals: () => extremeAwardIntervals.all(),
    findLastIngestionRun: () => lastIngestionRun.get(),
  };
}

export type MetricsRepository = ReturnType<typeof createMetricsRepository>;
