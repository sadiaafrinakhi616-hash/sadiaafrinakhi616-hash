import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canonicalizeEmail,
  filterAdminTraders,
  maskDocumentNumber,
  validateKycPayload,
  validateLoginInput,
  validateSignupInput,
  type AdminTraderSummary,
} from './auth';

const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const TINY_PDF_DATA_URL = 'data:application/pdf;base64,JVBERi0xLjQKJeLjz9MK';

test('validateSignupInput enforces name, email, password length, and match', () => {
  assert.equal(
    validateSignupInput({
      fullName: 'Sadia Afrin',
      email: 'sadia@example.com',
      password: 'Password123',
      confirmPassword: 'Password123',
    }).valid,
    true
  );

  assert.equal(
    validateSignupInput({
      fullName: 'S',
      email: 'sadia@example.com',
      password: 'Password123',
      confirmPassword: 'Password123',
    }).valid,
    false
  );

  assert.equal(
    validateSignupInput({
      fullName: 'Sadia Afrin',
      email: 'bad-email',
      password: 'Password123',
      confirmPassword: 'Password123',
    }).valid,
    false
  );

  assert.equal(
    validateSignupInput({
      fullName: 'Sadia Afrin',
      email: 'sadia@example.com',
      password: 'Password123',
      confirmPassword: 'DifferentPassword',
    }).valid,
    false
  );
});

test('validateLoginInput validates email and password presence', () => {
  assert.equal(validateLoginInput({ email: 'user@test.com', password: 'secret' }).valid, true);
  assert.equal(validateLoginInput({ email: 'invalid', password: 'secret' }).valid, false);
  assert.equal(validateLoginInput({ email: 'user@test.com', password: '' }).valid, false);
});

test('maskDocumentNumber masks prefix and leaves last 4 digits visible', () => {
  assert.equal(maskDocumentNumber('NID12345678'), '•••••••5678');
  assert.equal(maskDocumentNumber('1234'), '••••');
});

test('validateKycPayload validates ID document metadata and front/back base64 image uploads', () => {
  const valid = validateKycPayload({
    documentType: 'national_id',
    documentNumber: 'NID99887766',
    issuingCountry: 'Bangladesh',
    frontPhotoDataUrl: TINY_PNG_DATA_URL,
    backPhotoDataUrl: TINY_PNG_DATA_URL,
  });
  assert.equal(valid.valid, true);

  const missingFront = validateKycPayload({
    documentType: 'passport',
    documentNumber: 'P1234567',
    issuingCountry: 'United States',
    frontPhotoDataUrl: '',
    backPhotoDataUrl: TINY_PNG_DATA_URL,
  });
  assert.equal(missingFront.valid, false);

  const pdfAsFrontPhoto = validateKycPayload({
    documentType: 'national_id',
    documentNumber: 'NID99887766',
    issuingCountry: 'Bangladesh',
    frontPhotoDataUrl: TINY_PDF_DATA_URL,
    backPhotoDataUrl: TINY_PNG_DATA_URL,
  });
  assert.equal(pdfAsFrontPhoto.valid, false);
});

test('canonicalizeEmail prevents duplicate Gmail registrations across casing, dots, and aliases', () => {
  assert.equal(canonicalizeEmail('Sadia.Afrin@Gmail.com'), 'sadiaafrin@gmail.com');
  assert.equal(canonicalizeEmail('sadiaafrin+trading@googlemail.com'), 'sadiaafrin@gmail.com');
  assert.equal(canonicalizeEmail('user.name@outlook.com'), 'user.name@outlook.com');
});

test('filterAdminTraders filters registered accounts cleanly by query', () => {
  const sample: AdminTraderSummary[] = [
    {
      id: 'usr-1',
      fullName: 'Sadia Afrin',
      email: 'sadia@gmail.com',
      country: 'Bangladesh',
      phone: '+8801711000000',
      dateOfBirth: '1999-01-01',
      createdAt: 2000,
      activeMode: 'LIVE',
      demoBalance: 10000,
      liveBalance: 500,
      totalTradesCount: 4,
      liveTradesCount: 2,
      kycStatus: 'PENDING_REVIEW',
      kycSubmission: null,
    },
    {
      id: 'usr-2',
      fullName: 'Demo Trader',
      email: 'demo@optiontrading.app',
      country: 'United States',
      phone: '',
      dateOfBirth: '',
      createdAt: 1000,
      activeMode: 'DEMO',
      demoBalance: 9800,
      liveBalance: 0,
      totalTradesCount: 1,
      liveTradesCount: 0,
      kycStatus: 'UNVERIFIED',
      kycSubmission: null,
    },
  ];

  assert.equal(filterAdminTraders(sample, '').length, 2);
  assert.equal(filterAdminTraders(sample, 'sadia').length, 1);
  assert.equal(filterAdminTraders(sample, 'Bangladesh')[0]?.id, 'usr-1');
  assert.equal(filterAdminTraders(sample, 'pending_review')[0]?.id, 'usr-1');
  assert.equal(filterAdminTraders(sample, 'nonexistent').length, 0);
});

test('isOwnerAdminEmail grants admin panel access exclusively to shifatfx86@gmail.com', async () => {
  const { OWNER_ADMIN_EMAIL, isOwnerAdminEmail } = await import('./auth');
  assert.equal(OWNER_ADMIN_EMAIL, 'shifatfx86@gmail.com');
  assert.equal(isOwnerAdminEmail('shifatfx86@gmail.com'), true);
  assert.equal(isOwnerAdminEmail('  SHIFAT.FX86+admin@googlemail.com '), true);
  assert.equal(isOwnerAdminEmail('sadiaafrinakhi616@gmail.com'), false);
  assert.equal(isOwnerAdminEmail('trader@gmail.com'), false);
  assert.equal(isOwnerAdminEmail(null), false);
  assert.equal(isOwnerAdminEmail(undefined), false);
  assert.equal(isOwnerAdminEmail(''), false);
});

