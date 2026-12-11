export interface ParsedFirebaseGoogleAuthError {
  code: string;
  isUnauthorizedDomain: boolean;
  host: string;
  projectId: string;
  authorizedDomainsUrl: string;
  message: string;
}

export class FirebasePopupAuthError extends Error {
  readonly code: string;
  readonly isUnauthorizedDomain: boolean;
  readonly host: string;
  readonly projectId: string;
  readonly authorizedDomainsUrl: string;

  constructor(parsed: ParsedFirebaseGoogleAuthError) {
    super(parsed.message);
    this.name = 'FirebasePopupAuthError';
    this.code = parsed.code;
    this.isUnauthorizedDomain = parsed.isUnauthorizedDomain;
    this.host = parsed.host;
    this.projectId = parsed.projectId;
    this.authorizedDomainsUrl = parsed.authorizedDomainsUrl;
  }
}

export function buildFirebaseAuthorizedDomainsUrl(projectId: string): string {
  const cleanProjectId = projectId.trim();
  if (!cleanProjectId) {
    return 'https://console.firebase.google.com/';
  }
  return `https://console.firebase.google.com/project/${encodeURIComponent(cleanProjectId)}/authentication/settings`;
}

export function extractFirebaseAuthErrorCode(err: unknown): string {
  if (
    err &&
    typeof err === 'object' &&
    'code' in err &&
    typeof (err as { code?: unknown }).code === 'string'
  ) {
    return (err as { code: string }).code.trim().toLowerCase();
  }
  const message =
    err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const match = message.match(/\(?(auth\/[a-z0-9-]+)\)?/i);
  return match?.[1] ? match[1].toLowerCase() : '';
}

export function parseFirebaseGoogleAuthError(
  err: unknown,
  hostname: string,
  projectId: string
): ParsedFirebaseGoogleAuthError {
  const cleanHost = hostname.trim() || 'this domain';
  const cleanProjectId = projectId.trim();
  const code = extractFirebaseAuthErrorCode(err);
  const authorizedDomainsUrl = buildFirebaseAuthorizedDomainsUrl(cleanProjectId);

  if (code === 'auth/unauthorized-domain') {
    return {
      code,
      isUnauthorizedDomain: true,
      host: cleanHost,
      projectId: cleanProjectId,
      authorizedDomainsUrl,
      message: `Domain "${cleanHost}" is not authorized in Firebase Authentication yet. Add "${cleanHost}" under Firebase Console -> Authentication -> Settings -> Authorized domains, then try again.`,
    };
  }

  if (code === 'auth/popup-blocked') {
    return {
      code,
      isUnauthorizedDomain: false,
      host: cleanHost,
      projectId: cleanProjectId,
      authorizedDomainsUrl,
      message: `Google sign-in popup was blocked by your browser. Allow popups for "${cleanHost}" and try again.`,
    };
  }

  if (
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request'
  ) {
    return {
      code,
      isUnauthorizedDomain: false,
      host: cleanHost,
      projectId: cleanProjectId,
      authorizedDomainsUrl,
      message: 'Google sign-in popup was closed before completing.',
    };
  }

  const fallbackMsg =
    err instanceof Error && err.message.trim()
      ? err.message
      : 'Google sign-in failed. Please try again.';

  return {
    code,
    isUnauthorizedDomain: false,
    host: cleanHost,
    projectId: cleanProjectId,
    authorizedDomainsUrl,
    message: fallbackMsg,
  };
}
