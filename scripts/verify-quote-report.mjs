import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { keyOf } from './sync-quotes.mjs';

export function verifyQuoteReport(portfolio, report) {
  assert.equal(report.schemaVersion, 1);
  assert.ok(Number.isFinite(Date.parse(report.attemptedAt)), 'attemptedAt is not a timestamp');
  assert.ok(typeof report.timedOut === 'boolean');
  assert.ok(Array.isArray(report.sources) && Array.isArray(report.missing));
  assert.ok(report.quotes && typeof report.quotes === 'object' && !Array.isArray(report.quotes));
  const active = new Set(portfolio.positions.filter(p => p.status === 'active' && p.trackLive).map(keyOf));
  const missing = new Set(report.missing);
  assert.equal(missing.size, report.missing.length, 'duplicate missing key');
  assert.equal(report.requested, active.size, 'request count must match unique active symbols');
  assert.equal(report.updated, active.size - missing.size, 'coverage does not reconcile');
  const expectedStatus = !active.size ? 'idle' : !report.updated ? 'failed' : missing.size ? 'partial' : 'ok';
  assert.equal(report.status, expectedStatus);
  for (const key of missing) assert.ok(active.has(key), `unexpected missing key: ${key}`);
  for (const key of active) {
    if (!missing.has(key)) assert.ok(Object.hasOwn(report.quotes, key), `updated quote absent: ${key}`);
  }
  for (const [key, quote] of Object.entries(report.quotes)) {
    assert.ok(active.has(key), `non-active quote: ${key}`);
    assert.ok(Number.isFinite(quote.price) && quote.price > 0, `invalid price: ${key}`);
    assert.equal(quote.priceType, 'trade');
    assert.ok(typeof quote.quoteSource === 'string' && quote.quoteSource.trim());
    const time = Date.parse(quote.quoteTime), attempted = Date.parse(report.attemptedAt);
    assert.ok(Number.isFinite(time) && time <= attempted + 300000, `invalid trade time: ${key}`);
    if (!missing.has(key)) assert.ok(attempted - time <= 7 * 86400000, `stale refreshed quote: ${key}`);
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const read = name => JSON.parse(readFileSync(new URL('../' + name, import.meta.url), 'utf8'));
  const report = read('quotes.json');
  verifyQuoteReport(read('portfolio.json'), report);
  console.log(`Validated quote report: ${report.updated}/${report.requested} unique active symbols (${report.status})`);
}
