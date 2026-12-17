import { readFile } from 'node:fs/promises';
import { parseInput } from './parse.js';
import { createApi } from './github.js';
import { assess, summarize, STATUS_RANK } from './verdict.js';
import { toTable, toJson, toMarkdown } from './report.js';

const USAGE = `repo-health — audit a list of GitHub repositories

Usage
  repo-health [files...] [options]

  Files are read for repository links or owner/repo lines. With no file, it
  reads ./README.md — point it at a curated list and it audits every entry.

Options
  --stale-days <n>   No push beyond n days is "stale"   (default 365)
  --watch-days <n>   No push beyond n days is "watch"   (default 180)
  --json             Machine-readable output
  --md               Markdown table output
  --help, -h         This help

Auth
  Reads GITHUB_TOKEN or GH_TOKEN from the environment. Unauthenticated calls
  are limited to 60 requests/hour; a token raises that to 5,000.
  The tool is read-only: it never writes to GitHub.

Exit codes
  0  all healthy or watch      1  stale/archived/missing found
  2  usage or input error      3  GitHub unreachable or rate limited
`;

export function parseArgs(argv) {
  const flags = {};
  const positional = [];
  const valueFlags = new Set(['stale-days', 'watch-days']);

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      flags.help = true;
      continue;
    }
    if (arg === '--json' || arg === '--md') {
      flags[arg.slice(2)] = true;
      continue;
    }
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      const key = eq === -1 ? arg.slice(2) : arg.slice(2, eq);
      if (!valueFlags.has(key)) throw Object.assign(new Error(`Unknown option --${key}`), { code: 'USAGE' });
      const value = eq === -1 ? argv[(i += 1)] : arg.slice(eq + 1);
      if (value === undefined) throw Object.assign(new Error(`--${key} needs a value`), { code: 'USAGE' });
      flags[key] = value;
      continue;
    }
    positional.push(arg);
  }
  return { flags, positional };
}

function number(value, fallback, name) {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 1) throw Object.assign(new Error(`${name} must be a positive number`), { code: 'USAGE' });
  return parsed;
}

export async function main(argv = process.argv.slice(2)) {
  const { flags, positional } = parseArgs(argv);
  if (flags.help) {
    process.stdout.write(USAGE);
    return 0;
  }

  const files = positional.length ? positional : ['README.md'];
  const seen = new Map();
  for (const file of files) {
    let text;
    try {
      text = await readFile(file, 'utf8');
    } catch (err) {
      process.stderr.write(`Cannot read ${file}: ${err.code === 'ENOENT' ? 'no such file' : err.message}\n`);
      return 2;
    }
    for (const repo of parseInput(text)) {
      if (!seen.has(repo.fullName.toLowerCase())) seen.set(repo.fullName.toLowerCase(), repo);
    }
  }

  const repos = [...seen.values()];
  if (!repos.length) {
    process.stderr.write('No repositories found in the input. Expected markdown links or owner/repo lines.\n');
    return 2;
  }

  const staleDays = number(flags['stale-days'], 365, '--stale-days');
  const watchDays = number(flags['watch-days'], 180, '--watch-days');
  if (watchDays > staleDays) {
    process.stderr.write('--watch-days should not exceed --stale-days.\n');
    return 2;
  }

  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || null;
  const api = createApi({ token });

  const results = [];
  for (const repo of repos) {
    if (process.stderr.isTTY && !flags.json && !flags.md) {
      process.stderr.write(`\rChecking ${repo.fullName}`.padEnd(72).slice(0, 72));
    }
    let data;
    try {
      data = await api.getRepo(repo.fullName);
    } catch (err) {
      process.stderr.write(`\n${err.message}\n`);
      return 3;
    }
    results.push({
      request: repo.fullName,
      ...assess({ repo: data, requestedFullName: repo.fullName, staleDays, watchDays }),
    });
  }
  if (process.stderr.isTTY && !flags.json && !flags.md) process.stderr.write(`\r${''.padEnd(72)}\r`);

  results.sort((a, b) => (STATUS_RANK[b.status] ?? 0) - (STATUS_RANK[a.status] ?? 0) || a.fullName.localeCompare(b.fullName));

  const summary = summarize(results);
  const counts = summary.counts;

  if (flags.json) {
    process.stdout.write(`${toJson(results)}\n`);
  } else if (flags.md) {
    process.stdout.write(`${toMarkdown(results)}\n`);
  } else {
    process.stdout.write(`${toTable(results)}\n`);
  }

  const summaryLine = `${summary.total} checked · ${counts.healthy} healthy · ${counts.watch} watch · ${counts.stale} stale · ${counts.archived} archived · ${counts.missing} missing`;
  process.stderr.write(`${summaryLine}\n`);

  return summary.attention > 0 ? 1 : 0;
}
