/**
 * Adapter between the app's cart and the one price calculation in money.ts.
 * Components never multiply prices themselves — they ask this module.
 */
import type { Product, UserProfile } from '../types';
import type { Cadence, PackSlot, PriceBreakdown, PriceLine, Promo } from './money';
import { fmt, priceCart, subUnitCents, toCents } from './money';
import { packsFor } from './plan';

export type CartItem = { product: Product; quantity: number; isSubscription: boolean; frequency: Cadence };

export type PackMeta = Record<string, { slot: PackSlot; contents: string[] }>;

/** Pack id → slot and contents, so the cart can describe and cross-check a pack line. */
export function packMetaFor(user: UserProfile): PackMeta {
  const out: PackMeta = {};
  for (const { slot, items, product } of packsFor(user)) {
    if (items.length && !product.id.startsWith('sample-')) out[product.id] = { slot, contents: items.map((p) => p.id) };
  }
  return out;
}

export function toPriceLine(
  product: Product, quantity: number, isSubscription = false, frequency: Cadence = '30', packs: PackMeta = {},
): PriceLine {
  const meta = packs[product.id];
  return {
    id: product.id, name: product.name, listCents: toCents(product.price ?? 0), quantity,
    subscription: isSubscription, frequency, packSlot: meta?.slot, contents: meta?.contents,
  };
}

export function toPriceLines(items: CartItem[], packs: PackMeta = {}): PriceLine[] {
  return items.map((i) => toPriceLine(i.product, i.quantity, i.isSubscription, i.frequency, packs));
}

export function priceCartItems(
  items: CartItem[], packs: PackMeta = {}, promo?: Promo | null, loyalty?: { redeem: boolean; pointsBalance: number },
): PriceBreakdown {
  return priceCart(toPriceLines(items, packs), promo, loyalty);
}

/** One unit as shown on a card, in a voice answer and in the cart. Unpriced items show a dash, never a made-up price. */
export function unitPriceLabel(product: Product, subscription = false): string {
  if (!product.price) return '—';
  const cents = toCents(product.price);
  return fmt(subscription ? subUnitCents(cents) : cents);
}
