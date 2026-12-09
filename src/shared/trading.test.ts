import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PAYMENT_METHODS,
  calculatePayout,
  evaluateFloatingOutcome,
  validateTradeOrder,
  validateWalletAction,
  formatCountdown,
  formatCurrency,
  isTradeNotificationVisible,
  isValidAccountMode,
  isValidPayoutPercent,
  calculateDemoRefillAmount,
  validateDepositForMethod,
  validateMethodDestinationAddress,
  validateTxHash,
  validateUsdtAddress,
  validateUsdtDepositInput,
  validateUsdtWithdrawalInput,
  validateWithdrawalForMethod,
  ASSETS,
  ASSET_MAP,
  REAL_MARKET_SYMBOLS,
  OTC_SYMBOLS,
  isRealMarketSymbol,
  isOtcSymbol,
  isForexMarketOpenUtc,
  getTradingViewSymbol,
  buildTradingViewWidgetUrl,
  formatAssetPrice,
  inferPaymentMethodCategory,
  getDepositedMethodIds,
  getEligibleWithdrawalMethods,
  type PaymentMethodConfig,
} from './trading';

test('calculatePayout returns exact profit and total return', () => {
  const result = calculatePayout(100, 88);
  assert.equal(result.investment, 100);
  assert.equal(result.payoutPercent, 88);
  assert.equal(result.profit, 88);
  assert.equal(result.totalReturn, 188);
});

test('evaluateFloatingOutcome handles UP win, loss, and tie', () => {
  const win = evaluateFloatingOutcome('UP', 65000, 65010, 100, 88);
  assert.equal(win.outcome, 'WON');
  assert.equal(win.profitLoss, 88);
  assert.equal(win.totalReturn, 188);

  const loss = evaluateFloatingOutcome('UP', 65000, 64990, 100, 88);
  assert.equal(loss.outcome, 'LOST');
  assert.equal(loss.profitLoss, -100);
  assert.equal(loss.totalReturn, 0);

  const tie = evaluateFloatingOutcome('UP', 65000, 65000, 100, 88);
  assert.equal(tie.outcome, 'TIE');
  assert.equal(tie.profitLoss, 0);
  assert.equal(tie.totalReturn, 100);
});

test('evaluateFloatingOutcome handles DOWN win and loss', () => {
  const win = evaluateFloatingOutcome('DOWN', 3400, 3395, 50, 86);
  assert.equal(win.outcome, 'WON');
  assert.equal(win.profitLoss, 43);
  assert.equal(win.totalReturn, 93);

  const loss = evaluateFloatingOutcome('DOWN', 3400, 3405, 50, 86);
  assert.equal(loss.outcome, 'LOST');
  assert.equal(loss.profitLoss, -50);
});

test('validateTradeOrder enforces balance, symbol, and minimum investment', () => {
  const ok = validateTradeOrder({
    symbol: 'EURUSD_OTC',
    direction: 'UP',
    amount: 100,
    durationSeconds: 30,
    entryPrice: 1.09135,
    balance: 1000,
  });
  assert.equal(ok.valid, true);

  const insufficient = validateTradeOrder({
    symbol: 'EURUSD_OTC',
    direction: 'DOWN',
    amount: 1500,
    durationSeconds: 60,
    entryPrice: 1.09135,
    balance: 1000,
  });
  assert.equal(insufficient.valid, false);

  const invalidAmount = validateTradeOrder({
    symbol: 'USDJPY_OTC',
    direction: 'UP',
    amount: 0,
    durationSeconds: 60,
    entryPrice: 159.732,
    balance: 1000,
  });
  assert.equal(invalidAmount.valid, false);

  const retiredSymbol = validateTradeOrder({
    symbol: 'BTCUSDT',
    direction: 'UP',
    amount: 50,
    durationSeconds: 60,
    entryPrice: 67500,
    balance: 1000,
  });
  assert.equal(retiredSymbol.valid, false);
});

test('validateWalletAction rejects invalid deposits and over-balance withdrawals', () => {
  const goodDeposit = validateWalletAction({ type: 'DEPOSIT', amount: 250, balance: 1000 });
  assert.equal(goodDeposit.valid, true);

  const tooSmall = validateWalletAction({ type: 'DEPOSIT', amount: 5, balance: 1000 });
  assert.equal(tooSmall.valid, false);

  const overWithdraw = validateWalletAction({ type: 'WITHDRAWAL', amount: 1200, balance: 1000 });
  assert.equal(overWithdraw.valid, false);

  const goodWithdraw = validateWalletAction({ type: 'WITHDRAWAL', amount: 400, balance: 1000 });
  assert.equal(goodWithdraw.valid, true);
});

