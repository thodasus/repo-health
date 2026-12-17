const LABELS = {
  healthy: 'healthy',
  watch: 'watch',
  stale: 'stale',
  archived: 'archived',
  missing: 'missing',
};

function pad(value, width) {
  return String(value).padEnd(width);
}

function pushedCell(days) {
  if (days === null || days === undefined) return '—';
  if (days <= 0) return 'today';
  if (days < 1000) return `${days}d`;
  return `${(days / 365).toFixed(1)}y`;
}

export function toTable(results) {
  const rows = results.map((r) => ({
    status: LABELS[r.status] || r.status,
    pushed: pushedCell(r.pushedDays),
    license: r.license || 'none',
    repo: r.fullName + (r.moved ? ` → ${r.moved.to}` : ''),
  }));

  const widths = {
    status: Math.max(6, ...rows.map((r) => r.status.length)),
    pushed: Math.max(6, ...rows.map((r) => r.pushed.length)),
    license: Math.max(7, ...rows.map((r) => r.license.length)),
  };

  const lines = [];
  lines.push(`${pad('STATUS', widths.status)}  ${pad('PUSHED', widths.pushed)}  ${pad('LICENSE', widths.license)}  REPO`);
  lines.push(`${'-'.repeat(widths.status)}  ${'-'.repeat(widths.pushed)}  ${'-'.repeat(widths.license)}  ${'-'.repeat(30)}`);
  for (const row of rows) {
    lines.push(`${pad(row.status, widths.status)}  ${pad(row.pushed, widths.pushed)}  ${pad(row.license, widths.license)}  ${row.repo}`);
  }
  return lines.join('\n');
}

export function toJson(results) {
  return JSON.stringify(
    results.map((r) => ({
      repo: r.fullName,
      status: r.status,
      movedTo: r.moved?.to ?? null,
      pushedDays: r.pushedDays,
      license: r.license,
      stars: r.stars,
      reasons: r.reasons,
    })),
    null,
    2,
  );
}

export function toMarkdown(results) {
  const lines = ['| Status | Pushed | License | Repository | Why |', '| --- | --- | --- | --- | --- |'];
  for (const r of results) {
    const repo = r.moved ? `${r.fullName} → ${r.moved.to}` : r.fullName;
    const why = (r.reasons || []).join(' ').replace(/\|/g, '\\|');
    lines.push(`| ${r.status} | ${pushedCell(r.pushedDays)} | ${r.license || 'none'} | [${repo}](https://github.com/${r.moved?.to || r.fullName}) | ${why} |`);
  }
  return lines.join('\n');
}
