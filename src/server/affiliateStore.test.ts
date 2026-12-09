import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  adminPromoteUserToPartner,
  adminUpdatePartner,
  attributeTraderSignup,
  createCampaignLink,
  enrollOrGetPartnerForUser,
  getAdminAffiliateOverview,
  getAffiliateCloudExport,
  getPartnerDashboardData,
  recordLiveTradeAffiliateSettlement,
  recordReferredTraderDeposit,
  requestPartnerPayout,
  restoreOrMergeCloudAffiliates,
  reviewAffiliatePayoutRequest,
  trackReferralClick,
  updateAffiliateProgramSettings,
} from './affiliateStore';

test('affiliate end-to-end lifecycle: partner join, click -> signup -> FTD tier promotion -> live trade commission -> payout review -> cloud restore', () => {
  const prevDir = process.env.OT_DATA_DIR;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-aff-test-'));
  process.env.OT_DATA_DIR = tmpDir;

  try {
    // 1. Parent partner enrolls
    const parentRes = enrollOrGetPartnerForUser({
      userId: 'user_parent',
      fullName: 'Parent Partner',
      email: 'parent@example.com',
      desiredCode: 'PARENT01',
    });
    assert.equal(parentRes.ok, true);
    if (!parentRes.ok) return;
    assert.equal(parentRes.partner.partnerCode, 'PARENT01');
    assert.equal(parentRes.partner.level, 1);

    // 2. Sub-affiliate enrolls under parent code
    const partnerRes = enrollOrGetPartnerForUser({
      userId: 'user_partner',
      fullName: 'Master Affiliate',
      email: 'affiliate@example.com',
      desiredCode: 'MASTER77',
      parentPartnerCode: 'PARENT01',
      commissionModel: 'HYBRID',
    });
    assert.equal(partnerRes.ok, true);
    if (!partnerRes.ok) return;
    assert.equal(partnerRes.partner.parentPartnerId, parentRes.partner.id);

    // 3. Partner creates a campaign link and tracks clicks
    const cmpRes = createCampaignLink(partnerRes.partner.id, {
      name: 'YouTube Review',
      slug: 'yt-review',
      target: 'DEMO',
    });
    assert.equal(cmpRes.ok, true);
    const clickRes = trackReferralClick('MASTER77', 'yt-review');
    assert.equal(clickRes.ok, true);

    // 4. Trader signs up via referral link (self-referral rejected)
    const selfAttr = attributeTraderSignup({
      userId: 'user_partner',
      fullName: 'Master Affiliate',
      email: 'affiliate@example.com',
      partnerCode: 'MASTER77',
    });
    assert.equal(selfAttr, null);

    const attr = attributeTraderSignup({
      userId: 'user_trader_1',
      fullName: 'Rafi Ahmed',
      email: 'rafi@example.com',
      partnerCode: 'MASTER77',
      campaignSlug: 'yt-review',
    });
    assert.ok(attr);
    assert.equal(attr.ftdTriggered, false);

    // 5. First deposit triggers FTD, repeat deposit does not double count FTD
    const dep1 = recordReferredTraderDeposit({ traderUserId: 'user_trader_1', amount: 150 });
    assert.equal(dep1.ftdTriggered, true);
    const dep2 = recordReferredTraderDeposit({ traderUserId: 'user_trader_1', amount: 50 });
    assert.equal(dep2.ftdTriggered, false);

    // Simulate 4 more FTD referrals so partner hits Level 2 (5 FTDs -> 55% RevShare / 2.5% Turnover)
    for (let i = 2; i <= 5; i++) {
      attributeTraderSignup({
        userId: `user_trader_${i}`,
        fullName: `Trader ${i}`,
        email: `trader${i}@example.com`,
        partnerCode: 'MASTER77',
      });
      recordReferredTraderDeposit({ traderUserId: `user_trader_${i}`, amount: 100 });
    }

    let dash = getPartnerDashboardData('user_partner');
    assert.equal(dash.partner?.ftdCount, 5);
    assert.equal(dash.partner?.level, 2);
    assert.equal(dash.rates?.revSharePercent, 55);
    assert.equal(dash.rates?.turnoverPercent, 2.5);

    // 6. Live trade loses $100 -> 55% RevShare ($55) + 2.5% Turnover ($2.50) = $57.50, parent gets 5% ($2.88)
    const tradeRes = recordLiveTradeAffiliateSettlement({
      traderUserId: 'user_trader_1',
      amount: 100,
      outcome: 'LOST',
      profitLoss: -100,
      pair: 'EUR/USD OTC',
    });
    assert.equal(tradeRes.credited, true);
    assert.equal(tradeRes.partnerDelta, 57.5);
    assert.equal(tradeRes.subAffiliateDelta, 2.88);

    dash = getPartnerDashboardData('user_partner');
    assert.equal(dash.earnings?.availableBalance, 57.5);

    const parentDash = getPartnerDashboardData('user_parent');
    assert.equal(parentDash.earnings?.availableBalance, 2.88);

    // 7. Request payout and admin reviews reject -> then request again and approve
    const payFailTooMuch = requestPartnerPayout({
      partnerId: partnerRes.partner.id,
      methodId: 'usdt_trc20',
      network: 'USDT TRC-20',
      destinationAddress: 'TAbcdef1234567890',
      amount: 100,
    });
    assert.equal(payFailTooMuch.ok, false);

    const pay1 = requestPartnerPayout({
      partnerId: partnerRes.partner.id,
      methodId: 'usdt_trc20',
      network: 'USDT TRC-20',
      destinationAddress: 'TAbcdef1234567890',
      amount: 30,
    });
    assert.equal(pay1.ok, true);
    if (!pay1.ok) return;

    dash = getPartnerDashboardData('user_partner');
    assert.equal(dash.earnings?.availableBalance, 27.5);

    const rejectRes = reviewAffiliatePayoutRequest(pay1.payout.id, 'REJECTED', 'Wrong wallet');
    assert.equal(rejectRes.ok, true);
    dash = getPartnerDashboardData('user_partner');
    assert.equal(dash.earnings?.availableBalance, 57.5);

    const pay2 = requestPartnerPayout({
      partnerId: partnerRes.partner.id,
      methodId: 'usdt_trc20',
      network: 'USDT TRC-20',
      destinationAddress: 'TAbcdef1234567890',
      amount: 40,
    });
    assert.equal(pay2.ok, true);
    if (!pay2.ok) return;
    const approveRes = reviewAffiliatePayoutRequest(pay2.payout.id, 'APPROVED', 'Paid tx123');
    assert.equal(approveRes.ok, true);

    dash = getPartnerDashboardData('user_partner');
    assert.equal(dash.partner?.totalWithdrawn, 40);
    assert.equal(dash.earnings?.availableBalance, 17.5);

    // 8. Admin updates settings, custom overrides, promotes trader, and exports cloud snapshot
    const updatedSettings = updateAffiliateProgramSettings({ minPayout: 25, subAffiliatePercent: 8 });
    assert.equal(updatedSettings.minPayout, 25);
    assert.equal(updatedSettings.subAffiliatePercent, 8);

    const adminPatch = adminUpdatePartner(partnerRes.partner.id, {
      customRevSharePercent: 72,
      manualAdjustmentDelta: 10,
      adjustmentNote: 'VIP Bonus',
    });
    assert.equal(adminPatch.ok, true);

    const promo = adminPromoteUserToPartner({
      userId: 'user_promoted',
      fullName: 'Promoted Trader',
      email: 'promoted@example.com',
      partnerCode: 'VIP88',
      level: 4,
    });
    assert.equal(promo.ok, true);
    if (promo.ok) {
      assert.equal(promo.partner.level, 4);
    }

    const overview = getAdminAffiliateOverview();
    assert.equal(overview.summary.totalPartners, 3);
    assert.equal(overview.summary.totalFtds, 5);

    // 9. Cloud export -> fresh directory -> restore
    const snapshot = getAffiliateCloudExport();
    const tmpDir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-aff-restore-'));
    process.env.OT_DATA_DIR = tmpDir2;
    const restored = restoreOrMergeCloudAffiliates({
      programSettings: snapshot.programSettings,
      partners: snapshot.partners,
      payouts: snapshot.payouts,
      attributions: snapshot.attributions,
      forceReplace: true,
    });
    assert.equal(restored.restoredPartners, 3);
    assert.equal(restored.restoredPayouts, 2);
    assert.equal(restored.restoredAttributions, 5);
    fs.rmSync(tmpDir2, { recursive: true, force: true });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (prevDir !== undefined) {
      process.env.OT_DATA_DIR = prevDir;
    } else {
      delete process.env.OT_DATA_DIR;
    }
  }
});
