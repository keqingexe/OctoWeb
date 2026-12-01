const INTERNAL_HOSTS = new Set(['github.com', 'gist.github.com']);

const EXACT_AUTH_HOSTS = new Set([
  'accounts.google.com',
  'appleid.apple.com',
  'login.microsoftonline.com',
  'login.live.com',
  'login.windows.net',
]);

const TRUSTED_IDP_BASE_DOMAINS = [
  'okta.com',
  'oktapreview.com',
  'auth0.com',
  'onelogin.com',
  'duosecurity.com',
  'pingidentity.com',
  'pingone.com',
];

const RESERVED_GITHUB_PATHS = new Set([
  'about',
  'account',
  'apps',
  'codespaces',
  'collections',
  'contact',
  'customer-stories',
  'dashboard',
  'enterprise',
  'events',
  'explore',
  'features',
  'gist',
  'git-guides',
  'home',
  'import',
  'issues',
  'join',
  'login',
  'logout',
  'marketplace',
  'mobile',
  'new',
  'notifications',
  'orgs',
  'organizations',
  'password_reset',
  'pricing',
  'pulls',
  'readme',
  'resources',
  'search',
  'security',
  'sessions',
  'settings',
  'signup',
  'site',
  'solutions',
  'sponsors',
  'stars',
  'team',
  'topics',
  'trending',
  'users',
  'watching',
  'why-github',
]);

// GitHub username/org: alphanumeric and single hyphens, cannot start/end with hyphen
const VALID_OWNER_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
// GitHub repo name: cannot start with '-' or '.', no path traversal
const VALID_REPO_RE = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}$/;

function safeParseUrl(rawUrl) {
  try {
    return new URL(rawUrl);
  } catch {
    return null;
  }
}

function isHttpsProtocol(parsedUrl) {
  return Boolean(parsedUrl && parsedUrl.protocol === 'https:');
}

function isSafeExternalProtocol(parsedUrl) {
  return Boolean(
    parsedUrl && (parsedUrl.protocol === 'https:' || parsedUrl.protocol === 'http:')
  );
}

function matchesDomainOrSubdomain(hostname, baseDomain) {
  return hostname === baseDomain || hostname.endsWith(`.${baseDomain}`);
}

function isInternalGithubUrl(rawUrl) {
  const parsed = safeParseUrl(rawUrl);
  if (!isHttpsProtocol(parsed)) return false;
  return INTERNAL_HOSTS.has(parsed.hostname.toLowerCase());
}

function isOAuthOrAuthUrl(rawUrl) {
  const parsed = safeParseUrl(rawUrl);
  if (!isHttpsProtocol(parsed)) return false;

  const host = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname.toLowerCase();

  if (host === 'github.com') {
    return (
      pathname.startsWith('/login') ||
      pathname.startsWith('/sessions') ||
      pathname.startsWith('/oauth') ||
      pathname.includes('/sso') ||
      pathname.includes('/saml')
    );
  }

  if (EXACT_AUTH_HOSTS.has(host)) return true;

  return TRUSTED_IDP_BASE_DOMAINS.some((domain) =>
    matchesDomainOrSubdomain(host, domain)
  );
}

/**
 * Parses a GitHub URL and returns validated repo metadata if the URL points to a repository page.
 * Returns null for non-repo pages or invalid/unsafe owner/repo names.
 */
function parseGithubRepoUrl(rawUrl) {
  const parsed = safeParseUrl(rawUrl);
  if (!isHttpsProtocol(parsed) || parsed.hostname.toLowerCase() !== 'github.com') {
    return null;
  }

  const segments = parsed.pathname.split('/').filter(Boolean);
  if (segments.length < 2) {
    return null;
  }

  let owner;
  let repoRaw;
  try {
    owner = decodeURIComponent(segments[0]);
    repoRaw = decodeURIComponent(segments[1]);
  } catch {
    return null;
  }

  if (!owner || !repoRaw) return null;
  if (RESERVED_GITHUB_PATHS.has(owner.toLowerCase())) return null;
  if (!VALID_OWNER_RE.test(owner)) return null;

  const repo = repoRaw.endsWith('.git') ? repoRaw.slice(0, -4) : repoRaw;
  if (!repo || repo.includes('..') || !VALID_REPO_RE.test(repo)) {
    return null;
  }

  return {
    owner,
    repo,
    fullName: `${owner}/${repo}`,
    cloneUrl: `https://github.com/${owner}/${repo}.git`,
    webUrl: `https://github.com/${owner}/${repo}`,
  };
}

module.exports = {
  safeParseUrl,
  isHttpsProtocol,
  isSafeExternalProtocol,
  isInternalGithubUrl,
  isOAuthOrAuthUrl,
  parseGithubRepoUrl,
};
