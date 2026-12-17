import test from 'node:test';
import assert from 'node:assert/strict';
import { extractRepos, parseRepoList, normalizeRepoName, parseInput } from '../src/parse.js';

test('extracts repository links from a markdown table', () => {
  const md = `| Project | Link |
| --- | --- |
| Ghidra | [ghidra](https://github.com/NationalSecurityAgency/ghidra) |
| Sigma | [sigma](https://github.com/SigmaHQ/sigma) |`;
  const repos = extractRepos(md);
  assert.deepEqual(repos.map((r) => r.fullName), ['NationalSecurityAgency/ghidra', 'SigmaHQ/sigma']);
});

test('ignores github.com site paths that look like repos', () => {
  const repos = extractRepos(`
    https://github.com/topics/osint
    https://github.com/features/codespaces
    https://github.com/orgs/foo
    https://github.com/settings/tokens
  `);
  assert.equal(repos.length, 0);
});

test('deduplicates case-insensitively and strips .git and trailing slashes', () => {
  const repos = extractRepos(`
    https://github.com/SigmaHQ/sigma.git
    https://github.com/sigmahq/SIGMA
    https://github.com/sigmahq/sigma/tree/main/rules
  `);
  assert.equal(repos.length, 1);
  assert.equal(repos[0].fullName.toLowerCase(), 'sigmahq/sigma');
});

test('parses plain owner/repo lists with comments', () => {
  const list = `# my list
    SigmaHQ/sigma
    https://github.com/NationalSecurityAgency/ghidra
    # a comment
    not-a-repo
  `;
  assert.deepEqual(parseRepoList(list).map((r) => r.fullName), ['SigmaHQ/sigma', 'NationalSecurityAgency/ghidra']);
});

test('rejects malformed names instead of guessing', () => {
  assert.equal(normalizeRepoName('foo'), null);
  assert.equal(normalizeRepoName('foo/bar/baz'), null);
  assert.equal(normalizeRepoName('-bad-/repo'), null);
  assert.deepEqual(normalizeRepoName('owner/repo'), { owner: 'owner', name: 'repo', fullName: 'owner/repo' });
});

test('falls back to plain parsing when there are no links', () => {
  assert.equal(parseInput('SigmaHQ/sigma\n').length, 1);
  assert.equal(parseInput('[s](https://github.com/SigmaHQ/sigma)\n').length, 1);
});
