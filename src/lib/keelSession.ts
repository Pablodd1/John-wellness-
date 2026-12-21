import { orderCatalog } from './packGen';
/**
 * How the app performs an action Keel asked for. Pure and shared by the chat
 * panel, Quick Assist and the voice bridge, so every entry point changes
 * state in exactly the same way (and the tests exercise the same code).
 */
import type { Product, UserProfile } from '../types';
import type { PriceLine } from './money';
import { toCents } from './money';
import { packsFor } from './plan';
import type { SubscriptionRow } from './dataService';
import type { KeelAction } from './keel';

export type KeelWritable = {
  user: UserProfile;
  cart: PriceLine[];
  subscriptions: SubscriptionRow[];
};

/** Mutates `state`. Returns the action so callers can chain or log it. */
export function applyKeelAction(state: KeelWritable, action: KeelAction, catalog: Product[]): KeelAction {
  switch (action.type) {
    case 'add-to-cart': {
      const known = orderCatalog(state.user, catalog);
      for (const item of action.items) {
        const product = known.find((p) => p.id === item.productId);
        if (!product || !product.price) continue;                 // unknown or unpriced items never enter the cart
        const existing = state.cart.find((line) => line.id === product.id);
        if (existing) existing.quantity += item.quantity;
        else {
          const pack = packsFor(state.user).find((p) => p.product.id === product.id);
          state.cart.push({
            id: product.id, name: product.name, listCents: toCents(product.price), quantity: item.quantity,
            subscription: item.subscription, frequency: '30', packSlot: pack?.slot, contents: pack?.items.map((p) => p.id),
          });
        }
      }
      break;
    }
    case 'remove-from-cart':
      state.cart = state.cart.filter((line) => line.id !== action.productId);
      break;
    case 'clear-cart':
      state.cart = [];
      break;
    case 'log': {
      // Only an explicit confirmation marks a supplement as taken — never an order or a view.
      const done = new Set(state.user.completed ?? []);
      for (const id of action.productIds) {
        if (action.done) done.add(id);
        else done.delete(id);
      }
      state.user = { ...state.user, completed: [...done] };
      break;
    }
    case 'add-event':
      state.user = { ...state.user, calendar: [...(state.user.calendar ?? []), action.event] };
      break;
    case 'remove-event':
      state.user = { ...state.user, calendar: (state.user.calendar ?? []).filter((e) => e.id !== action.eventId) };
      break;
    case 'set-goal':
      state.user = { ...state.user, goals: [action.goal] };
      break;
    case 'set-device':
      state.user = { ...state.user, device: action.device };
      break;
    case 'set-subscription':
      state.subscriptions = state.subscriptions.map((s) => (s.id === action.subscriptionId ? { ...s, ...action.patch } : s));
      break;
    case 'set-preference':
      break;   // the caller persists it; it never touches the regimen
    case 'navigate':
    case 'go-back':
      break;   // handled by the caller's router
  }
  return action;
}
