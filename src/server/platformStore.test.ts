import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('isolated OT_DATA_DIR: payment edits, cloud merge flags, and KYC persistence', async () => {
  const prevDataDir = process.env.OT_DATA_DIR;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-store-test-'));
  process.env.OT_DATA_DIR = tmpDir;

  try {
    const authStore = await import('./authStore');
    const platformStore = await import('./platformStore');
    const firestoreRest = await import('./firestoreRestHydrate');

    authStore.reloadUsersFromDisk();
    platformStore.reloadPlatformDataFromDisk();

    // 1. Fresh state starts with hasLocalPaymentEdits = false, so Cloud methods overwrite defaults
    assert.equal(platformStore.getCloudSyncFlags().hasLocalPaymentEdits, false);
    const cloudAddress = 'TCloudMasterWalletAddress888999';
    const cloudApplied = platformStore.applyCloudPaymentMethods([
      {
        id: 'trc20',
        label: 'USDT (TRC20)',
        networkName: 'TRON (TRC20)',
        address: cloudAddress,
        minAmount: 12,
        confirmations: '1 confirmation',
        enabled: true,
        allowDeposit: true,
        allowWithdraw: true,
        kind: 'TRC20',
        hasCustomScanner: false,
        category: 'CRYPTO',
        sortOrder: 0,
      },
    ]);
    assert.equal(cloudApplied, true);
    assert.equal(
      platformStore.getPaymentMethods().find((m) => m.id === 'trc20')?.address,
      cloudAddress
    );

    // 2. Payment method edits & additions mark hasLocalPaymentEdits = true and persist on disk
    const editedAddr = 'TTestPersistentAddress987654321ABC';
    const updated = platformStore.updatePaymentMethod('trc20', { address: editedAddr });
    assert.equal(updated.ok, true);
    assert.equal(platformStore.getCloudSyncFlags().hasLocalPaymentEdits, true);

    const added = platformStore.addPaymentMethod({
      label: 'Test Persistent Pay',
      networkName: 'Test Instant ID',
      address: 'TEST-PAY-778899',
      minAmount: 15,
      category: 'E_PAY',
      popular: true,
    });
    assert.equal(added.ok, true);
    if (!added.ok) return;

    // Without forceCloudOverwrite, stale Cloud address must NOT clobber uncommitted local edits
    const blockedOverwrite = platformStore.applyCloudPaymentMethods([
      {
        id: 'trc20',
        label: 'USDT (TRC20)',
        networkName: 'TRON (TRC20)',
        address: 'TStaleOldCloudAddress11111111',
        minAmount: 10,
        confirmations: '1 confirmation',
        enabled: true,
        allowDeposit: true,
        allowWithdraw: true,
        kind: 'TRC20',
        hasCustomScanner: false,
        category: 'CRYPTO',
        sortOrder: 0,
      },
      {
        id: 'bkash-cloud',
        label: 'bKash Agent',
        networkName: 'bKash Personal',
        address: '01700000001',
        minAmount: 10,
        confirmations: 'Instant',
        enabled: true,
        allowDeposit: true,
        allowWithdraw: true,
        kind: 'CUSTOM',
        hasCustomScanner: false,
        category: 'E_PAY',
        sortOrder: 1,
      },
    ]);
    assert.equal(blockedOverwrite, true); // Appended missing bkash-cloud channel

    // Force fresh read from temp OT_DATA_DIR (simulating server restart)
    platformStore.reloadPlatformDataFromDisk();
    const afterReload = platformStore.getPaymentMethods();
    assert.equal(afterReload.find((m) => m.id === 'trc20')?.address, editedAddr);
    assert.equal(afterReload.find((m) => m.id === added.method.id)?.label, 'Test Persistent Pay');
    assert.equal(afterReload.find((m) => m.id === 'bkash-cloud')?.address, '01700000001');

    // Marking cloud synced clears hasLocalPaymentEdits
    platformStore.markCloudSynced({ payment: true });
    assert.equal(platformStore.getCloudSyncFlags().hasLocalPaymentEdits, false);

    // 3. applyKycRegistryToUser upgrades UNVERIFIED user to VERIFIED and persists
    const user = authStore.createUser({
      fullName: 'Trader Verified',
      email: 'Trader.Verified+tag@gmail.com',
      password: 'Password123!',
      country: 'Bangladesh',
    });
    assert.equal(user.kycStatus, 'UNVERIFIED');

    const kycApplied = authStore.applyKycRegistryToUser(user, {
      kycStatus: 'VERIFIED',
      documentType: 'passport',
      maskedDocumentNumber: 'P****8910',
      issuingCountry: 'Bangladesh',
      verifiedAt: 1700000000000,
    });
    assert.equal(kycApplied, true);

    authStore.reloadUsersFromDisk();
    const reloadedUser = authStore.findUserByEmail('traderverified@gmail.com');
    assert.equal(reloadedUser?.kycStatus, 'VERIFIED');
    assert.equal(reloadedUser?.kycSubmission?.maskedDocumentNumber, 'P****8910');

    // 4. restoreOrMergeCloudTraders restores missing verified traders
    const restored = authStore.restoreOrMergeCloudTraders([
      {
        id: 'usr-cloud-restored-1',
        fullName: 'Cloud Restored Trader',
        email: 'cloud.trader@example.com',
        passwordHash: authStore.hashPassword('CloudPass123!'),
        country: 'India',
        kycStatus: 'VERIFIED',
        kycSubmission: {
          documentType: 'NATIONAL_ID',
          maskedDocumentNumber: 'N****4422',
          issuingCountry: 'India',
          submittedAt: 1700000001000,
        },
        demoBalance: 9500,
        liveBalance: 250,
        activeMode: 'LIVE',
      },
    ]);
    assert.equal(restored.added, 1);

    authStore.reloadUsersFromDisk();
    const restoredUser = authStore.findUserByEmail('cloud.trader@example.com');
    assert.equal(restoredUser?.kycStatus, 'VERIFIED');
    assert.equal(restoredUser?.account.live.balance, 250);
    assert.equal(restoredUser?.account.activeMode, 'LIVE');

    // 5. decodeFirestoreFields + sha256CanonicalEmailServer
    const hashA = firestoreRest.sha256CanonicalEmailServer('Sadia.Afrin+promo@gmail.com');
    const hashB = firestoreRest.sha256CanonicalEmailServer('sadiaafrin@gmail.com');
    assert.equal(hashA, hashB);
    assert.match(hashA, /^[a-f0-9]{64}$/);

    const decoded = firestoreRest.decodeFirestoreFields({
      id: { stringValue: 'trc20' },
      minAmount: { integerValue: '25' },
      enabled: { booleanValue: true },
      isPublicCatalog: { booleanValue: true },
    });
    assert.deepEqual(decoded, {
      id: 'trc20',
      minAmount: 25,
      enabled: true,
      isPublicCatalog: true,
    });
  } finally {
    if (prevDataDir === undefined) {
      delete process.env.OT_DATA_DIR;
    } else {
      process.env.OT_DATA_DIR = prevDataDir;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('permanent balance & wallet continuity across corrupt disk guard and Cloud restore', async () => {
  const prevDataDir = process.env.OT_DATA_DIR;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-perm-balance-test-'));
  process.env.OT_DATA_DIR = tmpDir;

  try {
    const authStore = await import('./authStore');
    const platformStore = await import('./platformStore');
    const trading = await import('../shared/trading');
    const diskStorage = await import('./diskStorage');

    authStore.reloadUsersFromDisk();
    platformStore.reloadPlatformDataFromDisk();

    // 1. Corrupt users.json is preserved to users.json.corrupt.* instead of disappearing silently
    const usersPath = path.join(tmpDir, 'users.json');
    fs.writeFileSync(usersPath, '{corrupt-json-truncated', 'utf8');
    fs.rmSync(`${usersPath}.bak`, { force: true });
    const parsedCorrupt = diskStorage.readJsonWithBackup(usersPath);
    assert.equal(parsedCorrupt, null);
    authStore.reloadUsersFromDisk();
    const corruptCopies = fs.readdirSync(tmpDir).filter((f) => f.startsWith('users.json.corrupt.'));
    assert.ok(corruptCopies.length >= 1, 'Expected corrupt users.json backup to be archived');

    // 2. Trader deposits $500 via trc20 -> admin approves -> Cloud export captures $500, ledgerUpdatedAt, and request
    const trader = authStore.createUser({
      fullName: 'Lifetime Holder',
      email: 'lifetime@example.com',
      password: 'Password123!',
      country: 'Bangladesh',
    });
    const dep = platformStore.createDepositRequest({
      userId: trader.id,
      userName: trader.fullName,
      userEmail: trader.email,
      methodId: 'trc20',
      network: 'TRC20',
      amount: 500,
      txHash: '0xLifetimeDepositHash0011223344',
    });
    const reviewRes = platformStore.reviewDepositRequest({
      requestId: dep.id,
      decision: 'APPROVED',
      guestAccount: {
        activeMode: 'DEMO',
        demo: { balance: 10000, activeTrades: [], closedTrades: [], transactions: [] },
        live: { balance: 0, activeTrades: [], closedTrades: [], transactions: [] },
      },
      persistGuest: () => {},
    });
    assert.equal(reviewRes.ok, true);

    const exportedTrader = platformStore.getAdminCloudExportTraderById(trader.id);
    const exportedRequests = platformStore.getAdminCloudExportWalletRequests();
    assert.ok(exportedTrader);
    assert.equal(exportedTrader.liveBalance, 500);
    assert.ok((exportedTrader.ledgerUpdatedAt ?? 0) > 0);
    assert.ok(exportedTrader.depositedMethodIds?.includes('trc20'));
    assert.equal(exportedRequests.some((r) => r.id === dep.id && r.status === 'APPROVED'), true);

    // 3. Simulate container update / disk wipe where trader exists locally with $0 empty live wallet
    fs.rmSync(tmpDir, { recursive: true, force: true });
    fs.mkdirSync(tmpDir, { recursive: true });
    authStore.reloadUsersFromDisk();
    platformStore.reloadPlatformDataFromDisk();

    const mergeTraders = authStore.restoreOrMergeCloudTraders([exportedTrader]);
    assert.equal(mergeTraders.added, 1);

    const cloudReqInputs = exportedRequests.map((r) => ({ ...r }));
    const mergeReqs = platformStore.restoreOrMergeCloudWalletRequests(cloudReqInputs);
    assert.equal(mergeReqs.added, 1);
    assert.equal(mergeReqs.hydratedTransactions, 1);

    const restored = authStore.findUserById(trader.id);
    assert.ok(restored);
    // Must be $500 — NEVER double-credited to $1000!
    assert.equal(restored.account.live.balance, 500);
    assert.equal(restored.account.live.transactions.some((t) => t.requestId === dep.id && t.status === 'COMPLETED'), true);

    // Eligible withdrawal methods remain unlocked for trc20
    const userReqs = platformStore.getRequestsForUser(trader.id);
    const eligibleIds = trading.getDepositedMethodIds(
      platformStore.getPaymentMethods(),
      userReqs.deposits,
      restored.account.live.transactions
    );
    assert.ok(eligibleIds.includes('trc20'));

    // 4. If trader later loses $200 legitimately locally (newer ledgerUpdatedAt), older Cloud snapshot cannot revert $300 -> $500
    restored.account.live.balance = 300;
    authStore.touchUserLedger(restored.account, (exportedTrader.ledgerUpdatedAt ?? Date.now()) + 10_000);
    authStore.saveUsersToDisk();

    authStore.restoreOrMergeCloudTraders([exportedTrader]);
    assert.equal(authStore.findUserById(trader.id)?.account.live.balance, 300);
  } finally {
    if (prevDataDir === undefined) {
      delete process.env.OT_DATA_DIR;
    } else {
      process.env.OT_DATA_DIR = prevDataDir;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('admin broadcast notifications persist across disk reloads and ignore deleted cloud items', async () => {
  const prevDataDir = process.env.OT_DATA_DIR;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-notif-test-'));
  process.env.OT_DATA_DIR = tmpDir;

  try {
    const platformStore = await import('./platformStore');
    platformStore.reloadPlatformDataFromDisk();

    const created = platformStore.addAdminNotification({
      title: 'Weekend Bonus Live',
      message: 'Deposit via bKash or USDT TRC20 today for priority verification.',
      category: 'PROMO',
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;

    platformStore.reloadPlatformDataFromDisk();
    const listAfterReload = platformStore.getPublicNotifications();
    assert.equal(listAfterReload.length, 1);
    assert.equal(listAfterReload[0]?.title, 'Weekend Bonus Live');
    assert.equal(listAfterReload[0]?.category, 'PROMO');

    // Deleting a broadcast records it in deletedNotificationIds so stale cloud snapshots don't resurrect it
    const deleted = platformStore.deleteAdminNotification(created.notification.id);
    assert.equal(deleted.ok, true);
    const mergedDeleted = platformStore.mergeCloudNotifications([created.notification]);
    assert.equal(mergedDeleted, false);
    assert.equal(platformStore.getPublicNotifications().length, 0);

    // Merging a brand-new cloud notification works cleanly
    const cloudFresh = {
      id: 'notif-cloud-fresh-1',
      title: 'System Maintenance Complete',
      message: 'All OTC & live market feeds are running at normal speed.',
      category: 'INFO' as const,
      createdAt: Date.now(),
    };
    const mergedFresh = platformStore.mergeCloudNotifications([cloudFresh]);
    assert.equal(mergedFresh, true);
    assert.equal(platformStore.getPublicNotifications()[0]?.id, 'notif-cloud-fresh-1');
  } finally {
    if (prevDataDir === undefined) {
      delete process.env.OT_DATA_DIR;
    } else {
      process.env.OT_DATA_DIR = prevDataDir;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('deposit bonus promo codes: validation, deposit crediting, pause/delete, and cloud backup', async () => {
  const prevDataDir = process.env.OT_DATA_DIR;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-bonus-test-'));
  process.env.OT_DATA_DIR = tmpDir;

  try {
    const authStore = await import('./authStore');
    const platformStore = await import('./platformStore');
    const trading = await import('../shared/trading');
    const payload = await import('../shared/firestorePayload');

    authStore.reloadUsersFromDisk();
    platformStore.reloadPlatformDataFromDisk();

    // 1. Admin creates a bonus promo code (50% bonus, min $50)
    const created = platformStore.upsertBonusCode({
      code: '  vip50 ',
      bonusPercent: 50,
      minDeposit: 50,
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    assert.equal(created.bonusCode.code, 'VIP50');
    assert.equal(created.bonusCode.bonusPercent, 50);
    assert.equal(created.bonusCode.minDeposit, 50);
    assert.equal(created.bonusCode.enabled, true);

    // 2. Calculation rejects below min deposit, computes accurately at/above min deposit
    const tooSmall = trading.calculateDepositBonus(25, created.bonusCode);
    assert.equal(tooSmall.ok, false);

    const calc = trading.calculateDepositBonus(200, created.bonusCode);
    assert.equal(calc.ok, true);
    if (!calc.ok) return;
    assert.equal(calc.bonusAmount, 100);
    assert.equal(calc.totalAmount, 300);

    // 3. Trader submits deposit with VIP50 across any payment method (e.g. bKash E-Pay) -> Admin approves -> credits $300
    const trader = authStore.createUser({
      fullName: 'Bonus Trader',
      email: 'bonus.trader@example.com',
      password: 'Password123!',
      country: 'Bangladesh',
    });

    const dep = platformStore.createDepositRequest({
      userId: trader.id,
      userName: trader.fullName,
      userEmail: trader.email,
      methodId: 'bkash',
      network: 'bKash',
      amount: 200,
      txHash: 'TRX-BONUS-889900',
      promoCode: calc.code,
      bonusPercent: calc.bonusPercent,
      bonusAmount: calc.bonusAmount,
    });
    assert.equal(dep.promoCode, 'VIP50');
    assert.equal(dep.bonusPercent, 50);
    assert.equal(dep.bonusAmount, 100);

    const review = platformStore.reviewDepositRequest({
      requestId: dep.id,
      decision: 'APPROVED',
      guestAccount: {
        activeMode: 'DEMO',
        demo: { balance: 10000, activeTrades: [], closedTrades: [], transactions: [] },
        live: { balance: 0, activeTrades: [], closedTrades: [], transactions: [] },
      },
      persistGuest: () => {},
    });
    assert.equal(review.ok, true);
    const updatedTrader = authStore.findUserById(trader.id);
    assert.equal(updatedTrader?.account.live.balance, 300);
    assert.equal(updatedTrader?.account.live.transactions[0]?.amount, 300);
    assert.ok(updatedTrader?.account.live.transactions[0]?.note.includes('VIP50'));

    // 4. Cloud serialization & restore preserves bonus fields cleanly
    const exportedReq = payload.toWalletRequestBackupInputs({
      deposits: [review.ok ? review.request : dep],
      withdrawals: [],
    })[0];
    const cloudPayload = payload.sanitizeWalletRequestBackupForCloud(exportedReq, 'uid-admin-1');
    assert.ok(cloudPayload);
    assert.equal(cloudPayload.promoCode, 'VIP50');
    assert.equal(cloudPayload.bonusAmount, 100);
    const restoredReq = payload.cloudWalletRequestDocToItem(
      cloudPayload as unknown as Record<string, unknown>
    );
    assert.equal(restoredReq?.promoCode, 'VIP50');
    assert.equal(restoredReq?.bonusAmount, 100);

    // 5. Pausing prevents usage; deleting records deletedBonusCodeIds so stale cloud merge cannot resurrect it
    const paused = platformStore.updateBonusCode(created.bonusCode.id, { enabled: false });
    assert.equal(paused.ok, true);
    if (!paused.ok) return;
    const whilePaused = trading.calculateDepositBonus(200, paused.bonusCode);
    assert.equal(whilePaused.ok, false);

    const deleted = platformStore.deleteBonusCode(created.bonusCode.id);
    assert.equal(deleted.ok, true);
    const mergedStale = platformStore.mergeCloudBonusCodes([created.bonusCode]);
    assert.equal(mergedStale, false);
    assert.equal(platformStore.getBonusCodes().length, 0);
  } finally {
    if (prevDataDir === undefined) {
      delete process.env.OT_DATA_DIR;
    } else {
      process.env.OT_DATA_DIR = prevDataDir;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('reconcileMissingApprovedDepositBalances, poisoned ledger guard, and userAccounts safe merge', async () => {
  const prevDataDir = process.env.OT_DATA_DIR;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-live-recovery-test-'));
  process.env.OT_DATA_DIR = tmpDir;

  try {
    const authStore = await import('./authStore');
    const platformStore = await import('./platformStore');

    authStore.reloadUsersFromDisk();
    platformStore.reloadPlatformDataFromDisk();

    // 1. Fresh user starts with ledgerUpdatedAt = 0 so empty $0 wallet never outranks Cloud
    const trader = authStore.createUser({
      fullName: 'Recovery Trader',
      email: 'recovery.trader@gmail.com',
      password: 'Password123!',
      country: 'Bangladesh',
    });
    assert.equal(trader.account.ledgerUpdatedAt, 0);

    // Approve a $10,000 deposit, then simulate the bug: live.balance dropped to 0, deposit tx has balanceAfter: 0,
    // and demo activity stamped ledgerUpdatedAt into the future.
    const dep = platformStore.createDepositRequest({
      userId: trader.id,
      userName: trader.fullName,
      userEmail: trader.email,
      methodId: 'trc20',
      network: 'TRC20',
      amount: 10000,
      txHash: '0xRecoveryBugRepro10000',
    });
    const approved = platformStore.reviewDepositRequest({
      requestId: dep.id,
      decision: 'APPROVED',
      guestAccount: {
        activeMode: 'DEMO',
        demo: { balance: 10000, activeTrades: [], closedTrades: [], transactions: [] },
        live: { balance: 0, activeTrades: [], closedTrades: [], transactions: [] },
      },
      persistGuest: () => {},
    });
    assert.equal(approved.ok, true);

    const brokenTrader = authStore.findUserById(trader.id)!;
    brokenTrader.account.live.balance = 0;
    brokenTrader.account.live.transactions[0]!.balanceAfter = 0;
    brokenTrader.account.demo.balance = 10001.84;
    authStore.touchUserLedger(brokenTrader.account, Date.now() + 60_000);
    authStore.saveUsersToDisk();

    // Reconcile recovers $10,000 and repairs balanceAfter
    const recoveredCount = platformStore.reconcileMissingApprovedDepositBalances();
    assert.equal(recoveredCount, 1);
    const fixedTrader = authStore.findUserById(trader.id)!;
    assert.equal(fixedTrader.account.live.balance, 10000);
    assert.equal(fixedTrader.account.live.transactions[0]!.balanceAfter, 10000);

    // Second reconcile is strictly idempotent (must NOT double-credit)
    const secondRun = platformStore.reconcileMissingApprovedDepositBalances();
    assert.equal(secondRun, 0);
    assert.equal(authStore.findUserById(trader.id)!.account.live.balance, 10000);

    // 2. Stale or poisoned $0 cloud snapshot cannot drop a non-zero untouched live balance to $0
    authStore.restoreOrMergeCloudTraders([
      {
        id: trader.id,
        fullName: trader.fullName,
        email: trader.email,
        passwordHash: fixedTrader.passwordHash,
        country: trader.country,
        kycStatus: 'UNVERIFIED',
        demoBalance: 10001.84,
        liveBalance: 0,
        activeMode: 'DEMO',
        ledgerUpdatedAt: Date.now() + 120_000,
      },
    ]);
    assert.equal(authStore.findUserById(trader.id)!.account.live.balance, 10000);

    // 3. mergeCloudUserAccountIntoLocal never lets $0 userAccounts overwrite non-zero live balance,
    //    yet restores $0 untouched local balance from non-zero cloud userAccounts
    const zeroOverwriteChanged = authStore.mergeCloudUserAccountIntoLocal(fixedTrader, {
      demoBalance: 9800,
      liveBalance: 0,
      activeMode: 'DEMO',
      ledgerUpdatedAt: Date.now() + 180_000,
    });
    assert.equal(zeroOverwriteChanged, true);
    assert.equal(authStore.findUserById(trader.id)!.account.live.balance, 10000);
    assert.equal(authStore.findUserById(trader.id)!.account.demo.balance, 9800);

    const freshUser = authStore.createUser({
      fullName: 'Cloud Restore Only',
      email: 'cloud.only.restore@gmail.com',
      password: 'Password123!',
      country: 'India',
    });
    authStore.touchUserLedger(freshUser.account, Date.now() + 100_000);
    authStore.saveUsersToDisk();

    const cloudRestoreChanged = authStore.mergeCloudUserAccountIntoLocal(freshUser, {
      demoBalance: 10000,
      liveBalance: 750,
      activeMode: 'LIVE',
      ledgerUpdatedAt: Date.now() - 50_000,
    });
    assert.equal(cloudRestoreChanged, true);
    assert.equal(authStore.findUserById(freshUser.id)!.account.live.balance, 750);

    // 4. Trader with real live loss must NOT be falsely re-credited by reconcileMissingApprovedDepositBalances
    fixedTrader.account.live.balance = 0;
    fixedTrader.account.live.transactions.push({
      id: 'tx-loss-1',
      type: 'TRADE_LOSS',
      amount: 10000,
      balanceAfter: 0,
      methodOrAsset: 'EUR/USD',
      note: 'Lost trade on EUR/USD',
      status: 'COMPLETED',
      timestamp: Date.now(),
    });
    authStore.saveUsersToDisk();
    assert.equal(platformStore.reconcileMissingApprovedDepositBalances(), 0);
    assert.equal(authStore.findUserById(trader.id)!.account.live.balance, 0);

    // 5. Email-matched getRequestsForUser + getAdminCloudExportTraders deduplication
    const matchedReqs = platformStore.getRequestsForUser('some-other-id-for-email-match', 'RecoveryTrader@gmail.com');
    assert.equal(matchedReqs.deposits.length, 1);
    const exportedTraders = platformStore.getAdminCloudExportTraders();
    assert.equal(
      exportedTraders.filter((t) => t.email.toLowerCase() === 'recovery.trader@gmail.com').length,
      1
    );
  } finally {
    if (prevDataDir === undefined) {
      delete process.env.OT_DATA_DIR;
    } else {
      process.env.OT_DATA_DIR = prevDataDir;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});


