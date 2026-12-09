import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCompleteWithdrawEmailContent,
  buildDepositCompleteEmailContent,
  buildLoginOtpEmailContent,
  buildPendingWithdrawEmailContent,
  buildWithdrawOtpEmailContent,
  escapeEmailHtml,
  formatEmailDollarAmount,
  isValidOtpCodeFormat,
  maskEmailAddress,
  normalizeOtpInput,
} from './emailAlerts.ts';

describe('emailAlerts pure helpers & templates', () => {
  it('normalizes and validates 6-digit OTP inputs', () => {
    assert.equal(normalizeOtpInput(' 12-34 5678 '), '123456');
    assert.equal(isValidOtpCodeFormat('123456'), true);
    assert.equal(isValidOtpCodeFormat('12-34-56'), true);
    assert.equal(isValidOtpCodeFormat('12345'), false);
    assert.equal(isValidOtpCodeFormat('abcdef'), false);
  });

  it('masks Gmail addresses safely for client prompts', () => {
    assert.equal(maskEmailAddress('trader123@gmail.com'), 'tr***3@gmail.com');
    assert.equal(maskEmailAddress('ab@gmail.com'), 'a***@gmail.com');
  });

  it('formats dollar amounts cleanly for deposit and withdraw emails', () => {
    assert.equal(formatEmailDollarAmount(500), '$500.00');
    assert.equal(formatEmailDollarAmount(1250.5), '$1,250.50');
  });

  it('escapes untrusted HTML characters in email templates', () => {
    const escaped = escapeEmailHtml('<script>alert("xss")</script>');
    assert.equal(escaped.includes('<script>'), false);
    assert.ok(escaped.includes('&lt;script&gt;'));
  });

  it('builds Login & Withdraw OTP emails with 6-digit code', () => {
    const loginMail = buildLoginOtpEmailContent({
      fullName: 'Ariyan',
      email: 'ariyan@gmail.com',
      otpCode: '482913',
    });
    assert.equal(loginMail.subject, 'Login Verification Code - Option Trading');
    assert.ok(loginMail.text.includes('OTP Code: 482913'));
    assert.ok(loginMail.html.includes('482913'));

    const wdOtpMail = buildWithdrawOtpEmailContent({
      fullName: 'Ariyan',
      amount: 250,
      methodLabel: 'USDT (TRC20)',
      destinationAddress: 'T123456789ABCDEF',
      otpCode: '918273',
    });
    assert.ok(wdOtpMail.subject.includes('$250.00'));
    assert.ok(wdOtpMail.text.includes('$250.00'));
    assert.ok(wdOtpMail.text.includes('OTP Code: 918273'));
    assert.ok(wdOtpMail.html.includes('918273'));
  });

  it('builds exact Deposit Complete, Pending Withdraw, and Complete Withdraw notifications', () => {
    const dep = buildDepositCompleteEmailContent({
      fullName: 'Ariyan',
      amount: 500,
      methodLabel: 'Binance Pay',
      txHash: 'TX-99887766',
      liveBalance: 500,
    });
    assert.ok(dep.subject.includes('$500.00 Deposit Complete'));
    assert.ok(dep.text.includes('$500.00 deposit complete.'));
    assert.ok(dep.html.includes('$500.00 deposit complete.'));

    const pending = buildPendingWithdrawEmailContent({
      fullName: '<Admin>',
      amount: 120,
      methodLabel: 'bKash',
      destinationAddress: '01711112222',
      liveBalance: 380,
    });
    assert.ok(pending.subject.includes('Pending Withdraw'));
    assert.ok(pending.text.includes('Pending Withdraw'));
    assert.equal(pending.html.includes('<Admin>'), false);
    assert.ok(pending.html.includes('&lt;Admin&gt;'));

    const complete = buildCompleteWithdrawEmailContent({
      fullName: 'Ariyan',
      amount: 120,
      methodLabel: 'bKash',
      destinationAddress: '01711112222',
    });
    assert.ok(complete.subject.includes('Complete Withdraw'));
    assert.ok(complete.text.includes('Complete Withdraw'));
    assert.ok(complete.html.includes('Complete Withdraw'));
  });
});
