import type { IncomingHttpHeaders } from 'node:http';

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

function getHeaderString(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value.join(', ');
  return typeof value === 'string' ? value : '';
}

export function isHttpsRequest(params: {
  secure?: boolean;
  headers: IncomingHttpHeaders | Record<string, string | string[] | undefined>;
}): boolean {
  if (params.secure) return true;

  const forwardedProto = getHeaderString(params.headers['x-forwarded-proto']);
  if (
    forwardedProto
      .split(',')
      .some((part) => part.trim().toLowerCase() === 'https')
  ) {
    return true;
  }

  const origin = getHeaderString(params.headers.origin).trim().toLowerCase();
  if (origin.startsWith('https://')) {
    return true;
  }

  const referer = getHeaderString(params.headers.referer).trim().toLowerCase();
  if (referer.startsWith('https://')) {
    return true;
  }

  return false;
}

export function buildCookieHeader(params: {
  name: string;
  value: string;
  isHttps: boolean;
  maxAgeSeconds?: number;
}): string {
  const attrs = [
    `${params.name}=${encodeURIComponent(params.value)}`,
    'Path=/',
    'HttpOnly',
    params.isHttps ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (typeof params.maxAgeSeconds === 'number') {
    attrs.push(`Max-Age=${Math.max(0, Math.floor(params.maxAgeSeconds))}`);
  }
  if (params.isHttps) {
    attrs.push('Secure', 'Partitioned');
  }
  return attrs.join('; ');
}

export function isAllowedCorsOrigin(
  originHeader: string | undefined,
  allowedEntries: readonly string[]
): boolean {
  const rawOrigin = typeof originHeader === 'string' ? originHeader.trim().replace(/\/+$/, '') : '';
  if (!rawOrigin) return false;

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(rawOrigin);
  } catch {
    return false;
  }

  const originProtocol = parsedOrigin.protocol.toLowerCase();
  const originHost = parsedOrigin.host.toLowerCase();
  const originHostname = parsedOrigin.hostname.toLowerCase();
  const normalizedOrigin = `${originProtocol}//${originHost}`;

  for (const entry of allowedEntries) {
    const clean = entry.trim().replace(/\/+$/, '');
    if (!clean) continue;

    // Support explicit wildcard subdomain entries like "https://*.netlify.app"
    const wildcardMatch = /^(https?):\/\/\*\.([a-z0-9.-]+(?::\d+)?)$/i.exec(clean);
    if (wildcardMatch) {
      const expectedProto = `${wildcardMatch[1].toLowerCase()}:`;
      const suffixHost = wildcardMatch[2].toLowerCase();
      if (originProtocol !== expectedProto) continue;
      if (suffixHost.includes(':')) {
        const [suffixName, suffixPort] = suffixHost.split(':');
        if (parsedOrigin.port === suffixPort && originHostname.endsWith(`.${suffixName}`)) {
          return true;
        }
      } else if (!parsedOrigin.port && originHostname.endsWith(`.${suffixHost}`)) {
        return true;
      }
      continue;
    }

    try {
      const parsedEntry = new URL(clean);
      if (`${parsedEntry.protocol.toLowerCase()}//${parsedEntry.host.toLowerCase()}` === normalizedOrigin) {
        return true;
      }
    } catch {
      if (clean.toLowerCase() === originHost) {
        return true;
      }
    }
  }

  return false;
}

export function isSameOriginMutation(params: {
  method?: string;
  headers: IncomingHttpHeaders | Record<string, string | string[] | undefined>;
  appUrl?: string;
  extraAllowedOrigins?: string[];
}): boolean {
  const method = (params.method ?? 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }

  const requestedWith = getHeaderString(params.headers['x-requested-with']).trim().toLowerCase();
  const hasCustomXhrHeader = requestedWith === 'xmlhttprequest';

  const origin = getHeaderString(params.headers.origin).trim();
  if (!origin) {
    return true;
  }

  let originHost = '';
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return false;
  }

  const allowedHosts = new Set<string>();
  const forwardedHost = getHeaderString(params.headers['x-forwarded-host']);
  for (const part of forwardedHost.split(',')) {
    const clean = part.trim().toLowerCase();
    if (clean) allowedHosts.add(clean);
  }
  const hostHeader = getHeaderString(params.headers.host).trim().toLowerCase();
  if (hostHeader) {
    allowedHosts.add(hostHeader);
  }
  if (params.appUrl) {
    try {
      const parsedApp = new URL(params.appUrl);
      if (parsedApp.host) allowedHosts.add(parsedApp.host.toLowerCase());
    } catch {
      // ignore invalid APP_URL
    }
  }

  if (allowedHosts.has(originHost)) {
    return true;
  }

  if (Array.isArray(params.extraAllowedOrigins) && isAllowedCorsOrigin(origin, params.extraAllowedOrigins)) {
    return true;
  }

  // Fallback for proxies rewriting Host without preserving X-Forwarded-Host,
  // provided the SPA explicitly sent a custom non-simple header.
  if (hasCustomXhrHeader && !forwardedHost && hostHeader.startsWith('127.0.0.1:')) {
    return true;
  }

  return false;
}