test('formatting helpers format countdown and signed currency cleanly', () => {
  assert.equal(formatCountdown(29500), '00:30');
  assert.equal(formatCountdown(125000), '02:05');
  assert.equal(formatCountdown(0), '00:00');
  assert.equal(formatCurrency(88, true), '+$88.00');
  assert.equal(formatCurrency(-100, true), '-$100.00');
});

test('isTradeNotificationVisible hides notifications after 5 seconds', () => {
  const openedAt = 1_700_000_000_000;
  assert.equal(isTradeNotificationVisible(openedAt, openedAt + 1000, 5000), true);
  assert.equal(isTradeNotificationVisible(openedAt, openedAt + 4999, 5000), true);
  assert.equal(isTradeNotificationVisible(openedAt, openedAt + 5000, 5000), false);
  assert.equal(isTradeNotificationVisible(openedAt, openedAt + 8000, 5000), false);
});

test('account mode validator and demo refill helper enforce boundaries', () => {
  assert.equal(isValidAccountMode('DEMO'), true);
  assert.equal(isValidAccountMode('LIVE'), true);
  assert.equal(isValidAccountMode('PRACTICE'), false);

  assert.equal(calculateDemoRefillAmount(2450.25), 7549.75);
  assert.equal(calculateDemoRefillAmount(0), 10000);
  assert.equal(calculateDemoRefillAmount(-50), 10000);
  assert.equal(calculateDemoRefillAmount(10000), 0);
  assert.equal(calculateDemoRefillAmount(15400), 0);
});

