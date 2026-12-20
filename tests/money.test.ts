import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PROMOS, applyBps, fmt, packRefillConflicts, packSlotOf, priceCart, promoFor, subUnitCents,
  type PriceLine,
} from '../src/lib/money';

const pack = (id: string, listCents: number, quantity = 1, subscription = false, contents?: string[]): PriceLine => ({
  id, name: id, listCents, quantity, subscription, frequency: '30', packSlot: packSlotOf(id) ?? undefined, contents,
});
const AM = () => pack('keel-am-p4', 3000, 1, false, ['p4']);
const MID = () => pack('keel-midday-p6', 2800, 1, false, ['p6']);
const PM = () => pack('keel-pm-p2', 2500, 1, false, ['p2']);

test('applyBps rounds half-up once, in integer cents', () => {
  assert.equal(applyBps(8300, 825), 685);   // 684.75 → 685
  assert.equal(applyBps(7850, 825), 648);   // 647.625 → 648
  assert.equal(applyBps(8320, 825), 686);   // 686.4 → 686
  assert.equal(applyBps(10400, 825), 858);
  assert.equal(applyBps(0, 825), 0);
});

test('auto-delivery unit prices are 15% off the list price', () => {
  assert.equal(subUnitCents(3000), 2550);
  assert.equal(subUnitCents(2800), 2380);
  assert.equal(subUnitCents(2500), 2125);
  assert.equal(subUnitCents(0), 0);
});

test('case a — one of each pack: $83.00 + $9.99 shipping + $6.85 tax = $99.84', () => {
  const bd = priceCart([AM(), MID(), PM()]);
  assert.equal(bd.subtotal, 8300);
  assert.equal(bd.freeShipping, false);
  assert.equal(bd.shipping, 999);
  assert.equal(bd.tax, 685);
  assert.equal(bd.total, 9984);
  assert.equal(bd.itemsCount, 3);
});

test('case b — AM on 15% auto-delivery: $78.50 + $9.99 + $6.48 = $94.97', () => {
  const bd = priceCart([pack('keel-am-p4', 3000, 1, true, ['p4']), MID(), PM()]);
  assert.equal(bd.subtotal, 7850);
  assert.equal(bd.subscriptionSavings, 450);
  assert.equal(bd.shipping, 999);
  assert.equal(bd.tax, 648);
  assert.equal(bd.total, 9497);
});

test('case c — two AM on auto-delivery + Midday + PM: $104.00, free shipping, $8.58 tax = $112.58', () => {
  const bd = priceCart([pack('keel-am-p4', 3000, 2, true, ['p4']), MID(), PM()]);
  assert.equal(bd.subtotal, 10400);
  assert.equal(bd.freeShipping, true);
  assert.equal(bd.shipping, 0);
  assert.equal(bd.tax, 858);
  assert.equal(bd.total, 11258);
  assert.equal(bd.itemsCount, 4);
});

test('case d — same cart with LONGEVITY20: free shipping stays (eligibility is pre-promo), $90.06 total', () => {
  const bd = priceCart([pack('keel-am-p4', 3000, 2, true, ['p4']), MID(), PM()], promoFor('longevity20'));
  assert.equal(bd.promo?.code, 'LONGEVITY20');
  assert.equal(bd.promoDiscount, 2080);
  assert.equal(bd.taxable, 8320);
  assert.equal(bd.freeShipping, true);
  assert.equal(bd.tax, 686);
  assert.equal(bd.total, 9006);
});

test('FREESHIP waives shipping below the threshold and takes 5% off first', () => {
  const bd = priceCart([AM(), MID(), PM()], PROMOS.FREESHIP);
  assert.equal(bd.promoDiscount, 415);
  assert.equal(bd.taxable, 7885);
  assert.equal(bd.tax, 651);
  assert.equal(bd.freeShipping, true);
  assert.equal(bd.total, 7885 + 651);
});

test('unknown promo codes are rejected, not silently applied', () => {
  assert.equal(promoFor('SAVE90'), null);
  const bd = priceCart([AM()], promoFor('SAVE90'));
  assert.equal(bd.promo, null);
  assert.equal(bd.promoDiscount, 0);
});

test('loyalty: 100 points = $5, whole blocks only, never more than half the order', () => {
  const base = [AM(), MID(), PM()];
  const none = priceCart(base, null, { redeem: true, pointsBalance: 99 });
  assert.equal(none.loyaltyDiscount, 0);
  const some = priceCart(base, null, { redeem: true, pointsBalance: 320 });
  assert.equal(some.loyaltyDiscount, 1500);
  assert.equal(some.total, 9984 - 1500);
  const capped = priceCart(base, null, { redeem: true, pointsBalance: 100000 });
  assert.equal(capped.loyaltyDiscount, 4992);   // half of $99.84, rounded half-up
  const notRedeeming = priceCart(base, null, { redeem: false, pointsBalance: 320 });
  assert.equal(notRedeeming.loyaltyDiscount, 0);
});

test('an empty cart costs nothing and never shows a shipping charge', () => {
  const bd = priceCart([]);
  assert.equal(bd.total, 0);
  assert.equal(bd.shipping, 0);
  assert.equal(bd.freeShipping, true);
});

test('quantities and negative or fractional inputs are normalised before pricing', () => {
  const bd = priceCart([pack('p6', 2800.4, 2.6)]);
  assert.equal(bd.lines[0].listCents, 2800);
  assert.equal(bd.lines[0].quantity, 3);
  assert.equal(bd.subtotal, 8400);
  const bad = priceCart([pack('x', -500, 1)]);
  assert.equal(bad.subtotal, 0);
});

test('fmt always shows two decimals without float artefacts', () => {
  assert.equal(fmt(9984), '$99.84');
  assert.equal(fmt(5), '$0.05');
  assert.equal(fmt(9006), '$90.06');
  assert.equal(fmt(-1500), '-$15.00');
});

test('a pack plus a separate refill of the same product is flagged once per pair', () => {
  const conflicts = packRefillConflicts([pack('keel-midday-p6', 2800, 1, false, ['p6']), pack('p6', 2800, 1), PM()]);
  assert.deepEqual(conflicts, [{ packId: 'keel-midday-p6', packName: 'keel-midday-p6', refillId: 'p6', refillName: 'p6' }]);
  assert.deepEqual(packRefillConflicts([AM(), pack('p6', 2800, 1)]), []);
});
