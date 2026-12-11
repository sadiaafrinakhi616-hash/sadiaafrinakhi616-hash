export type EmailAlertKind =
  | 'LOGIN_OTP'
  | 'WITHDRAW_OTP'
  | 'DEPOSIT_COMPLETE'
  | 'PENDING_WITHDRAW'
  | 'COMPLETE_WITHDRAW';

export type EmailDeliveryMode = 'SENT' | 'PREVIEW_ONLY' | 'FAILED';

export type EmailTransportProvider = 'GMAIL_SMTP' | 'CUSTOM_SMTP' | 'RESEND' | 'NONE';

export interface EmailOutboxEntry {
  id: string;
  kind: EmailAlertKind;
  to: string;
  subject: string;
  messagePreview: string;
  deliveryMode: EmailDeliveryMode;
  provider: EmailTransportProvider;
  errorMessage?: string;
  createdAt: number;
}

export interface EmailTransportStatus {
  configured: boolean;
  provider: EmailTransportProvider;
  senderAddress: string | null;
}

export interface OtpChallengePrompt {
  challengeToken: string;
  maskedEmail: string;
  expiresInSeconds: number;
  resendCooldownSeconds: number;
  deliveryMode: EmailDeliveryMode;
  provider: EmailTransportProvider;
  emailError?: string;
}

export interface OtpSecuritySettings {
  loginOtpEnabled: boolean;
  withdrawOtpEnabled: boolean;
}

export const DEFAULT_OTP_SECURITY_SETTINGS: OtpSecuritySettings = {
  loginOtpEnabled: false,
  withdrawOtpEnabled: false,
};

export type LoginSubmitResult =
  | { otpRequired: true; prompt: OtpChallengePrompt }
  | { otpRequired: false };

export function maskEmailAddress(email: string): string {
  const trimmed = email.trim();
  const atIdx = trimmed.indexOf('@');
  if (atIdx <= 0) return '***';
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx + 1);
  if (local.length <= 2) {
    return `${local[0] ?? '*'}***@${domain}`;
  }
  return `${local.slice(0, 2)}***${local.slice(-1)}@${domain}`;
}

export function normalizeOtpInput(raw: unknown): string {
  if (typeof raw !== 'string' && typeof raw !== 'number') return '';
  return String(raw).replace(/\D+/g, '').slice(0, 6);
}

export function isValidOtpCodeFormat(raw: unknown): boolean {
  return /^\d{6}$/.test(normalizeOtpInput(raw));
}

