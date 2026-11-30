import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { apiFromCsv, apiFromCsvContent } from './helpers.ts';

const ENDPOINT = '/producers/awards-intervals';

describe('GET /producers/awards-intervals', () => {
  beforeEach(() => {
    // A CSV_FILE_PATH left in the shell must not redirect the test that loads the default dataset.
    vi.stubEnv('CSV_FILE_PATH', '');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('returns the min and max intervals of the proposal dataset (Movielist.csv)', async () => {
    const response = await request(await buildApp()).get(ENDPOINT);

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/application\/json/);
    expect(response.body).toEqual({
      min: [{ producer: 'Joel Silver', interval: 1, previousWin: 1990, followingWin: 1991 }],
      max: [{ producer: 'Matthew Vaughn', interval: 13, previousWin: 2002, followingWin: 2015 }],
    });
  });

  it('returns every producer tied for the min and for the max interval', async () => {
    const api = await apiFromCsv(
      '2000;Movie A1;Studio;Ann;yes',
      '2001;Movie A2;Studio;Ann;yes',
      '2010;Movie B1;Studio;Bob;yes',
      '2011;Movie B2;Studio;Bob;yes',
      '1980;Movie C1;Studio;Cid;yes',
      '1990;Movie C2;Studio;Cid;yes',
      '1995;Movie D1;Studio;Dan;yes',
      '2005;Movie D2;Studio;Dan;yes',
    );

    const response = await api.get(ENDPOINT);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      min: [
        { producer: 'Ann', interval: 1, previousWin: 2000, followingWin: 2001 },
        { producer: 'Bob', interval: 1, previousWin: 2010, followingWin: 2011 },
      ],
      max: [
        { producer: 'Cid', interval: 10, previousWin: 1980, followingWin: 1990 },
        { producer: 'Dan', interval: 10, previousWin: 1995, followingWin: 2005 },
      ],
    });
  });

  it('measures only consecutive wins of a producer with three awards', async () => {
    const api = await apiFromCsv(
      '2000;Movie A1;Studio;Ann;yes',
      '2003;Movie A2;Studio;Ann;yes',
      '2010;Movie A3;Studio;Ann;yes',
    );

    const response = await api.get(ENDPOINT);

    expect(response.body).toEqual({
      min: [{ producer: 'Ann', interval: 3, previousWin: 2000, followingWin: 2003 }],
      max: [{ producer: 'Ann', interval: 7, previousWin: 2003, followingWin: 2010 }],
    });
  });

  it('lists the same producer once per tied interval', async () => {
    const api = await apiFromCsv(
      '2000;Movie A1;Studio;Ann;yes',
      '2001;Movie A2;Studio;Ann;yes',
      '2002;Movie A3;Studio;Ann;yes',
      '1990;Movie B1;Studio;Bob;yes',
      '1999;Movie B2;Studio;Bob;yes',
    );

    const response = await api.get(ENDPOINT);

    expect(response.body).toEqual({
      min: [
        { producer: 'Ann', interval: 1, previousWin: 2000, followingWin: 2001 },
        { producer: 'Ann', interval: 1, previousWin: 2001, followingWin: 2002 },
      ],
      max: [{ producer: 'Bob', interval: 9, previousWin: 1990, followingWin: 1999 }],
    });
  });

  it('returns the only existing interval as both min and max', async () => {
    const api = await apiFromCsv(
      '2000;Movie A1;Studio;Ann;yes',
      '2004;Movie A2;Studio;Ann;yes',
      '2001;Movie B1;Studio;Bob;yes',
    );

    const response = await api.get(ENDPOINT);

    const onlyInterval = { producer: 'Ann', interval: 4, previousWin: 2000, followingWin: 2004 };
    expect(response.body).toEqual({ min: [onlyInterval], max: [onlyInterval] });
  });

  it('returns empty lists when no producer has won twice', async () => {
    const api = await apiFromCsv(
      '2000;Movie A1;Studio;Ann;yes',
      '2001;Movie B1;Studio;Bob;yes',
      '2002;Movie A2;Studio;Ann;',
    );

    const response = await api.get(ENDPOINT);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ min: [], max: [] });
  });

  it('credits every co-producer whatever the separator, and accepts winner flag variants', async () => {
    const api = await apiFromCsv(
      '2000;Movie 1;Studio;Ann, Bob and Cid;yes',
      '2002;Movie 2;Studio;Dan, Eve, and Cid;YES',
      '2005;Movie 3;Studio; Cid   and Fay ; yes ',
      '2006;Movie 4;Studio;Cid;no',
    );

    const response = await api.get(ENDPOINT);

    expect(response.body).toEqual({
      min: [{ producer: 'Cid', interval: 2, previousWin: 2000, followingWin: 2002 }],
      max: [{ producer: 'Cid', interval: 3, previousWin: 2002, followingWin: 2005 }],
    });
  });

  it('orders producers tied on both years by name', async () => {
    const api = await apiFromCsv(
      '2000;Movie 1;Studio;Zed and Ann;yes',
      '2003;Movie 2;Studio;Ann and Zed;yes',
    );

    const response = await api.get(ENDPOINT);

    const tied = [
      { producer: 'Ann', interval: 3, previousWin: 2000, followingWin: 2003 },
      { producer: 'Zed', interval: 3, previousWin: 2000, followingWin: 2003 },
    ];
    expect(response.body).toEqual({ min: tied, max: tied });
  });

  it('treats names that differ only in spacing as one producer, and in letter case as two', async () => {
    const api = await apiFromCsv(
      '2000;Movie 1;Studio;Jo  Ann;yes',
      '2001;Movie 2;Studio;Jo ann;yes',
      '2005;Movie 3;Studio;Jo Ann;yes',
    );

    const response = await api.get(ENDPOINT);

    const onlyInterval = { producer: 'Jo Ann', interval: 5, previousWin: 2000, followingWin: 2005 };
    expect(response.body).toEqual({ min: [onlyInterval], max: [onlyInterval] });
  });

  it('discards invalid rows and absorbs a repeated one, logging each, without distorting the result', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const api = await apiFromCsv(
      'abcd;Bad Year;Studio;Ann;yes',
      '19990;Five-Digit Year;Studio;Ann;yes',
      '2000;;Studio;Ann;yes',
      '2001;Movie A1;Studio;Ann;yes',
      '2001;Movie A1;Studio;Ann;yes',
      '2002;Movie; with a stray separator;Studio;Ann;yes',
      '2002;Nominee; with a stray separator;Studio;Ann;',
      '2003;Movie A2;Studio;Ann;yes',
    );

    const intervals = await api.get(ENDPOINT);
    const health = await api.get('/health');

    const onlyInterval = { producer: 'Ann', interval: 2, previousWin: 2001, followingWin: 2003 };
    expect(intervals.body).toEqual({ min: [onlyInterval], max: [onlyInterval] });
    expect(health.body).toMatchObject({ rowsRead: 8, validMoviesInserted: 2 });
    expect(warn).toHaveBeenCalledTimes(6);
  });

  it('discards a record whose unbalanced quote swallowed the lines after it', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const api = await apiFromCsv(
      '2000;Movie A1;Studio;Ann;yes',
      '2003;"Movie A2;Studio;Ann;yes',
      '2010;Movie B1;Studio;Bob;yes',
      '2012;The "Best" Movie;Studio;Bob;yes',
      '2004;Movie B2;Studio;Bob;yes',
      '2015;Movie C1;Studio;Cid;yes',
      '2016;Movie C2;Studio;Cid;yes',
    );

    const intervals = await api.get(ENDPOINT);
    const health = await api.get('/health');

    const onlyInterval = { producer: 'Cid', interval: 1, previousWin: 2015, followingWin: 2016 };
    expect(intervals.body).toEqual({ min: [onlyInterval], max: [onlyInterval] });
    expect(health.body).toMatchObject({ rowsRead: 5, validMoviesInserted: 4 });
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('accepts years with fewer than four digits', async () => {
    const api = await apiFromCsv('998;Movie A1;Studio;Ann;yes', '1000;Movie A2;Studio;Ann;yes');

    const response = await api.get(ENDPOINT);

    const onlyInterval = { producer: 'Ann', interval: 2, previousWin: 998, followingWin: 1000 };
    expect(response.body).toEqual({ min: [onlyInterval], max: [onlyInterval] });
  });

  it('merges rows that repeat a film, giving the same result whatever their order', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const rows = [
      '2000;Same Movie;Studio;Ann;yes',
      '2000; Same  Movie ;Studio;Bob;',
      '2001;Movie B2;Studio;Bob;yes',
      '2005;Movie A2;Studio;Ann;yes',
    ];

    const inFileOrder = await (await apiFromCsv(...rows)).get(ENDPOINT);
    const reversed = await (await apiFromCsv(...rows.toReversed())).get(ENDPOINT);

    const expected = {
      min: [{ producer: 'Bob', interval: 1, previousWin: 2000, followingWin: 2001 }],
      max: [{ producer: 'Ann', interval: 5, previousWin: 2000, followingWin: 2005 }],
    };
    expect(inFileOrder.body).toEqual(expected);
    expect(reversed.body).toEqual(expected);
  });

  it('tolerates BOM, mixed line endings, blank lines, header casing, stray quotes and short rows', async () => {
    const api = await apiFromCsvContent(
      '\uFEFF' +
        ' Year ;TITLE;Studios;Producers;Winner\r\n' +
        '2000;"Quoted" Movie;Studio;Ann;yes\n' +
        '\n' +
        '2004;Movie A2;Studio;Ann;yes\r' +
        '2010;Short Row\r\n',
    );

    const intervals = await api.get(ENDPOINT);
    const health = await api.get('/health');

    const onlyInterval = { producer: 'Ann', interval: 4, previousWin: 2000, followingWin: 2004 };
    expect(intervals.body).toEqual({ min: [onlyInterval], max: [onlyInterval] });
    expect(health.body).toMatchObject({ rowsRead: 3, validMoviesInserted: 3 });
  });

  it('counts two winning movies in the same year as two awards (interval 0)', async () => {
    const api = await apiFromCsv(
      '2000;Movie A1;Studio;Ann;yes',
      '2000;Movie A2;Studio;Ann;yes',
      '2001;Movie B1;Studio;Bob;yes',
      '2005;Movie B2;Studio;Bob;yes',
    );

    const response = await api.get(ENDPOINT);

    expect(response.body).toEqual({
      min: [{ producer: 'Ann', interval: 0, previousWin: 2000, followingWin: 2000 }],
      max: [{ producer: 'Bob', interval: 4, previousWin: 2001, followingWin: 2005 }],
    });
  });
});