test('validateUsdtDepositInput, validateUsdtWithdrawalInput, and payout range work as expected', () => {
  assert.equal(
    validateUsdtAddress('TRC20', 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE').valid,
    true
  );
  assert.equal(
    validateUsdtAddress('TRC20', '0x71C7656EC7ab88b098defB751B7401B5f6d8976F').valid,
    false
  );
  assert.equal(
    validateUsdtAddress('BEP20', '0x71C7656EC7ab88b098defB751B7401B5f6d8976F').valid,
    true
  );
  assert.equal(
    validateTxHash('0x9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08').valid,
    true
  );
  assert.equal(validateTxHash('short', 'TRC20').valid, false);
  assert.equal(validateTxHash('BPAY-88421', 'CUSTOM').valid, true);

  const goodDep = validateUsdtDepositInput({
    network: 'TRC20',
    amount: 250,
    txHash: 'a'.repeat(64),
  });
  assert.equal(goodDep.valid, true);

  const badDep = validateUsdtDepositInput({
    network: 'ERC20',
    amount: 250,
    txHash: 'a'.repeat(64),
  });
  assert.equal(badDep.valid, false);

  const overWithdraw = validateUsdtWithdrawalInput({
    network: 'BEP20',
    amount: 600,
    destinationAddress: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
    liveBalance: 500,
  });
  assert.equal(overWithdraw.valid, false);

  const okWithdraw = validateUsdtWithdrawalInput({
    network: 'BEP20',
    amount: 450,
    destinationAddress: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
    liveBalance: 500,
  });
  assert.equal(okWithdraw.valid, true);

  assert.equal(isValidPayoutPercent(9), false);
  assert.equal(isValidPayoutPercent(10), true);
  assert.equal(isValidPayoutPercent(88), true);
  assert.equal(isValidPayoutPercent(99), true);
  assert.equal(isValidPayoutPercent(100), false);
});

test('validateDepositForMethod and validateWithdrawalForMethod enforce enabled flags and custom formats', () => {
  const customMethod: PaymentMethodConfig = {
    id: 'binance-pay',
    label: 'Binance Pay',
    networkName: 'Instant Pay ID',
    address: '884412009',
    minAmount: 15,
    confirmations: 'Instant credit after admin approval',
    enabled: true,
    allowDeposit: true,
    allowWithdraw: true,
    kind: 'CUSTOM',
    hasCustomScanner: false,
  };

  assert.equal(validateMethodDestinationAddress('CUSTOM', 'abc').valid, false);
  assert.equal(validateMethodDestinationAddress('CUSTOM', '884412009').valid, true);

  assert.equal(
    validateDepositForMethod({
      method: customMethod,
      amount: 10,
      txHash: 'ORDER-9912',
    }).valid,
    false
  );
  assert.equal(
    validateDepositForMethod({
      method: customMethod,
      amount: 25,
      txHash: 'ORDER-9912',
    }).valid,
    true
  );

  assert.equal(
    validateDepositForMethod({
      method: { ...customMethod, allowDeposit: false },
      amount: 25,
      txHash: 'ORDER-9912',
    }).valid,
    false
  );
  assert.equal(
    validateDepositForMethod({
      method: { ...DEFAULT_PAYMENT_METHODS[0], enabled: false },
      amount: 50,
      txHash: 'a'.repeat(64),
    }).valid,
    false
  );

  assert.equal(
    validateWithdrawalForMethod({
      method: customMethod,
      amount: 40,
      destinationAddress: 'user-pay-7712',
      liveBalance: 100,
    }).valid,
    true
  );
  assert.equal(
    validateWithdrawalForMethod({
      method: { ...customMethod, allowWithdraw: false },
      amount: 40,
      destinationAddress: 'user-pay-7712',
      liveBalance: 100,
    }).valid,
    false
  );
  assert.equal(
    validateWithdrawalForMethod({
      method: customMethod,
      amount: 150,
      destinationAddress: 'user-pay-7712',
      liveBalance: 100,
    }).valid,
    false
  );
});

test('REAL_MARKET_SYMBOLS contain exact 5 Forex pairs with exact decimals and TradingView symbols', () => {
  assert.deepEqual([...REAL_MARKET_SYMBOLS], ['EURUSD', 'GBPUSD', 'USDJPY', 'EURJPY', 'CADJPY']);
  assert.equal(ASSET_MAP.EURUSD.decimals, 5);
  assert.equal(ASSET_MAP.GBPUSD.decimals, 5);
  assert.equal(ASSET_MAP.USDJPY.decimals, 3);
  assert.equal(ASSET_MAP.EURJPY.decimals, 3);
  assert.equal(ASSET_MAP.CADJPY.decimals, 3);

  assert.equal(formatAssetPrice(1.09221, 'EURUSD'), '1.09221');
  assert.equal(formatAssetPrice(1.30861, 'GBPUSD'), '1.30861');
  assert.equal(formatAssetPrice(159.713, 'USDJPY'), '159.713');
  assert.equal(formatAssetPrice(174.444, 'EURJPY'), '174.444');
  assert.equal(formatAssetPrice(111.965, 'CADJPY'), '111.965');

  for (const sym of REAL_MARKET_SYMBOLS) {
    assert.equal(isRealMarketSymbol(sym), true);
    assert.equal(isOtcSymbol(sym), false);
    assert.equal(ASSET_MAP[sym].category, 'REAL');
    assert.equal(ASSET_MAP[sym].sourceKind, 'LIVE_FX');
    assert.equal(getTradingViewSymbol(sym), `FX:${sym}`);
  }
  for (const otc of OTC_SYMBOLS) {
    assert.equal(isRealMarketSymbol(otc), false);
    assert.equal(isOtcSymbol(otc), true);
    assert.equal(getTradingViewSymbol(otc), null);
  }

  const firstRealIndex = ASSETS.findIndex((a) => a.category === 'REAL');
  const lastOtcIndex = ASSETS.map((a) => a.category).lastIndexOf('OTC');
  assert.equal(ASSETS[0]?.category, 'OTC');
  assert.ok(lastOtcIndex >= 0 && firstRealIndex > lastOtcIndex);
});

test('isForexMarketOpenUtc enforces Forex weekend schedule (Fri 22:00 UTC to Sun 22:00 UTC closed)', () => {
  // Monday 12:00 UTC -> open
  assert.equal(isForexMarketOpenUtc(Date.UTC(2026, 10, 30, 12, 0, 0)).open, true);
  // Friday 21:59 UTC -> open
  assert.equal(isForexMarketOpenUtc(Date.UTC(2026, 10, 27, 21, 59, 0)).open, true);
  // Friday 22:00 UTC -> closed
  const friNight = isForexMarketOpenUtc(Date.UTC(2026, 10, 27, 22, 0, 0));
  assert.equal(friNight.open, false);
  assert.match(friNight.reason, /Weekend/i);
  // Saturday 14:00 UTC -> closed
  assert.equal(isForexMarketOpenUtc(Date.UTC(2026, 10, 28, 14, 0, 0)).open, false);
  // Sunday 21:59 UTC -> closed
  assert.equal(isForexMarketOpenUtc(Date.UTC(2026, 10, 29, 21, 59, 0)).open, false);
  // Sunday 22:00 UTC -> open
  assert.equal(isForexMarketOpenUtc(Date.UTC(2026, 10, 29, 22, 0, 0)).open, true);
});

test('validateTradeOrder blocks Real Market trades when weekend closed while allowing OTC 24/7', () => {
  const realClosed = validateTradeOrder({
    symbol: 'EURUSD',
    direction: 'UP',
    amount: 100,
    durationSeconds: 60,
    entryPrice: 1.09221,
    balance: 1000,
    forexMarketOpen: false,
  });
  assert.equal(realClosed.valid, false);
  if (!realClosed.valid) {
    assert.equal(realClosed.error, 'Market Closed (Weekend) — Switch to OTC');
  }

  const realOpen = validateTradeOrder({
    symbol: 'CADJPY',
    direction: 'DOWN',
    amount: 100,
    durationSeconds: 30,
    entryPrice: 111.965,
    balance: 1000,
    forexMarketOpen: true,
  });
  assert.equal(realOpen.valid, true);

  const otcOnWeekend = validateTradeOrder({
    symbol: 'EURUSD_OTC',
    direction: 'UP',
    amount: 100,
    durationSeconds: 30,
    entryPrice: 1.09135,
    balance: 1000,
    forexMarketOpen: false,
  });
  assert.equal(otcOnWeekend.valid, true);
});

test('buildTradingViewWidgetUrl constructs dark TradingView embed URLs safely', () => {
  const url1m = new URL(buildTradingViewWidgetUrl('EURUSD', '1m'));
  assert.equal(url1m.origin, 'https://www.tradingview-widget.com');
  assert.equal(url1m.pathname, '/embed-widget/advanced-chart/');
  const cfg1m = JSON.parse(decodeURIComponent(url1m.hash.slice(1))) as Record<string, unknown>;
  assert.equal(cfg1m.symbol, 'FX:EURUSD');
  assert.equal(cfg1m.interval, '1');
  assert.equal(cfg1m.theme, 'dark');
  assert.equal(cfg1m.backgroundColor, '#131722');

  const url5m = new URL(buildTradingViewWidgetUrl('CADJPY', '5m'));
  const cfg5m = JSON.parse(decodeURIComponent(url5m.hash.slice(1))) as Record<string, unknown>;
  assert.equal(cfg5m.symbol, 'FX:CADJPY');
  assert.equal(cfg5m.interval, '5');
});

test('DEFAULT_PAYMENT_METHODS matches Quotex categories (9 Popular, 2 E-Pay, 1 Banks, 28 Crypto)', () => {
  const popularCount = DEFAULT_PAYMENT_METHODS.filter((m) => m.popular).length;
  const epayCount = DEFAULT_PAYMENT_METHODS.filter((m) => inferPaymentMethodCategory(m) === 'E_PAY').length;
  const banksCount = DEFAULT_PAYMENT_METHODS.filter((m) => inferPaymentMethodCategory(m) === 'BANKS').length;
  const cryptoCount = DEFAULT_PAYMENT_METHODS.filter((m) => inferPaymentMethodCategory(m) === 'CRYPTO').length;

  assert.equal(popularCount, 9);
  assert.equal(epayCount, 2);
  assert.equal(banksCount, 1);
  assert.equal(cryptoCount, 28);
});

test('getDepositedMethodIds and getEligibleWithdrawalMethods only expose methods used to deposit', () => {
  // No deposits -> no withdrawal methods unlocked
  assert.deepEqual(getDepositedMethodIds(DEFAULT_PAYMENT_METHODS, [], []), []);
  assert.deepEqual(getEligibleWithdrawalMethods(DEFAULT_PAYMENT_METHODS, [], []), []);

  // Rejected deposits do NOT unlock withdrawal methods
  const rejectedOnly = [
    { methodId: 'binance-pay', network: 'Binance Pay', status: 'REJECTED' as const },
  ];
  assert.deepEqual(getEligibleWithdrawalMethods(DEFAULT_PAYMENT_METHODS, rejectedOnly, []), []);

  // Pending or approved deposits unlock the exact deposited method(s), most recent first
  const mixedDeposits = [
    { methodId: 'bkash', network: 'bKash', status: 'PENDING' as const },
    { methodId: 'trc20', network: 'TRC20', status: 'APPROVED' as const },
    { methodId: 'btc', network: 'Bitcoin (BTC)', status: 'REJECTED' as const },
  ];
  const ids = getDepositedMethodIds(DEFAULT_PAYMENT_METHODS, mixedDeposits, []);
  assert.deepEqual(ids, ['bkash', 'trc20']);

  const eligible = getEligibleWithdrawalMethods(DEFAULT_PAYMENT_METHODS, mixedDeposits, []);
  assert.deepEqual(
    eligible.map((m) => m.id),
    ['bkash', 'trc20']
  );

  // Also detects method from historical COMPLETED live deposit transaction if deposit requests cleared
  const fromTx = getEligibleWithdrawalMethods(
    DEFAULT_PAYMENT_METHODS,
    [],
    [
      {
        type: 'DEPOSIT',
        methodOrAsset: 'Bybit Pay',
        network: 'Bybit Pay',
        status: 'COMPLETED',
      },
    ]
  );
  assert.deepEqual(
    fromTx.map((m) => m.id),
    ['bybit-pay']
  );
});


