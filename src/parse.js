// GitHub paths that look like owner/repo but are site features, not projects.
const RESERVED = new Set([
  'about', 'account', 'apps', 'collections', 'contact', 'copilot', 'customer-stories',
  'dashboard', 'enterprise', 'events', 'explore', 'features', 'issues', 'join', 'login',
  'marketplace', 'new', 'notifications', 'organizations', 'orgs', 'pricing', 'pulls',
  'readme', 'search', 'security', 'settings', 'site', 'sponsors', 'topics', 'trending',
  'users', 'watching',
]);

const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const NAME = /^[A-Za-z0-9._-]{1,100}$/;

/** Accept `owner/repo`, a full URL, or a URL with trailing junk. */
export function normalizeRepoName(input) {
  if (!input) return null;
  let text = String(input).trim();
  if (!text || text.startsWith('#')) return null;

  text = text.replace(/^https?:\/\/(?:www\.)?github\.com\//i, '');
  text = text.replace(/\.git$/i, '').replace(/[?#].*$/, '').replace(/\/+$/, '');

  const parts = text.split('/');
  if (parts.length !== 2) return null;
  const [owner, name] = parts;
  if (!OWNER.test(owner) || !NAME.test(name)) return null;
  if (RESERVED.has(owner.toLowerCase())) return null;
  return { owner, name, fullName: `${owner}/${name}` };
}

/**
 * Pull repository links out of markdown (or any prose). Deduplicated
 * case-insensitively, because GitHub repository names are case-insensitive.
 */
export function extractRepos(text, { allowReserved = false } = {}) {
  const found = new Map();
  const urlPattern = /https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)/g;

  for (const match of String(text).matchAll(urlPattern)) {
    const owner = match[1];
    const name = match[2].replace(/\.git$/i, '');
    if (!allowReserved && RESERVED.has(owner.toLowerCase())) continue;
    if (!OWNER.test(owner) || !NAME.test(name)) continue;
    const key = `${owner}/${name}`.toLowerCase();
    if (!found.has(key)) found.set(key, { owner, name, fullName: `${owner}/${name}` });
  }
  return [...found.values()];
}

/** Parse a plain list: one `owner/repo` or URL per line, `#` comments allowed. */
export function parseRepoList(text) {
  const found = new Map();
  for (const rawLine of String(text).split('\n')) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const repo = normalizeRepoName(line);
    if (!repo) continue;
    const key = repo.fullName.toLowerCase();
    if (!found.has(key)) found.set(key, repo);
  }
  return [...found.values()];
}

/** Choose a parser based on content: markdown links first, then plain names. */
export function parseInput(text) {
  const links = extractRepos(text);
  if (links.length) return links;
  return parseRepoList(text);
}