export function formatEmailDollarAmount(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount * 100) / 100) : 0;
  return `$${safe.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function escapeEmailHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapCleanEmailHtml(params: {
  title: string;
  bodyHtml: string;
  footerNote: string;
}): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeEmailHtml(params.title)}</title>
</head>
<body style="margin:0;padding:24px;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;line-height:1.6;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:10px;">
    <tr>
      <td style="padding:24px 28px;border-bottom:1px solid #e2e8f0;">
        <div style="font-size:18px;font-weight:700;color:#0f172a;">Option Trading</div>
        <div style="font-size:13px;color:#475569;margin-top:2px;">${escapeEmailHtml(params.title)}</div>
      </td>
    </tr>
    <tr>
      <td style="padding:24px 28px;font-size:15px;color:#1e293b;">
        ${params.bodyHtml}
      </td>
    </tr>
    <tr>
      <td style="padding:16px 28px;background-color:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;border-bottom-left-radius:10px;border-bottom-right-radius:10px;">
        ${escapeEmailHtml(params.footerNote)}
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildLoginOtpEmailContent(params: {
  fullName: string;
  email: string;
  otpCode: string;
}): { subject: string; text: string; html: string } {
  const name = params.fullName.trim() || 'Trader';
  const subject = 'Login Verification Code - Option Trading';
  const text = [
    `Hello ${name},`,
    '',
    `Use this 6-digit OTP verification code to log in to your Option Trading account (${params.email}):`,
    '',
    `OTP Code: ${params.otpCode}`,
    '',
    'This code expires in 5 minutes. If you did not try to sign in, you can safely ignore this email.',
  ].join('\n');

  const html = wrapCleanEmailHtml({
    title: 'Account Login Verification',
    bodyHtml: `
      <p style="margin:0 0 14px;">Hello ${escapeEmailHtml(name)},</p>
      <p style="margin:0 0 16px;">Enter the 6-digit verification code below to complete your sign-in for <strong>${escapeEmailHtml(params.email)}</strong>:</p>
      <div style="margin:18px 0;padding:14px 20px;background-color:#f1f5f9;border:1px solid #cbd5e1;border-radius:8px;display:inline-block;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:26px;font-weight:700;letter-spacing:6px;color:#0f172a;">
        ${escapeEmailHtml(params.otpCode)}
      </div>
      <p style="margin:14px 0 0;font-size:13px;color:#475569;">This verification code is valid for 5 minutes. Never share this code with anyone.</p>
    `.trim(),
    footerNote: `You received this security email because a sign-in was requested for ${params.email} on Option Trading.`,
  });

  return { subject, text, html };
}

export function buildWithdrawOtpEmailContent(params: {
  fullName: string;
  amount: number;
  methodLabel: string;
  destinationAddress: string;
  otpCode: string;
}): { subject: string; text: string; html: string } {
  const name = params.fullName.trim() || 'Trader';
  const amountText = formatEmailDollarAmount(params.amount);
  const subject = `Withdrawal Verification Code (${amountText}) - Option Trading`;
  const text = [
    `Hello ${name},`,
    '',
    'Use this 6-digit OTP verification code to confirm your withdrawal request:',
    '',
    `OTP Code: ${params.otpCode}`,
    `Amount: ${amountText}`,
    `Method: ${params.methodLabel}`,
    `Destination: ${params.destinationAddress}`,
    '',
    'This code expires in 5 minutes. Do not share this code with anyone.',
  ].join('\n');

  const html = wrapCleanEmailHtml({
    title: 'Withdrawal Security Verification',
    bodyHtml: `
      <p style="margin:0 0 14px;">Hello ${escapeEmailHtml(name)},</p>
      <p style="margin:0 0 14px;">Enter the 6-digit verification code below to authorize your withdrawal request:</p>
      <div style="margin:16px 0;padding:14px 20px;background-color:#f1f5f9;border:1px solid #cbd5e1;border-radius:8px;display:inline-block;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:26px;font-weight:700;letter-spacing:6px;color:#0f172a;">
        ${escapeEmailHtml(params.otpCode)}
      </div>
      <div style="margin-top:14px;padding:12px 16px;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:13px;color:#334155;">
        <div><strong>Amount:</strong> ${escapeEmailHtml(amountText)}</div>
        <div><strong>Method:</strong> ${escapeEmailHtml(params.methodLabel)}</div>
        <div><strong>Destination:</strong> ${escapeEmailHtml(params.destinationAddress)}</div>
      </div>
      <p style="margin:14px 0 0;font-size:13px;color:#475569;">This verification code expires in 5 minutes.</p>
    `.trim(),
    footerNote: 'You received this security confirmation because a withdrawal request was initiated from your Option Trading account.',
  });

  return { subject, text, html };
}

export function buildDepositCompleteEmailContent(params: {
  fullName: string;
  amount: number;
  methodLabel: string;
  txHash: string;
  liveBalance: number;
}): { subject: string; text: string; html: string } {
  const name = params.fullName.trim() || 'Trader';
  const amountText = formatEmailDollarAmount(params.amount);
  const balanceText = formatEmailDollarAmount(params.liveBalance);
  const subject = `${amountText} Deposit Complete - Option Trading`;
  const text = [
    `Hello ${name},`,
    '',
    `${amountText} deposit complete.`,
    '',
    `Your deposit of ${amountText} via ${params.methodLabel} has been verified and credited to your Live Account.`,
    `Transaction Reference: ${params.txHash}`,
    `Updated Live Balance: ${balanceText}`,
  ].join('\n');

  const html = wrapCleanEmailHtml({
    title: `${amountText} Deposit Complete`,
    bodyHtml: `
      <p style="margin:0 0 14px;">Hello ${escapeEmailHtml(name)},</p>
      <p style="margin:0 0 14px;"><strong>${escapeEmailHtml(amountText)} deposit complete.</strong> Your funds have been verified and credited to your Live Account.</p>
      <div style="padding:14px 16px;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:13px;color:#334155;">
        <div><strong>Amount Credited:</strong> ${escapeEmailHtml(amountText)}</div>
        <div><strong>Payment Method:</strong> ${escapeEmailHtml(params.methodLabel)}</div>
        <div><strong>Transaction ID:</strong> ${escapeEmailHtml(params.txHash)}</div>
        <div><strong>New Live Balance:</strong> ${escapeEmailHtml(balanceText)}</div>
      </div>
    `.trim(),
    footerNote: 'Account transaction notification from Option Trading.',
  });

  return { subject, text, html };
}

export function buildPendingWithdrawEmailContent(params: {
  fullName: string;
  amount: number;
  methodLabel: string;
  destinationAddress: string;
  liveBalance: number;
}): { subject: string; text: string; html: string } {
  const name = params.fullName.trim() || 'Trader';
  const amountText = formatEmailDollarAmount(params.amount);
  const balanceText = formatEmailDollarAmount(params.liveBalance);
  const subject = `Pending Withdraw (${amountText}) - Option Trading`;
  const text = [
    `Hello ${name},`,
    '',
    'Pending Withdraw',
    '',
    `Your withdrawal request of ${amountText} via ${params.methodLabel} is currently pending admin approval.`,
    `Destination: ${params.destinationAddress}`,
    `Remaining Live Balance: ${balanceText}`,
    '',
    'You will receive another email once the payout is marked Complete Withdraw.',
  ].join('\n');

  const html = wrapCleanEmailHtml({
    title: 'Pending Withdraw',
    bodyHtml: `
      <p style="margin:0 0 14px;">Hello ${escapeEmailHtml(name)},</p>
      <p style="margin:0 0 14px;">Your withdrawal request is currently marked as <strong>Pending Withdraw</strong> and awaiting processing.</p>
      <div style="padding:14px 16px;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:13px;color:#334155;">
        <div><strong>Status:</strong> Pending Withdraw</div>
        <div><strong>Amount:</strong> ${escapeEmailHtml(amountText)}</div>
        <div><strong>Method:</strong> ${escapeEmailHtml(params.methodLabel)}</div>
        <div><strong>Destination:</strong> ${escapeEmailHtml(params.destinationAddress)}</div>
        <div><strong>Remaining Live Balance:</strong> ${escapeEmailHtml(balanceText)}</div>
      </div>
    `.trim(),
    footerNote: 'Account withdrawal status update from Option Trading.',
  });

  return { subject, text, html };
}

export function buildCompleteWithdrawEmailContent(params: {
  fullName: string;
  amount: number;
  methodLabel: string;
  destinationAddress: string;
}): { subject: string; text: string; html: string } {
  const name = params.fullName.trim() || 'Trader';
  const amountText = formatEmailDollarAmount(params.amount);
  const subject = `Complete Withdraw (${amountText}) - Option Trading`;
  const text = [
    `Hello ${name},`,
    '',
    'Complete Withdraw',
    '',
    `Your withdrawal of ${amountText} via ${params.methodLabel} to ${params.destinationAddress} has been completed and approved.`,
  ].join('\n');

  const html = wrapCleanEmailHtml({
    title: 'Complete Withdraw',
    bodyHtml: `
      <p style="margin:0 0 14px;">Hello ${escapeEmailHtml(name)},</p>
      <p style="margin:0 0 14px;">Your withdrawal request is now marked as <strong>Complete Withdraw</strong>.</p>
      <div style="padding:14px 16px;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:13px;color:#334155;">
        <div><strong>Status:</strong> Complete Withdraw</div>
        <div><strong>Amount Sent:</strong> ${escapeEmailHtml(amountText)}</div>
        <div><strong>Method:</strong> ${escapeEmailHtml(params.methodLabel)}</div>
        <div><strong>Destination:</strong> ${escapeEmailHtml(params.destinationAddress)}</div>
      </div>
    `.trim(),
    footerNote: 'Account withdrawal completion notification from Option Trading.',
  });

  return { subject, text, html };
}
