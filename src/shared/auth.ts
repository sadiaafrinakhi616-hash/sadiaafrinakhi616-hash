export type KycStatus = 'UNVERIFIED' | 'PENDING_REVIEW' | 'VERIFIED';
export type IdDocumentType = 'national_id' | 'passport' | 'drivers_license';

export interface KycSubmissionSummary {
  documentType: IdDocumentType;
  maskedDocumentNumber: string;
  issuingCountry: string;
  submittedAt: number;
  hasFrontPhoto: boolean;
  hasBackPhoto: boolean;
  hasDocumentFile?: boolean;
  frontMime: string;
  backMime: string;
  documentMime?: string;
}

export interface UserProfile {
  id: string;
  fullName: string;
  email: string;
  country: string;
  phone: string;
  dateOfBirth: string;
  createdAt: number;
  kycStatus: KycStatus;
  kycSubmission: KycSubmissionSummary | null;
}

export interface AdminTraderSummary {
  id: string;
  fullName: string;
  email: string;
  country: string;
  phone: string;
  dateOfBirth: string;
  createdAt: number;
  activeMode: 'DEMO' | 'LIVE';
  demoBalance: number;
  liveBalance: number;
  totalTradesCount: number;
  liveTradesCount: number;
  kycStatus: KycStatus;
  kycSubmission: KycSubmissionSummary | null;
}

export interface SavedAccountEntry {
  userId: string;
  fullName: string;
  email: string;
  savedAt: number;
}

export const DOCUMENT_TYPE_LABELS: Record<IdDocumentType, string> = {
  national_id: 'National ID Card',
  passport: 'Passport',
  drivers_license: "Driver's License",
};

export const COUNTRIES: readonly string[] = [
  'United States',
  'United Kingdom',
  'Canada',
  'Bangladesh',
  'Singapore',
  'United Arab Emirates',
  'Germany',
  'Switzerland',
  'Japan',
  'Australia',
  'India',
];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const DOCUMENT_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5MB

export function isValidIdDocumentType(value: unknown): value is IdDocumentType {
  return value === 'national_id' || value === 'passport' || value === 'drivers_license';
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function canonicalizeEmail(email: string): string {
  const norm = normalizeEmail(email);
  const atIdx = norm.indexOf('@');
  if (atIdx <= 0) return norm;
  const local = norm.slice(0, atIdx);
  const domain = norm.slice(atIdx + 1);
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    const plusIdx = local.indexOf('+');
    const withoutAlias = plusIdx >= 0 ? local.slice(0, plusIdx) : local;
    const withoutDots = withoutAlias.replace(/\./g, '');
    return `${withoutDots}@gmail.com`;
  }
  return norm;
}

export const OWNER_ADMIN_EMAIL = 'shifatfx86@gmail.com';

export function isOwnerAdminEmail(email?: string | null): boolean {
  if (typeof email !== 'string' || !email.trim()) return false;
  return canonicalizeEmail(email) === canonicalizeEmail(OWNER_ADMIN_EMAIL);
}

export function isValidEmail(email: string): boolean {
  return EMAIL_REGEX.test(normalizeEmail(email));
}

export function maskDocumentNumber(docNumber: string): string {
  const clean = docNumber.trim();
  if (clean.length <= 4) return '••••';
  return `${'•'.repeat(Math.min(8, clean.length - 4))}${clean.slice(-4)}`;
}

export function validateSignupInput(input: {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
  country?: string;
}): { valid: true } | { valid: false; error: string } {
  if (input.fullName.trim().length < 2) {
    return { valid: false, error: 'Full name must be at least 2 characters.' };
  }
  if (!isValidEmail(input.email)) {
    return { valid: false, error: 'Enter a valid email address.' };
  }
  if (input.password.length < 8) {
    return { valid: false, error: 'Password must be at least 8 characters.' };
  }
  if (input.password !== input.confirmPassword) {
    return { valid: false, error: 'Passwords do not match.' };
  }
  return { valid: true };
}

export function validateLoginInput(input: {
  email: string;
  password: string;
}): { valid: true } | { valid: false; error: string } {
  if (!isValidEmail(input.email)) {
    return { valid: false, error: 'Enter a valid email address.' };
  }
  if (input.password.length === 0) {
    return { valid: false, error: 'Password is required.' };
  }
  return { valid: true };
}

export function parseBase64DataUrl(
  dataUrl: unknown,
  allowPdf = false
): { valid: true; mime: string; buffer: Buffer } | { valid: false; error: string } {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
    return { valid: false, error: 'Missing or invalid file upload payload.' };
  }
  const match = /^data:([a-zA-Z0-9/+.-]+);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) {
    return { valid: false, error: 'Uploaded file must be base64 encoded.' };
  }
  const mime = match[1].toLowerCase();
  const allowed = allowPdf ? DOCUMENT_MIME_TYPES : IMAGE_MIME_TYPES;
  if (!allowed.has(mime)) {
    return {
      valid: false,
      error: allowPdf
        ? 'Document file must be JPG, PNG, WebP, or PDF.'
        : 'Photo must be a JPG, PNG, or WebP image.',
    };
  }
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_UPLOAD_BYTES) {
    return { valid: false, error: 'Each file must be between 1 byte and 5 MB.' };
  }
  return { valid: true, mime, buffer };
}

export function validateKycPayload(input: {
  documentType: unknown;
  documentNumber: unknown;
  issuingCountry: unknown;
  frontPhotoDataUrl: unknown;
  backPhotoDataUrl: unknown;
  documentFileDataUrl?: unknown;
}):
  | {
      valid: true;
      documentType: IdDocumentType;
      documentNumber: string;
      issuingCountry: string;
      front: { mime: string; buffer: Buffer };
      back: { mime: string; buffer: Buffer };
    }
  | { valid: false; error: string } {
  if (!isValidIdDocumentType(input.documentType)) {
    return { valid: false, error: 'Select a valid ID document type.' };
  }
  if (typeof input.documentNumber !== 'string' || input.documentNumber.trim().length < 5) {
    return { valid: false, error: 'Document number must be at least 5 characters.' };
  }
  if (input.documentNumber.trim().length > 40) {
    return { valid: false, error: 'Document number is too long.' };
  }
  if (typeof input.issuingCountry !== 'string' || input.issuingCountry.trim().length < 2) {
    return { valid: false, error: 'Select the issuing country.' };
  }

  const front = parseBase64DataUrl(input.frontPhotoDataUrl, false);
  if (!front.valid) return { valid: false, error: `ID Front Photo: ${front.error}` };

  const back = parseBase64DataUrl(input.backPhotoDataUrl, false);
  if (!back.valid) return { valid: false, error: `ID Back Photo: ${back.error}` };

  return {
    valid: true,
    documentType: input.documentType,
    documentNumber: input.documentNumber.trim(),
    issuingCountry: input.issuingCountry.trim().slice(0, 60),
    front: { mime: front.mime, buffer: front.buffer },
    back: { mime: back.mime, buffer: back.buffer },
  };
}

export function filterAdminTraders(
  traders: AdminTraderSummary[],
  searchQuery: string
): AdminTraderSummary[] {
  const q = searchQuery.trim().toLowerCase();
  if (!q) return traders;
  return traders.filter(
    (t) =>
      t.fullName.toLowerCase().includes(q) ||
      t.email.toLowerCase().includes(q) ||
      t.country.toLowerCase().includes(q) ||
      t.phone.toLowerCase().includes(q) ||
      t.kycStatus.toLowerCase().includes(q) ||
      t.id.toLowerCase().includes(q)
  );
}
