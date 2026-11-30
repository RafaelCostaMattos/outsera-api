import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { buildApp } from '../../src/app.ts';

const HEADER = 'year;title;studios;producers;winner';

// Boots a real application instance (with its own :memory: database) from an ad-hoc dataset
// and returns an HTTP client bound to it.
export async function apiFromCsvContent(content: string) {
  const dir = mkdtempSync(join(tmpdir(), 'movielist-'));
  try {
    const csvPath = join(dir, 'movies.csv');
    writeFileSync(csvPath, content);
    return request(await buildApp({ csvPath }));
  } finally {
    // The dataset is fully loaded at startup: serving must not depend on the file anymore.
    // maxRetries: on Windows the handle of the file just read may still be closing.
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}

export const apiFromCsv = (...rows: string[]) => apiFromCsvContent([HEADER, ...rows].join('\n'));
