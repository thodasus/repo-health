# repo-health

Audit a list of GitHub repositories for the things that quietly rot: archived
projects, six-month silences, moved repositories, and missing licences.

It is built for curated lists. Point it at a README full of `github.com` links
and it checks every entry, read-only, with the reasoning printed next to the
verdict.

```
$ repo-health README.md

STATUS   PUSHED  LICENSE     REPO
stale    412d    none        example/abandoned-toolkit
watch    201d    Apache-2.0  example/quiet-but-alive
healthy  3d      MIT         NationalSecurityAgency/ghidra
healthy  9d      GPL-3.0     SigmaHQ/sigma

4 checked · 2 healthy · 1 watch · 1 stale · 0 archived · 0 missing
```

## Usage

```bash
# Audit a curated README (defaults to ./README.md)
node bin/repo-health.js

# Audit another file, with your own thresholds
node bin/repo-health.js projects.md --stale-days 540 --watch-days 240

# Machine-readable, for CI or a dashboard
node bin/repo-health.js README.md --json

# Markdown table, to paste into an issue or a report
node bin/repo-health.js README.md --md
```

No installation, no dependencies — Node 20 or newer.

## What it checks

| Signal | Verdict effect |
|---|---|
| 404 from the API | `missing` — deleted, renamed elsewhere, or private |
| `archived` / `disabled` | `archived` |
| Last push older than `--stale-days` (365) | `stale` |
| Last push older than `--watch-days` (180) | `watch` |
| No recognised SPDX licence | `watch` |
| `full_name` differs from the requested name | reported as moved, with the new location |

A rename is reported but is not itself a health problem: the project may be
thriving at its new home.

## Auth and limits

Reads `GITHUB_TOKEN` or `GH_TOKEN` from the environment. Unauthenticated
requests are capped at 60 per hour; a token raises that to 5,000. With a token,
use the narrowest scope that can read public repositories — no write scope is
needed, because this tool never writes to GitHub.

```bash
export GITHUB_TOKEN="$(pass show github/repo-health)"   # or any secret manager
node bin/repo-health.js README.md
```

## Exit codes

| Code | Meaning |
|---|---|
| 0 | All entries healthy or watch |
| 1 | At least one stale, archived or missing entry |
| 2 | Usage or input error |
| 3 | GitHub unreachable or rate limited |

Code `1` is deliberately useful in CI: a scheduled job that fails when a curated
project goes stale keeps a list honest without manual review.

## Tests

```bash
node --test test/
```

The verdict logic and the parsers are pure functions, so the tests need no
network and no fixtures.

## Limits, stated honestly

- It reads metadata, not code. A maintained, licensed repository can still be a
  bad project.
- It cannot see why a repository went quiet — a finished tool is not a dead one.
  That is what the `watch` verdict is for: a prompt to look, not a verdict.
- Renames and transfers are detected from the API response; a repository that
  moved and was then deleted shows up as `missing`.

## License

MIT
