export class ApiError extends Error {
  constructor(message, { status = null, code = 'API_ERROR', reset = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.reset = reset;
  }
}

/**
 * Minimal read-only GitHub client. No writes exist in this tool, by design.
 * The token is only ever read from the environment and never logged.
 */
export function createApi({
  token = null,
  baseUrl = 'https://api.github.com',
  fetchImpl = globalThis.fetch,
  userAgent = 'repo-health/1.0',
  timeoutMs = 15_000,
} = {}) {
  if (!/^https:\/\//i.test(baseUrl) && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?/i.test(baseUrl)) {
    throw new ApiError('API base URL must be https (loopback http is allowed for tests).', { code: 'CONFIG' });
  }

  const root = baseUrl.replace(/\/+$/, '');
  let rate = null;

  async function getRepo(fullName) {
    const [owner, name] = fullName.split('/');
    const url = `${root}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
    const headers = {
      Accept: 'application/vnd.github+json',
      'User-Agent': userAgent,
      'X-GitHub-Api-Version': '2022-11-28',
    };
    if (token) headers.Authorization = `Bearer ${token}`;

    let res;
    try {
      res = await fetchImpl(url, { headers, redirect: 'follow', signal: AbortSignal.timeout(timeoutMs) });
    } catch (err) {
      const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
      throw new ApiError(timedOut ? 'Request timed out.' : 'Network error reaching GitHub.', {
        code: timedOut ? 'TIMEOUT' : 'NETWORK',
      });
    }

    const remaining = res.headers.get('x-ratelimit-remaining');
    if (remaining !== null) {
      rate = {
        remaining: Number(remaining),
        limit: Number(res.headers.get('x-ratelimit-limit')),
        reset: Number(res.headers.get('x-ratelimit-reset')),
      };
    }

    if (res.status === 404) return null;

    if (res.status === 403 || res.status === 429) {
      const reset = rate?.reset ? new Date(rate.reset * 1000).toISOString() : null;
      throw new ApiError(
        reset
          ? `GitHub rate limit reached (resets ${reset}). Set GITHUB_TOKEN to raise it from 60 to 5,000 per hour.`
          : 'GitHub refused the request (403). Set GITHUB_TOKEN to authenticate.',
        { status: res.status, code: 'RATE_LIMIT', reset },
      );
    }

    if (!res.ok) {
      throw new ApiError(`GitHub returned HTTP ${res.status}.`, { status: res.status });
    }
    return res.json();
  }

  return {
    getRepo,
    get rate() {
      return rate ? { ...rate } : null;
    },
  };
}
