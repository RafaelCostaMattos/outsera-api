import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream';
import { parse } from 'csv-parse';

// Receives the first field a row has beyond the header. Never a real column: header names are lowercased.
export const OVERFLOW = 'OVERFLOW';

export type RawMovieRow = Partial<
  Record<'year' | 'title' | 'studios' | 'producers' | 'winner' | typeof OVERFLOW, string>
>;

const REQUIRED_COLUMNS = ['year', 'title', 'producers', 'winner'];

// Bronze: raw CSV records streamed as-is; cleaning and validation belong to the ingestion service.
export function readMovieRows(csvPath: string): AsyncIterable<RawMovieRow> {
  const parser = parse({
    delimiter: ';',
    bom: true,
    skip_empty_lines: true,
    // Explicit, so a file that mixes line endings is still split at every one of them.
    record_delimiter: ['\r\n', '\n', '\r'],
    // Rows with missing or surplus fields are passed on for the ingestion service to judge:
    // one bad row must not abort the whole load.
    relax_column_count: true,
    relax_quotes: true,
    columns: (header: string[]) => {
      const columns = header.map((name) => name.trim().toLowerCase());
      const missing = REQUIRED_COLUMNS.filter((name) => !columns.includes(name));
      if (missing.length > 0) {
        throw new Error(`invalid CSV header, missing column(s): ${missing.join(', ')}`);
      }
      return [...columns, OVERFLOW];
    },
  });
  // pipeline, not .pipe(): a missing or unreadable file must reject the iteration instead of hanging it
  return pipeline(createReadStream(csvPath), parser, () => {});
}
