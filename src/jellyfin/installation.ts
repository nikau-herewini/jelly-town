// Installation identity and URL-prefix resolution.
//
// The deployed web entry is the only trusted source for the API route. For
// `https://host/web/p01.html` the API root is `/`; for
// `https://host/family/web/index.html` the API root is `/family/`. We parse path
// segments around the literal `web` mount directory, never a global string replace.

import { mediaError } from './errors';

export interface ResolvedInstallation {
  /** Scheme + authority, e.g. `https://host`. */
  origin: string;
  /** Path prefix used for API routes, without a trailing slash: '' or '/family'. */
  apiPathPrefix: string;
  /** Full SDK base path: origin + apiPathPrefix. */
  apiBasePath: string;
  /** Verified identity captured from System/Info/Public. */
  serverId?: string;
  serverName?: string;
  version?: string;
  productName?: string;
}

/** Return the same-origin installation derived from the deployed entry URL. */
export function resolveInstallation(entry: string, baseUrl: string): ResolvedInstallation {
  let resolved: URL;
  let base: URL;
  try {
    resolved = new URL(entry, baseUrl);
    base = new URL(baseUrl);
  } catch {
    throw mediaError('malformed', 'invalid entry URL');
  }

  if (resolved.protocol !== 'https:' && resolved.protocol !== 'http:') {
    throw mediaError('unsafe', 'unexpected entry protocol');
  }
  if (resolved.origin !== base.origin) {
    throw mediaError('unsafe', 'entry is not same-origin');
  }
  if (resolved.username || resolved.password) {
    throw mediaError('unsafe', 'entry contains credentials');
  }

  // Path segments only; query and fragment are not part of the installation route.
  const segments = resolved.pathname.split('/').filter((segment) => segment.length > 0);
  const webIndex = segments.lastIndexOf('web');
  if (webIndex < 0) {
    throw mediaError('unsafe', 'entry is not under a /web/ directory');
  }

  // The entry must sit directly inside the web mount (index.html, p01.html) or end at it.
  const afterWeb = segments.slice(webIndex + 1);
  if (afterWeb.length > 1) {
    throw mediaError('unsafe', 'entry is not inside the web mount');
  }

  const apiPrefixSegments = segments.slice(0, webIndex);
  const apiPathPrefix = apiPrefixSegments.length > 0 ? `/${apiPrefixSegments.join('/')}` : '';
  const origin = resolved.origin;

  return {
    origin,
    apiPathPrefix,
    apiBasePath: origin + apiPathPrefix,
  };
}

/** A response is a plausible Jellyfin public system document only if it is JSON with a non-empty server ID and a non-empty product name or version. */
export function isPublicSystemInfo(value: unknown): value is {
  Id?: string | null;
  ServerName?: string | null;
  Version?: string | null;
  ProductName?: string | null;
} {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.Id === 'string' &&
    record.Id.length > 0 &&
    (isNonEmptyString(record.ProductName) || isNonEmptyString(record.Version))
  );
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

/** Verify that an absolute URL is a same-origin destination under the API prefix. */
export function assertSafeInstallationUrl(
  rawUrl: string,
  installation: ResolvedInstallation,
  allowedOrigin: string = installation.origin,
): URL {
  let url: URL;
  try {
    url = new URL(rawUrl, installation.origin);
  } catch {
    throw mediaError('unsafe', 'unparsable destination');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw mediaError('unsafe', 'unexpected destination protocol');
  }
  if (url.origin !== allowedOrigin) {
    throw mediaError('unsafe', 'destination is not same-origin');
  }
  if (url.username || url.password) {
    throw mediaError('unsafe', 'destination contains credentials');
  }

  const prefix = installation.apiPathPrefix;
  if (prefix.length > 0) {
    const pathPrefix = `${prefix}/`;
    if (url.pathname !== prefix && !url.pathname.startsWith(pathPrefix)) {
      throw mediaError('unsafe', 'destination is outside the installation prefix');
    }
  }
  return url;
}
