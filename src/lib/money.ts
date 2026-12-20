/**
 * The one place prices are calculated. Every amount is an integer number of cents
 * and each money line is rounded half-up exactly once, so the card, the voice
 * answer, the cart, the checkout and the receipt always show the same numbers.
 *
 * Sample store policy for the fictional demo:
 *   - auto-delivery takes 15% off the unit price,
 *   - shipping is $9.99 once the eligible subtotal (after the auto-delivery
 *     discount, before any promo) reaches $99,
 *   - 8.25% sample tax applies to discounted merchandise only,
 *   - promo codes come from the fixed list below; the demo never charges anyone.
 */

export type Cadence = '30' | '45' | '60' | '90';
export type PackSlot = 'AM' | 'Midday' | 'PM';

export type PriceLine = {
  id: string;
  name: string;
  listCents: number;
  quantity: number;
  subscription: boolean;
  frequency?: Cadence;
  packSlot?: PackSlot;
  /** product ids bundled in a pack — used to flag a pack plus a separate refill */
  contents?: string[];
};

export type Promo = { code: string; offBps: number; freeShipping: boolean; label: string };

export type PriceBreakdown = {
  itemsCount: number;
  listTotal: number;
  subscriptionSavings: number;
  /** after the auto-delivery discount and before any promo — the free-shipping basis */
  subtotal: number;
  promo: Promo | null;
  promoDiscount: number;
  taxable: number;
  freeShipping: boolean;
  shipping: number;
  tax: number;
  loyaltyDiscount: number;
  /** what loyalty could take off this order (whole $5 blocks, at most half the total) */
  loyaltyAvailable: number;
  total: number;
  lines: (PriceLine & { unitCents: number; lineCents: number })[];
};

export const SHIPPING_CENTS = 999;
export const FREE_SHIPPING_THRESHOLD_CENTS = 9900;
export const TAX_BPS = 825;
export const SUBSCRIPTION_OFF_BPS = 1500;
export const LOYALTY_POINTS_PER_BLOCK = 100;
export const LOYALTY_BLOCK_CENTS = 500;
/** loyalty can never cover more than half of an order */
export const LOYALTY_MAX_SHARE_BPS = 5000;

export const PROMOS: Record<string, Promo> = {
  LONGEVITY20: { code: 'LONGEVITY20', offBps: 2000, freeShipping: false, label: '20% Longevity VIP discount applied.' },
  BIOHACK15: { code: 'BIOHACK15', offBps: 1500, freeShipping: false, label: '15% Biohacker discount applied.' },
  FREESHIP: { code: 'FREESHIP', offBps: 500, freeShipping: true, label: '5% discount applied and shipping is now free.' },
};

export function toCents(dollars: number): number {
  return Math.round(dollars * 100);
}

/** `bps` basis points of a cent amount, rounded half-up: 825 bps of $83.00 is $6.85. */
export function applyBps(cents: number, bps: number): number {
  return Math.floor((Math.round(cents) * bps + 5000) / 10000);
}

export function promoFor(code: string): Promo | null {
  return PROMOS[code.trim().toUpperCase()] ?? null;
}

/** Unit price on auto-delivery (15% off), otherwise the list price. */
export function subUnitCents(listCents: number): number {
  return listCents - applyBps(listCents, SUBSCRIPTION_OFF_BPS);
}

export function isPackId(id: string): boolean {
  return /^keel-(am|midday|pm)-.+/.test(id);
}

export function packSlotOf(id: string): PackSlot | null {
  const m = /^keel-(am|midday|pm)-/.exec(id);
  return m ? (m[1] === 'am' ? 'AM' : m[1] === 'midday' ? 'Midday' : 'PM') : null;
}

export function priceCart(
  lines: PriceLine[],
  promo?: Promo | null,
  loyalty?: { redeem: boolean; pointsBalance: number },
): PriceBreakdown {
  const priced = lines.map((line) => {
    const listCents = Math.max(0, Math.round(line.listCents));
    const unitCents = line.subscription ? subUnitCents(listCents) : listCents;
    const quantity = Math.max(0, Math.round(line.quantity));
    return { ...line, listCents, quantity, unitCents, lineCents: unitCents * quantity };
  });
  const listTotal = priced.reduce((sum, l) => sum + l.listCents * l.quantity, 0);
  const subtotal = priced.reduce((sum, l) => sum + l.lineCents, 0);
  const itemsCount = priced.reduce((sum, l) => sum + l.quantity, 0);
  const subscriptionSavings = listTotal - subtotal;
  const promoDiscount = promo ? applyBps(subtotal, promo.offBps) : 0;
  const taxable = Math.max(0, subtotal - promoDiscount);
  const freeShipping = !!promo?.freeShipping || itemsCount === 0 || subtotal >= FREE_SHIPPING_THRESHOLD_CENTS;
  const shipping = freeShipping ? 0 : SHIPPING_CENTS;
  const tax = applyBps(taxable, TAX_BPS);
  const preLoyalty = taxable + shipping + tax;
  const blocks = Math.floor(Math.max(0, loyalty?.pointsBalance ?? 0) / LOYALTY_POINTS_PER_BLOCK);
  const maxLoyalty = Math.min(blocks * LOYALTY_BLOCK_CENTS, applyBps(preLoyalty, LOYALTY_MAX_SHARE_BPS));
  const loyaltyDiscount = loyalty?.redeem && maxLoyalty >= LOYALTY_BLOCK_CENTS ? maxLoyalty : 0;
  return {
    itemsCount, listTotal, subscriptionSavings, subtotal, promo: promo ?? null, promoDiscount, taxable,
    freeShipping, shipping, tax, loyaltyDiscount, loyaltyAvailable: maxLoyalty,
    total: Math.max(0, preLoyalty - loyaltyDiscount), lines: priced,
  };
}

/** `1250` → `$12.50`. Always two decimals, never a floating point artefact. */
export function fmt(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(Math.round(cents));
  return `${sign}$${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

/** A pack and a separate unit of something already inside it: the visitor decides, we only point it out. */
export function packRefillConflicts(lines: PriceLine[]): { packId: string; packName: string; refillId: string; refillName: string }[] {
  const out: { packId: string; packName: string; refillId: string; refillName: string }[] = [];
  for (const pack of lines) {
    if (!pack.packSlot || !pack.contents) continue;
    for (const refill of lines) {
      if (refill !== pack && pack.contents.includes(refill.id)) {
        out.push({ packId: pack.id, packName: pack.name, refillId: refill.id, refillName: refill.name });
      }
    }
  }
  return out;
}
