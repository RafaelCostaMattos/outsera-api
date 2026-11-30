import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { apiFromCsv } from './helpers.ts';

describe('HTTP contract', () => {
  beforeEach(() => {
    // A CSV_FILE_PATH left in the shell must not redirect the tests that load the default dataset.
    vi.stubEnv('CSV_FILE_PATH', '');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('GET /health reports the startup load of the proposal dataset (Movielist.csv)', async () => {
    const response = await request(await buildApp()).get('/health');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/application\/json/);
    expect(response.body).toEqual({
      status: 'ok',
      rowsRead: 206,
      validMoviesInserted: 206,
      distinctProducers: 359,
      ingestionDurationMs: expect.any(Number),
    });
  });

  it('loads the dataset pointed to by CSV_FILE_PATH', async () => {
    vi.stubEnv('CSV_FILE_PATH', 'tests/integration/fixtures/alternative-dataset.csv');

    const response = await request(await buildApp()).get('/producers/awards-intervals');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      min: [{ producer: 'Producer 2', interval: 1, previousWin: 2008, followingWin: 2009 }],
      max: [{ producer: 'Producer 1', interval: 99, previousWin: 1900, followingWin: 1999 }],
    });
  });

  it('answers HEAD like GET, without a body', async () => {
    const api = await apiFromCsv();

    const response = await api.head('/producers/awards-intervals');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/application\/json/);
    expect(response.text).toBeUndefined();
  });

  it('answers 404 with a JSON body for unknown routes', async () => {
    const api = await apiFromCsv();

    const response = await api.get('/unknown-route');

    expect(response.status).toBe(404);
    expect(response.headers['content-type']).toMatch(/application\/json/);
    expect(response.body).toEqual({ error: 'Not Found', message: 'Route GET /unknown-route not found' });
  });

  it.each([
    ['post', '/producers/awards-intervals'],
    ['put', '/producers/awards-intervals'],
    ['patch', '/producers/awards-intervals'],
    ['delete', '/producers/awards-intervals'],
    ['post', '/health'],
  ] as const)('answers 405 with the Allow header to %s %s', async (method, path) => {
    const api = await apiFromCsv();

    const response = await api[method](path);

    expect(response.status).toBe(405);
    expect(response.headers.allow).toBe('GET, HEAD');
    expect(response.headers['content-type']).toMatch(/application\/json/);
    expect(response.body).toEqual({
      error: 'Method Not Allowed',
      message: `${method.toUpperCase()} is not supported on ${path}`,
    });
  });

  it('answers 500 with a generic JSON body when the database fails, logging the cause', async () => {
    const logError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = await buildApp();
    app.locals.db.close();

    const response = await request(app).get('/producers/awards-intervals');

    expect(response.status).toBe(500);
    expect(response.headers['content-type']).toMatch(/application\/json/);
    expect(response.body).toEqual({ error: 'Internal Server Error', message: 'An unexpected error occurred' });
    expect(logError).toHaveBeenCalledTimes(1);
  });
});
