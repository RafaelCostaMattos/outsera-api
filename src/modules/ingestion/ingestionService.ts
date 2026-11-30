import type Database from 'better-sqlite3';
import { OVERFLOW, readMovieRows } from './csvStreamReader.ts';
import { normalizeProducers } from './producerNormalizer.ts';

// Write side: micro-ETL that runs once at startup (Bronze CSV -> Silver tables), in a single transaction.
export async function ingestMovies(db: Database.Database, csvPath: string): Promise<void> {
  const insertMovie = db.prepare(
    'INSERT INTO movies (year, title, studios, winner) VALUES (?, ?, ?, ?) ON CONFLICT (year, title) DO NOTHING',
  );
  // A repeated (year, title) is the same film listed again. Merging it into the first occurrence,
  // instead of dropping it, keeps the result independent of the order of the rows.
  const mergeMovie = db.prepare<[number, number, string], { id: number }>(
    'UPDATE movies SET winner = MAX(winner, ?) WHERE year = ? AND title = ? RETURNING id',
  );
  // The no-op DO UPDATE makes RETURNING also yield the id of an already known producer.
  const upsertProducer = db.prepare<[string], { id: number }>(
    'INSERT INTO producers (name) VALUES (?) ON CONFLICT (name) DO UPDATE SET name = excluded.name RETURNING id',
  );
  const linkProducer = db.prepare('INSERT OR IGNORE INTO movie_producers (movie_id, producer_id) VALUES (?, ?)');
  const recordRun = db.prepare(`
    INSERT INTO ingestion_runs (rows_read, valid_movies_inserted, distinct_producers, ingestion_duration_ms)
    VALUES (?, ?, (SELECT COUNT(*) FROM producers), ?)
  `);

  const startedAt = performance.now();
  let rowsRead = 0;
  let validMoviesInserted = 0;
  const warn = (message: string) => console.warn(`[ingestion] row ${rowsRead} ${message}`);

  db.exec('BEGIN');
  try {
    for await (const row of readMovieRows(csvPath)) {
      rowsRead++;
      if (row[OVERFLOW] !== undefined) {
        // An unquoted ";" inside a value shifts every column after it: the row cannot be trusted.
        // Even an empty surplus field counts: a non-winner row ends in ";", so that is how the shift shows up.
        warn('skipped: more fields than the header');
        continue;
      }
      if (Object.values(row).some((value) => /[\r\n]/.test(value ?? ''))) {
        // Only an unbalanced quote puts a line break inside a field: the record swallowed other lines.
        warn('skipped: line break inside a field (unbalanced quote)');
        continue;
      }
      const year = row.year?.trim() ?? '';
      // Same normalization as producer names: spacing must not split one film in two.
      const title = row.title?.replace(/\s+/g, ' ').trim() ?? '';
      if (!/^\d{1,4}$/.test(year)) {
        warn(`skipped: invalid year "${year}"`);
        continue;
      }
      if (!title) {
        warn('skipped: missing title');
        continue;
      }

      const winner = row.winner?.trim().toLowerCase() === 'yes' ? 1 : 0;
      const inserted = insertMovie.run(Number(year), title, row.studios?.trim() ?? '', winner);
      let movieId = inserted.lastInsertRowid;
      if (inserted.changes === 0) {
        movieId = mergeMovie.get(winner, Number(year), title)!.id;
        warn(`merged: repeats "${title}" (${year})`);
      } else {
        validMoviesInserted++;
      }
      for (const name of normalizeProducers(row.producers ?? '')) {
        linkProducer.run(movieId, upsertProducer.get(name)!.id);
      }
    }
    recordRun.run(rowsRead, validMoviesInserted, Math.round((performance.now() - startedAt) * 100) / 100);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
