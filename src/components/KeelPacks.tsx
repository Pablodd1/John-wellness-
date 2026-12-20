import { Sunrise, Sun, Moon } from 'lucide-react';
import type { Product, UserProfile } from '../types';
import { packsFor } from '../lib/plan';
import { fmt, toCents } from '../lib/money';

export function KeelPacks({ user, onAddToCart, cartIds }: {
  user: UserProfile;
  onAddToCart: (products: Product[]) => void;
  cartIds: string[];
}) {
  const packs = packsFor(user);
  return (
    <section aria-labelledby="keel-packs-heading" className="space-y-3">
      <h2 id="keel-packs-heading" className="text-xl font-semibold">KEEL daily packs</h2>
      <p className="text-sm text-stone-600">White-label preview · Existing regimen grouped by timing. Sample prices reflect one unit of each listed product. No charge or shipment.</p>
      <div className="grid gap-3 md:grid-cols-3">
        {packs.map(({ slot, items, product }, index) => {
          const Icon = [Sunrise, Sun, Moon][index];
          const added = cartIds.includes(product.id);
          return (
            <article key={slot} className="rounded-2xl border border-stone-200 bg-white p-5 flex flex-col gap-4">
              <div className="flex justify-between items-center">
                <h3 className="text-lg font-bold">KEEL {slot}</h3>
                <Icon aria-hidden className="w-5 h-5 text-emerald-800" />
              </div>
              <p className="text-xs uppercase tracking-wider text-stone-600">{['Morning hydration', 'Performance routine', 'Evening routine'][index]}</p>
              {items.length ? <ul className="space-y-2 text-sm">
                {items.map(p => <li key={p.id}>{p.name}</li>)}
              </ul> : <p className="text-sm">No eligible products scheduled</p>}
              <div className="mt-auto pt-3 border-t border-stone-200 flex items-center justify-between">
                <span>{items.length ? fmt(toCents(product.price ?? 0)) : '—'}</span>
                <button disabled={!items.length || added} onClick={() => onAddToCart([product])}
                  className="min-h-11 px-4 rounded-lg bg-[#122f29] text-white text-sm disabled:bg-stone-200 disabled:text-stone-600">
                  {added ? 'In cart' : 'Add ' + slot + ' pack'}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
