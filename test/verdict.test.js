import test from 'node:test';
import assert from 'node:assert/strict';
import { assess, summarize } from '../src/verdict.js';

const NOW = Date.parse('2026-12-17T00:00:00Z');
const daysAgo = (n) => new Date(NOW - n * 86_400_000).toISOString();

function repo(over = {}) {
  return {
    full_name: 'owner/project',
    pushed_at: daysAgo(3),
    archived: false,
    disabled: false,
    stargazers_count: 1200,
    license: { spdx_id: 'MIT' },
    ...over,
  };
}

test('recent, licensed and reachable is healthy', () => {
  const v = assess({ repo: repo(), requestedFullName: 'owner/project', now: NOW });
  assert.equal(v.status, 'healthy');
  assert.match(v.reasons.join(' '), /Maintained/);
});

test('404 becomes missing', () => {
  const v = assess({ repo: null, requestedFullName: 'gone/repo', now: NOW });
  assert.equal(v.status, 'missing');
  assert.equal(v.fullName, 'gone/repo');
});

test('archived wins over recency', () => {
  const v = assess({ repo: repo({ archived: true, pushed_at: daysAgo(1) }), now: NOW });
  assert.equal(v.status, 'archived');
});

test('thresholds produce watch then stale', () => {
  assert.equal(assess({ repo: repo({ pushed_at: daysAgo(200) }), now: NOW }).status, 'watch');
  assert.equal(assess({ repo: repo({ pushed_at: daysAgo(400) }), now: NOW }).status, 'stale');
  assert.equal(assess({ repo: repo({ pushed_at: daysAgo(200) }), now: NOW, watchDays: 365 }).status, 'healthy');
});

test('a missing licence downgrades to watch', () => {
  const v = assess({ repo: repo({ license: null }), now: NOW });
  assert.equal(v.status, 'watch');
  assert.ok(v.reasons.some((r) => /licence/i.test(r)));
});

test('NOASSERTION is treated as no recognised licence', () => {
  const v = assess({ repo: repo({ license: { spdx_id: 'NOASSERTION' } }), now: NOW });
  assert.equal(v.license, null);
  assert.equal(v.status, 'watch');
});

test('a rename is reported with both names', () => {
  const v = assess({ repo: repo({ full_name: 'newowner/project' }), requestedFullName: 'oldowner/project', now: NOW });
  assert.deepEqual(v.moved, { from: 'oldowner/project', to: 'newowner/project' });
  assert.equal(v.status, 'healthy', 'a rename alone is not a health problem');
});

test('summarize counts and flags attention', () => {
  const results = [
    { status: 'healthy' },
    { status: 'healthy' },
    { status: 'watch' },
    { status: 'stale' },
    { status: 'missing' },
  ];
  const s = summarize(results);
  assert.equal(s.total, 5);
  assert.equal(s.counts.healthy, 2);
  assert.equal(s.attention, 2);
});
