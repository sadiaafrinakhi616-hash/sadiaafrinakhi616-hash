# Security Specification — Cloud Payment Methods, Config, & KYC Persistence

## 1. Data Invariants
1. `/paymentMethods/{methodId}` documents must strictly contain only non-PII public payment channel metadata (`isPublicCatalog == true`), with `id == methodId`, `address` length 4–180, `minAmount` between 1 and 10,000, and `updatedByUid == request.auth.uid`.
2. `/kycRegistry/{emailHash}` is keyed strictly by a 64-character lowercase hexadecimal SHA-256 digest of the canonical email (`^[a-f0-9]{64}$`) and contains zero raw PII (`email`, `fullName`, `phone`, `dateOfBirth`), allowing exact-hash `get` lookups without allowing public `list` enumeration.
3. `/adminUsers/{userId}` stores trader account recovery metadata (`ledgerUpdatedAt`, `depositedMethodIds`) and is strictly isolated under `isAdmin()` for both `read` (`get`/`list`) and `write` (`create`/`update`).
4. `/adminWalletRequests/{requestId}` stores deposit and withdrawal request backups (`DEPOSIT` / `WITHDRAWAL`) and is strictly isolated under `isAdmin()` for both `read` (`get`/`list`) and `write` (`create`/`update`), keeping `id`, `requestKind`, `userId`, `userEmail`, `requestCreatedAt`, and `createdAt` immutable.
5. `/adminNotifications/{notifId}` stores public platform broadcast alerts (`isPublicNotification == true`) readable by all trading clients and writable/deletable only by verified admins.
6. `/bonusCodes/{codeId}` stores non-PII deposit bonus promo configurations (`isPublicPromo == true`, `bonusPercent` 1–500, `minDeposit` >= 1) writable/updatable/deletable only by verified admins, keeping `id`, `codeCreatedAt`, and `createdAt` immutable.
7. `/affiliateProgramConfig/settings` stores non-PII affiliate tier/payout configuration (`isPublicCatalog == true`, `minPayout` 1–10000, `subAffiliatePercent` 0–50) readable by `get` on `'settings'` (`list: false`) and writable only by verified admins.
8. `/adminAffiliates/{partnerId}`, `/adminAffiliatePayouts/{payoutId}`, and `/adminAffiliateAttributions/{traderId}` store affiliate partner, payout, and referral backups strictly restricted under `isAdmin()` for both `read` (`get`/`list`) and `write` (`create`/`update`), keeping immutable IDs, emails, and creation timestamps locked.
9. Only a verified administrator (`request.auth.token.email_verified == true` and matching bootstrapped owner email or `/admins/{uid}`) may create/update `/paymentMethods/{methodId}`, `/platformConfig/settings`, `/kycRegistry/{emailHash}`, `/adminUsers/{userId}`, `/adminWalletRequests/{requestId}`, `/adminNotifications/{notifId}`, `/bonusCodes/{codeId}`, `/affiliateProgramConfig/{configId}`, `/adminAffiliates/{partnerId}`, `/adminAffiliatePayouts/{payoutId}`, or `/adminAffiliateAttributions/{traderId}`.
10. `createdAt`, `id`, `email`, and `emailHash` are immutable after document creation; `createdAt` (on create) and `updatedAt` (on create/update) must equal `request.time`.
11. Built-in `TRC20` and `BEP20` payment methods cannot be deleted via Firestore (`existing().kind == 'CUSTOM'`).
12. `/admins/{uid}` is read-only for the matching admin UID and non-writable from client SDKs to block self-privilege escalation.
13. `/platformConfig/{configId}` and `/affiliateProgramConfig/{configId}` only permit `get` on `configId == 'settings'` and forbid `list` queries.
14. `/userAccounts/{uid}` stores private per-user wallet state (`demoBalance`, `liveBalance`, `activeMode`, `ledgerUpdatedAt`, `depositedMethodIds`) readable and writable strictly by `request.auth.uid == uid` (with `get` and `list` permitted for verified admins) while locking `uid`, `email`, and `createdAt` immutable.

## 2. "Dirty Dozen" Adversarial Payloads (Must All Fail with `PERMISSION_DENIED`)
1. **Unauthenticated Create**: Creating `/paymentMethods/trc20` or `/kycRegistry/<hash>` while `request.auth == null`.
2. **Non-Admin Signed-In User**: Writing `/paymentMethods/trc20`, `/kycRegistry/<hash>`, or reading `/adminUsers/{uid}` or another user's `/userAccounts/{otherUid}` with `email_verified: true` and `email: "attacker@example.com"`.
3. **Unverified Admin Email Spoof**: Writing `/paymentMethods/trc20` or `/kycRegistry/<hash>` with `email: "shifatfx86@gmail.com"` and `email_verified: false`.
4. **Shadow Ghost Field Injection**: Admin creating `/paymentMethods/pm-1` or `/adminUsers/u1` with an extra `role: "superadmin"` or `isAdmin: true` key.
5. **Identity Spoofing on Audit UID**: Admin creating `/paymentMethods/pm-1` with `updatedByUid: "another-uid"`.
6. **Temporal Tampering**: Admin writing `/paymentMethods/pm-1` with a forged past/future client timestamp instead of `request.time`.
7. **Immutable `createdAt` / `emailHash` Overwrite**: Admin updating `/paymentMethods/trc20` or `/kycRegistry/<hash>` while altering `createdAt` or `emailHash`.
8. **Path ID Poisoning**: Creating `/paymentMethods/invalid id with spaces` or `/kycRegistry/not-a-sha256-hash`.
9. **Resource Exhaustion / 1MB String**: Setting `address` or `label` to >180 / >60 characters or negative `minAmount: -500` or `demoBalance: -10`.
10. **Blanket List Without Catalog Predicate**: Public user listing `/kycRegistry`, `/adminUsers`, `/platformConfig`, or querying `paymentMethods` without `where('isPublicCatalog', '==', true)`.
11. **Privilege Escalation on `/admins/{uid}`**: Signed-in user attempting to create `/admins/{theirUid}` to become admin.
12. **Protected Channel Deletion**: Admin attempting to delete `/paymentMethods/trc20` (`kind == 'TRC20'`) or `/kycRegistry/<hash>`.
