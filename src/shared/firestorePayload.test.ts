import test from 'node:test';
import assert from 'node:assert/strict';
import { canonicalizeEmail } from './auth';
import { DEFAULT_ASSET_PAYOUTS, DEFAULT_OTC_CONTROLS, DEFAULT_PAYMENT_METHODS } from './trading';
import {
  mergePaymentMethodsWithCloud,
  sanitizeAdminUserBackupForCloud,
  sanitizeKycRegistryForCloud,
  sanitizePaymentMethodForCloud,
  sanitizePlatformSettingsForCloud,
} from './firestorePayload';

test('sanitizePaymentMethodForCloud validates IDs, addresses, and clamps fields', () => {
  const valid = sanitizePaymentMethodForCloud(
    {
      ...DEFAULT_PAYMENT_METHODS[0],
      address: '  TValidWalletAddress1234567890  ',
      minAmount: 25.555,
    },
    'uid-admin-1',
    3
  );
  assert.ok(valid);
  assert.equal(valid.address, 'TValidWalletAddress1234567890');
  assert.equal(valid.minAmount, 25.56);
  assert.equal(valid.isPublicCatalog, true);
  assert.equal(valid.sortOrder, 3);

  const invalidShortAddress = sanitizePaymentMethodForCloud(
    { ...DEFAULT_PAYMENT_METHODS[0], address: 'ab' },
    'uid-admin-1'
  );
  assert.equal(invalidShortAddress, null);

  const invalidId = sanitizePaymentMethodForCloud(
    { ...DEFAULT_PAYMENT_METHODS[0], id: '../bad-id' },
    'uid-admin-1'
  );
  assert.equal(invalidId, null);
});

test('sanitizeKycRegistryForCloud requires 64-char sha256 email hash', () => {
  const validHash = 'a'.repeat(64);
  const res = sanitizeKycRegistryForCloud({
    emailHash: validHash.toUpperCase(),
    kycStatus: 'VERIFIED',
    documentType: 'passport',
    maskedDocumentNumber: 'P****1234',
    issuingCountry: 'Bangladesh',
    verifiedAt: 1700000000000,
    uid: 'uid-admin-1',
  });
  assert.ok(res);
  assert.equal(res.emailHash, validHash);
  assert.equal(res.kycStatus, 'VERIFIED');
  assert.equal(res.isVerifiedRegistry, true);

  assert.equal(
    sanitizeKycRegistryForCloud({
      emailHash: 'not-a-sha256-hash',
      kycStatus: 'VERIFIED',
      uid: 'uid-admin-1',
    }),
    null
  );
});

test('sanitizePlatformSettingsForCloud and sanitizeAdminUserBackupForCloud enforce bounds', () => {
  const settings = sanitizePlatformSettingsForCloud({
    payouts: { ...DEFAULT_ASSET_PAYOUTS, EURUSD_OTC: 95 },
    otcControls: DEFAULT_OTC_CONTROLS,
    uid: 'uid-admin-1',
  });
  assert.ok(settings);
  assert.equal(settings.payouts.EURUSD_OTC, 95);
  assert.equal(settings.isPublicCatalog, true);

  const userBackup = sanitizeAdminUserBackupForCloud(
    {
      id: 'usr-1234',
      fullName: 'Ali Hasan',
      email: 'ali@example.com',
      passwordHash: 'salt1234:hash567890abcdef',
      country: 'Bangladesh',
      phone: '+8801700000000',
      dateOfBirth: '1998-01-01',
      createdAt: 1700000000000,
      kycStatus: 'VERIFIED',
      kycSubmission: null,
      demoBalance: 10000,
      liveBalance: 500,
      activeMode: 'LIVE',
    },
    'uid-admin-1'
  );
  assert.ok(userBackup);
  assert.equal(userBackup.kycStatus, 'VERIFIED');
  assert.equal(userBackup.isAdminBackup, true);
});

test('mergePaymentMethodsWithCloud respects hasLocalPaymentEdits flag', () => {
  const targetId = DEFAULT_PAYMENT_METHODS[0].id;
  const localEdited = DEFAULT_PAYMENT_METHODS.map((m) =>
    m.id === targetId ? { ...m, address: 'TLocalEdited999' } : m
  );
  const cloudMethods = [
    { ...DEFAULT_PAYMENT_METHODS[0], address: 'TCloudOfficial777', sortOrder: 0 },
    {
      id: 'nagad-custom',
      label: 'Nagad Personal',
      networkName: 'Nagad Send Money',
      address: '01811112222',
      minAmount: 10,
      confirmations: 'Instant',
      enabled: true,
      allowDeposit: true,
      allowWithdraw: true,
      kind: 'CUSTOM' as const,
      hasCustomScanner: false,
      category: 'E_PAY' as const,
      sortOrder: 1,
    },
  ];

  // When fresh container (hasLocalPaymentEdits = false), Cloud address wins
  const freshMerged = mergePaymentMethodsWithCloud({
    localMethods: localEdited,
    cloudMethods,
    hasLocalPaymentEdits: false,
  });
  assert.equal(freshMerged.find((m) => m.id === targetId)?.address, 'TCloudOfficial777');
  assert.equal(freshMerged.find((m) => m.id === 'nagad-custom')?.address, '01811112222');

  // When uncommitted local edits exist (hasLocalPaymentEdits = true), local edit wins while still appending missing Cloud channel
  const dirtyMerged = mergePaymentMethodsWithCloud({
    localMethods: localEdited,
    cloudMethods,
    hasLocalPaymentEdits: true,
  });
  assert.equal(dirtyMerged.find((m) => m.id === targetId)?.address, 'TLocalEdited999');
  assert.equal(dirtyMerged.find((m) => m.id === 'nagad-custom')?.address, '01811112222');
});

