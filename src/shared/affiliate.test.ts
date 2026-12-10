import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAffiliateReferralUrl,
  buildSubAffiliateInviteUrl,
  calculateLiveTradeAffiliateCommission,
  calculatePartnerEarningsSummary,
  extractReferralParamsFromLocation,
  getAffiliateTierForFtds,
  getEffectivePartnerRates,
  isValidPartnerCode,
  maskTraderEmail,
  normalizeCampaignSlug,
  normalizePartnerCode,
} from './affiliate.ts';

test('affiliate tier ladder scales from Level 1 (50%) to Level 7 (80%)', () => {
  assert.deepEqual(
    {
      l1: getAffiliateTierForFtds(0).revSharePercent,
      l2: getAffiliateTierForFtds(5).revSharePercent,
      l3: getAffiliateTierForFtds(15).revSharePercent,
      l4: getAffiliateTierForFtds(35).revSharePercent,
      l5: getAffiliateTierForFtds(75).revSharePercent,
      l6: getAffiliateTierForFtds(150).revSharePercent,
      l7: getAffiliateTierForFtds(300).revSharePercent,
    },
    { l1: 50, l2: 55, l3: 60, l4: 65, l5: 70, l6: 75, l7: 80 }
  );
  assert.equal(getAffiliateTierForFtds(300).turnoverPercent, 5.0);
  assert.equal(getAffiliateTierForFtds(0).turnoverPercent, 2.0);
});

test('effective partner rates respect commission model and admin custom overrides', () => {
  const revOnly = getEffectivePartnerRates({
    level: 3,
    commissionModel: 'REVSHARE',
    customRevSharePercent: 72,
    customTurnoverPercent: 4,
  });
  assert.equal(revOnly.revSharePercent, 72);
  assert.equal(revOnly.turnoverPercent, 0);

  const hybrid = getEffectivePartnerRates({
    level: 2,
    commissionModel: 'HYBRID',
    customRevSharePercent: null,
    customTurnoverPercent: null,
  });
  assert.equal(hybrid.revSharePercent, 55);
  assert.equal(hybrid.turnoverPercent, 2.5);
});

test('live trade commission calculates RevShare, Turnover, and 5% Sub-Affiliate split', () => {
  // Referred trader loses $100 -> broker gains $100 -> 60% RevShare = +$60, 3% Turnover = +$3 -> +$63 total, 5% sub = +$3.15
  const lossResult = calculateLiveTradeAffiliateCommission({
    amount: 100,
    outcome: 'LOST',
    profitLoss: -100,
    commissionModel: 'HYBRID',
    revSharePercent: 60,
    turnoverPercent: 3,
    subAffiliatePercent: 5,
    hasParentPartner: true,
  });
  assert.equal(lossResult.revShareDelta, 60);
  assert.equal(lossResult.turnoverDelta, 3);
  assert.equal(lossResult.totalPartnerDelta, 63);
  assert.equal(lossResult.subAffiliateDelta, 3.15);

  // Referred trader wins $100 with $92 profit -> RevShare decreases by $55.20, Turnover earns +$3
  const winResult = calculateLiveTradeAffiliateCommission({
    amount: 100,
    outcome: 'WON',
    profitLoss: 92,
    commissionModel: 'HYBRID',
    revSharePercent: 60,
    turnoverPercent: 3,
    subAffiliatePercent: 5,
    hasParentPartner: true,
  });
  assert.equal(winResult.revShareDelta, -55.2);
  assert.equal(winResult.turnoverDelta, 3);
  assert.equal(winResult.totalPartnerDelta, -52.2);
  assert.equal(winResult.subAffiliateDelta, 0);
});

test('available balance floors at 0 and subtracts pending & paid withdrawals', () => {
  const positive = calculatePartnerEarningsSummary({
    revShareEarned: 120,
    turnoverEarned: 18,
    subAffiliateEarned: 12,
    manualAdjustment: 10,
    totalWithdrawn: 50,
    pendingWithdrawal: 25,
  });
  assert.equal(positive.grossCommission, 160);
  assert.equal(positive.availableBalance, 85);

  const negativeNet = calculatePartnerEarningsSummary({
    revShareEarned: -40,
    turnoverEarned: 5,
    subAffiliateEarned: 0,
    manualAdjustment: 0,
    totalWithdrawn: 0,
    pendingWithdrawal: 0,
  });
  assert.equal(negativeNet.grossCommission, 0);
  assert.equal(negativeNet.availableBalance, 0);
});

test('code normalization, URL builders, and email masking sanitize safely', () => {
  assert.equal(normalizePartnerCode('  vip_king!@# 2026 '), 'VIP_KING2026');
  assert.equal(isValidPartnerCode('VIP_KING2026'), true);
  assert.equal(isValidPartnerCode('AB'), false);
  assert.equal(normalizeCampaignSlug('YouTube Short #1!'), 'youtube-short-1');

  const url = buildAffiliateReferralUrl({
    origin: 'https://broker.example.com/',
    partnerCode: 'alex77',
    target: 'REGISTER',
    campaignSlug: 'yt campaign',
    promoCode: 'vip50',
  });
  assert.equal(
    url,
    'https://broker.example.com/?ref=ALEX77&cmp=yt-campaign&mode=signup&promo=VIP50'
  );

  assert.equal(
    buildSubAffiliateInviteUrl('https://broker.example.com/', 'alex77'),
    'https://broker.example.com/affiliate?sub=ALEX77'
  );
  assert.equal(maskTraderEmail('john.doe@gmail.com'), 'jo***@gmail.com');
});

test('extractReferralParamsFromLocation supports /r/:code SPA paths and ?ref= query params', () => {
  assert.deepEqual(extractReferralParamsFromLocation('/r/vip_alex', '?cmp=yt1&sub=boss9'), {
    partnerCode: 'VIP_ALEX',
    campaignSlug: 'yt1',
    subAffiliateCode: 'BOSS9',
  });
  assert.deepEqual(extractReferralParamsFromLocation('/', '?ref=king88&cmp=tele'), {
    partnerCode: 'KING88',
    campaignSlug: 'tele',
    subAffiliateCode: '',
  });
});
