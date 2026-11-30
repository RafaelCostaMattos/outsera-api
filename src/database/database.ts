import Database from 'better-sqlite3';

// Silver layer: typed, normalized tables. The Bronze layer is the CSV file itself.
const SCHEMA = `
  CREATE TABLE movies (
    id      INTEGER PRIMARY KEY,
    year    INTEGER NOT NULL,
    title   TEXT    NOT NULL,
    studios TEXT    NOT NULL,
    winner  INTEGER NOT NULL CHECK (winner IN (0, 1)),
    -- Idempotent load: a row repeated by accident must not become a second award.
    UNIQUE (year, title)
  ) STRICT;

  CREATE TABLE producers (
    id   INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE
  ) STRICT;

  CREATE TABLE movie_producers (
    movie_id    INTEGER NOT NULL REFERENCES movies (id),
    producer_id INTEGER NOT NULL REFERENCES producers (id),
    PRIMARY KEY (movie_id, producer_id)
  ) STRICT, WITHOUT ROWID;

  -- Partial covering index: the analytical query only ever reads winners (year + rowid).
  CREATE INDEX idx_movies_winner_year ON movies (year) WHERE winner = 1;

  -- Audit trail of the ETL: the only channel between the write side (ingestion) and the read side (/health).
  CREATE TABLE ingestion_runs (
    id                    INTEGER PRIMARY KEY,
    rows_read             INTEGER NOT NULL,
    valid_movies_inserted INTEGER NOT NULL,
    distinct_producers    INTEGER NOT NULL,
    ingestion_duration_ms REAL    NOT NULL
  ) STRICT;
`;

export function createDatabase(): Database.Database {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  db.exec(SCHEMA);
  return db;
}