test('canonicalizeEmail normalizes Gmail dots and plus tags identically', () => {
  assert.equal(
    canonicalizeEmail('Sadia.Afrin.Akhi+test@googlemail.com'),
    canonicalizeEmail('sadiaafrinakhi@gmail.com')
  );
});

test('sanitizeWalletRequestBackupForCloud and cloudWalletRequestDocToItem round-trip cleanly', async () => {
  const {
    cloudWalletRequestDocToItem,
    sanitizeAdminUserBackupForCloud,
    sanitizeWalletRequestBackupForCloud,
  } = await import('./firestorePayload');

  const userBackup = sanitizeAdminUserBackupForCloud(
    {
      id: 'usr-perm-1',
      fullName: 'Permanent Trader',
      email: 'perm@example.com',
      passwordHash: 'salt1234:hash567890abcdef',
      country: 'Bangladesh',
      phone: '',
      dateOfBirth: '',
      createdAt: 1700000000000,
      kycStatus: 'VERIFIED',
      kycSubmission: null,
      demoBalance: 9800,
      liveBalance: 500,
      activeMode: 'LIVE',
      ledgerUpdatedAt: 1700000500000,
      depositedMethodIds: ['trc20', 'bkash-agent', 'trc20', '../bad'],
    },
    'uid-admin-1'
  );
  assert.ok(userBackup);
  assert.equal(userBackup.ledgerUpdatedAt, 1700000500000);
  assert.deepEqual(userBackup.depositedMethodIds, ['trc20', 'bkash-agent']);

  const reqPayload = sanitizeWalletRequestBackupForCloud(
    {
      id: 'dep-500-roundtrip',
      requestKind: 'DEPOSIT',
      userId: 'usr-perm-1',
      userName: 'Permanent Trader',
      userEmail: 'perm@example.com',
      methodId: 'trc20',
      network: 'TRON (TRC-20)',
      addressOrWallet: 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE',
      txHash: '0xabc123456789',
      amount: 500,
      status: 'APPROVED',
      createdAt: 1700000100000,
      reviewedAt: 1700000200000,
    },
    'uid-admin-1'
  );
  assert.ok(reqPayload);
  assert.equal(reqPayload.amount, 500);
  assert.equal(reqPayload.status, 'APPROVED');

  const decoded = cloudWalletRequestDocToItem({ ...reqPayload });
  assert.ok(decoded);
  assert.equal(decoded.id, 'dep-500-roundtrip');
  assert.equal(decoded.requestKind, 'DEPOSIT');
  assert.equal(decoded.amount, 500);
  assert.equal(decoded.methodId, 'trc20');
  assert.equal(decoded.status, 'APPROVED');
});

test('sanitizeUserAccountForCloud and cloudUserAccountDocToItem round-trip live balances safely', async () => {
  const {
    AUTHORIZED_ADMIN_EMAILS,
    BOOTSTRAPPED_ADMIN_EMAIL,
    cloudUserAccountDocToItem,
    sanitizeUserAccountForCloud,
  } = await import('./firestorePayload');

  assert.equal(BOOTSTRAPPED_ADMIN_EMAIL, 'shifatfx86@gmail.com');
  assert.ok(AUTHORIZED_ADMIN_EMAILS.includes('shifatfx86@gmail.com'));

  const sanitized = sanitizeUserAccountForCloud(
    {
      uid: 'firebase-uid-123',
      email: 'Trader@Gmail.com',
      fullName: 'Live Balance Trader',
      demoBalance: 9750.555,
      liveBalance: 420.75,
      activeMode: 'LIVE',
      ledgerUpdatedAt: 1700001000000,
      depositedMethodIds: ['trc20', 'bkash-agent', 'trc20', '../invalid'],
    },
    'firebase-uid-123'
  );
  assert.ok(sanitized);
  assert.equal(sanitized.isUserAccount, true);
  assert.equal(sanitized.demoBalance, 9750.56);
  assert.equal(sanitized.liveBalance, 420.75);
  assert.equal(sanitized.activeMode, 'LIVE');
  assert.deepEqual(sanitized.depositedMethodIds, ['trc20', 'bkash-agent']);

  // Must reject mismatched authUid
  assert.equal(
    sanitizeUserAccountForCloud(
      {
        uid: 'firebase-uid-123',
        email: 'trader@gmail.com',
        fullName: 'Live Balance Trader',
        demoBalance: 10000,
        liveBalance: 420,
        activeMode: 'LIVE',
        ledgerUpdatedAt: 1700001000000,
      },
      'different-uid'
    ),
    null
  );

  const restored = cloudUserAccountDocToItem({ ...sanitized });
  assert.ok(restored);
  assert.equal(restored.uid, 'firebase-uid-123');
  assert.equal(restored.liveBalance, 420.75);
  assert.equal(restored.demoBalance, 9750.56);
  assert.equal(restored.activeMode, 'LIVE');
  assert.equal(restored.ledgerUpdatedAt, 1700001000000);
});

