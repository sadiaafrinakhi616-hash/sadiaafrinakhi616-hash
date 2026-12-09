import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-email-test-'));
const prevEnv = {
  OT_DATA_DIR: process.env.OT_DATA_DIR,
  RESEND_API_KEY: process.env.RESEND_API_KEY,
  SMTP_HOST: process.env.SMTP_HOST,
  SMTP_USER: process.env.SMTP_USER,
  SMTP_PASS: process.env.SMTP_PASS,
  GMAIL_USER: process.env.GMAIL_USER,
  GMAIL_APP_PASSWORD: process.env.GMAIL_APP_PASSWORD,
};

process.env.OT_DATA_DIR = tmpDir;
delete process.env.RESEND_API_KEY;
delete process.env.SMTP_HOST;
delete process.env.SMTP_USER;
delete process.env.SMTP_PASS;
delete process.env.GMAIL_USER;
delete process.env.GMAIL_APP_PASSWORD;

const emailService = await import('./emailService.ts');

describe('emailService OTP verification & transaction email alerts', () => {
  before(() => {
    emailService.reloadEmailOutboxFromDisk();
  });

  after(() => {
    if (prevEnv.OT_DATA_DIR !== undefined) process.env.OT_DATA_DIR = prevEnv.OT_DATA_DIR;
    else delete process.env.OT_DATA_DIR;
    if (prevEnv.RESEND_API_KEY !== undefined) process.env.RESEND_API_KEY = prevEnv.RESEND_API_KEY;
    if (prevEnv.SMTP_HOST !== undefined) process.env.SMTP_HOST = prevEnv.SMTP_HOST;
    if (prevEnv.SMTP_USER !== undefined) process.env.SMTP_USER = prevEnv.SMTP_USER;
    if (prevEnv.SMTP_PASS !== undefined) process.env.SMTP_PASS = prevEnv.SMTP_PASS;
    if (prevEnv.GMAIL_USER !== undefined) process.env.GMAIL_USER = prevEnv.GMAIL_USER;
    if (prevEnv.GMAIL_APP_PASSWORD !== undefined) {
      process.env.GMAIL_APP_PASSWORD = prevEnv.GMAIL_APP_PASSWORD;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('issues, validates, rejects wrong codes, and enforces single-use on Login OTP', async () => {
    const prompt = await emailService.issueLoginOtpChallenge({
      userId: 'user-1',
      fullName: 'Trader One',
      email: 'trader.one@gmail.com',
      rememberMe: true,
    });

    assert.equal(prompt.deliveryMode, 'PREVIEW_ONLY');
    assert.equal(prompt.maskedEmail, 'tr***e@gmail.com');

    const latest = emailService.getAdminEmailOutbox()[0];
    assert.equal(latest.kind, 'LOGIN_OTP');
    const codeMatch = latest.messagePreview.match(/OTP Code:\s*(\d{6})/);
    assert.ok(codeMatch, 'Expected 6-digit OTP code in preview outbox');
    const otpCode = codeMatch[1];

    // Resend immediately hits 30s cooldown
    const resendTooFast = await emailService.resendLoginOtpChallenge({
      challengeToken: prompt.challengeToken,
      fullName: 'Trader One',
    });
    assert.equal(resendTooFast.ok, false);
    if (!resendTooFast.ok) {
      assert.equal(resendTooFast.status, 429);
    }

    // Wrong OTP fails with remaining attempt counter
    const wrong = emailService.verifyLoginOtpChallenge({
      challengeToken: prompt.challengeToken,
      otpCode: otpCode === '000000' ? '111111' : '000000',
    });
    assert.equal(wrong.ok, false);
    if (!wrong.ok) {
      assert.equal(wrong.status, 401);
    }

    // Correct OTP succeeds once
    const ok = emailService.verifyLoginOtpChallenge({
      challengeToken: prompt.challengeToken,
      otpCode,
    });
    assert.deepEqual(ok, { ok: true, userId: 'user-1', rememberMe: true });

    // Reusing the consumed challenge fails
    const replay = emailService.verifyLoginOtpChallenge({
      challengeToken: prompt.challengeToken,
      otpCode,
    });
    assert.equal(replay.ok, false);
    if (!replay.ok) {
      assert.equal(replay.status, 410);
    }
  });

  it('binds Withdraw OTP to exact user, method, amount, and destination address', async () => {
    const prompt = await emailService.issueWithdrawOtpChallenge({
      userId: 'user-2',
      fullName: 'Trader Two',
      email: 'trader.two@gmail.com',
      methodId: 'crypto-trc20',
      methodLabel: 'USDT (TRC20)',
      amount: 500,
      destinationAddress: 'T9zTestAddress1111111111111',
    });

    const latest = emailService.getAdminEmailOutbox()[0];
    assert.equal(latest.kind, 'WITHDRAW_OTP');
    const otpCode = latest.messagePreview.match(/OTP Code:\s*(\d{6})/)?.[1] ?? '';
    assert.equal(otpCode.length, 6);

    // Tampered amount must be rejected
    const badAmount = emailService.verifyWithdrawOtpChallenge({
      challengeToken: prompt.challengeToken,
      otpCode,
      userId: 'user-2',
      methodId: 'crypto-trc20',
      amount: 999,
      destinationAddress: 'T9zTestAddress1111111111111',
    });
    assert.equal(badAmount.ok, false);

    // Wrong user must be rejected
    const badUser = emailService.verifyWithdrawOtpChallenge({
      challengeToken: prompt.challengeToken,
      otpCode,
      userId: 'other-user',
      methodId: 'crypto-trc20',
      amount: 500,
      destinationAddress: 'T9zTestAddress1111111111111',
    });
    assert.equal(badUser.ok, false);

    // Exact match passes
    const verified = emailService.verifyWithdrawOtpChallenge({
      challengeToken: prompt.challengeToken,
      otpCode,
      userId: 'user-2',
      methodId: 'crypto-trc20',
      amount: 500,
      destinationAddress: 'T9zTestAddress1111111111111',
    });
    assert.deepEqual(verified, { ok: true });
  });

  it('records Deposit Complete, Pending Withdraw, and Complete Withdraw emails and skips guest', async () => {
    const skipped = await emailService.sendDepositCompleteEmail({
      email: 'guest@optiontrading.app',
      fullName: 'Guest',
      amount: 100,
      methodLabel: 'USDT',
      txHash: 'tx1',
      liveBalance: 100,
    });
    assert.equal(skipped, null);

    await emailService.sendDepositCompleteEmail({
      email: 'buyer@gmail.com',
      fullName: 'Buyer',
      amount: 500,
      methodLabel: 'Binance Pay',
      txHash: 'TX-500',
      liveBalance: 500,
    });
    await emailService.sendPendingWithdrawEmail({
      email: 'buyer@gmail.com',
      fullName: 'Buyer',
      amount: 200,
      methodLabel: 'Binance Pay',
      destinationAddress: 'PAY-12345',
      liveBalance: 300,
    });
    await emailService.sendCompleteWithdrawEmail({
      email: 'buyer@gmail.com',
      fullName: 'Buyer',
      amount: 200,
      methodLabel: 'Binance Pay',
      destinationAddress: 'PAY-12345',
    });

    const reloaded = emailService.reloadEmailOutboxFromDisk();
    assert.equal(reloaded[0].kind, 'COMPLETE_WITHDRAW');
    assert.ok(reloaded[0].messagePreview.includes('Complete Withdraw'));
    assert.equal(reloaded[1].kind, 'PENDING_WITHDRAW');
    assert.ok(reloaded[1].messagePreview.includes('Pending Withdraw'));
    assert.equal(reloaded[2].kind, 'DEPOSIT_COMPLETE');
    assert.ok(reloaded[2].messagePreview.includes('$500.00 deposit complete.'));
  });

  it('detects Gmail SMTP transport status accurately from env secrets', () => {
    assert.equal(emailService.getEmailTransportStatus().configured, false);
    process.env.GMAIL_USER = 'sender@gmail.com';
    process.env.GMAIL_APP_PASSWORD = '   ';
    assert.equal(emailService.getEmailTransportStatus().configured, false);
    process.env.GMAIL_APP_PASSWORD = 'abcd efgh ijkl mnop';
    const gmailStatus = emailService.getEmailTransportStatus();
    assert.equal(gmailStatus.configured, true);
    assert.equal(gmailStatus.provider, 'GMAIL_SMTP');
    assert.equal(gmailStatus.senderAddress, 'sender@gmail.com');
    delete process.env.GMAIL_USER;
    delete process.env.GMAIL_APP_PASSWORD;
  });
});
