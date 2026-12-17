const DAY = 86_400_000;

export const STATUS_RANK = { healthy: 0, watch: 1, stale: 2, archived: 3, missing: 4 };

function pushDays(repo, now) {
  if (!repo?.pushed_at) return null;
  const then = Date.parse(repo.pushed_at);
  return Number.isFinite(then) ? Math.floor((now - then) / DAY) : null;
}

/**
 * Turn repository metadata into a verdict. Pure: pass `now` and thresholds so
 * the result is reproducible and testable.
 *
 *   missing  — 404 (deleted, renamed elsewhere, or private)
 *   archived — archived or disabled
 *   stale    — no push beyond staleDays
 *   watch    — no push beyond watchDays, or no declared licence
 *   healthy  — everything else
 */
export function assess({ repo, requestedFullName = null, now = Date.now(), staleDays = 365, watchDays = 180 } = {}) {
  if (!repo) {
    return {
      status: 'missing',
      reasons: ['Not found: deleted, renamed to another owner, or private.'],
      pushedDays: null,
      license: null,
      stars: null,
      fullName: requestedFullName,
      moved: null,
    };
  }

  const fullName = repo.full_name;
  const days = pushDays(repo, now);
  const license = repo.license?.spdx_id && repo.license.spdx_id !== 'NOASSERTION' ? repo.license.spdx_id : null;
  const reasons = [];

  const moved =
    requestedFullName && String(fullName).toLowerCase() !== String(requestedFullName).toLowerCase()
      ? { from: requestedFullName, to: fullName }
      : null;

  const base = {
    pushedDays: days,
    license,
    stars: repo.stargazers_count ?? null,
    fullName,
    moved,
    archived: Boolean(repo.archived),
  };

  if (repo.archived || repo.disabled) {
    reasons.push(repo.archived ? 'Repository is archived.' : 'Repository is disabled.');
    if (days !== null) reasons.push(`Last push ${days} days ago.`);
    return { status: 'archived', reasons, ...base };
  }

  if (moved) reasons.push(`Moved from ${moved.from} to ${moved.to}.`);

  if (days === null) {
    reasons.push('No push date reported.');
  } else if (days > staleDays) {
    reasons.push(`No push in ${days} days (stale after ${staleDays}).`);
  } else if (days > watchDays) {
    reasons.push(`No push in ${days} days (watch after ${watchDays}).`);
  }

  if (!license) reasons.push('No recognised licence declared.');

  let status = 'healthy';
  if (days !== null && days > staleDays) status = 'stale';
  else if (days !== null && days > watchDays) status = 'watch';
  else if (!license) status = 'watch';

  if (status === 'healthy') reasons.push('Maintained, licensed and reachable.');
  return { status, reasons, ...base };
}

/** Aggregate verdicts for a summary line and a CI-friendly exit code. */
export function summarize(results) {
  const counts = { healthy: 0, watch: 0, stale: 0, archived: 0, missing: 0 };
  for (const result of results) counts[result.status] = (counts[result.status] || 0) + 1;
  const attention = counts.stale + counts.archived + counts.missing;
  return { counts, total: results.length, attention };
}
