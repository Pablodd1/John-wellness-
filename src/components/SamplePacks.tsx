/**
 * The sample packs, drafted from the profile: three packs × five ingredients (the picks the profile
 * reason each ingredient is there, plus training guidance, store picks beyond the
 * packs, and the gated-peptide note. SAMPLES until the OK Capsule formulary is
 * connected — the badge says so, and no doses appear anywhere.
 */
import { useState } from 'react';
import { Dumbbell, FlaskConical, Pill, ShoppingBag, Trophy } from 'lucide-react';
import type { UserProfile } from '../types';
import { buildProfilePlan } from '../lib/packGen';
import { fmt, toCents } from '../lib/money';
import { cn } from '../lib/utils';

const BUTTON = 'relative min-h-11 inline-flex items-center gap-2 rounded-lg border border-[#0a0a0a] px-3.5 text-xs font-semibold hover:bg-[#f4f4f4] transition-colors disabled:opacity-50';

export function SamplePacks({ user, onAddToCart }: {
  user: UserProfile;
  onAddToCart: (products: UserProfile['inventory']) => void;
}) {
  const plan = buildProfilePlan(user);
  const [added, setAdded] = useState(false);
  const add = () => {
    onAddToCart([...plan.packs.filter(p => p.ingredients.length).map(p => p.product), ...plan.beyond.map(b => b.product)]);
    setAdded(true);
  };
  return (
    <section aria-label="Sample packs from your profile" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-[#0a0a0a] flex items-center gap-2">
          <FlaskConical className="w-4 h-4" aria-hidden="true" />
          Sample packs, drafted from your profile
          <span className="badge-neutral text-[10px] uppercase">Sample · 5 ingredients per pack · no doses</span>
        </h2>
        <button type="button" className={cn(BUTTON, 'bg-[#0a0a0a] text-white hover:bg-[#e2452a]')} onClick={add}>
          <ShoppingBag className="w-4 h-4" aria-hidden="true" />
          {added ? 'Added ✓ — review in your cart' : 'Add my packs + picks to the cart'}
        </button>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {plan.packs.map((pack) => (
          <div key={pack.slot} className="rounded-xl border border-[#e3e3e3] bg-white p-4 space-y-2">
            <p className="text-xs font-bold uppercase tracking-[0.08em] text-[#0a0a0a]">{pack.slot} · {fmt(toCents(pack.price))} <span className="font-normal text-stone-400">· 30-day pouch (sample)</span></p>
            {!pack.ingredients.length && <p>No eligible items for this time.</p>}
            <ul className="space-y-1.5">
              {pack.ingredients.map((i) => (
                <li key={i.name} className="text-xs">
                  <span className="font-semibold text-[#0a0a0a]">{i.name}</span>
                  <span className="text-stone-500"> — {i.why}. <em className="not-italic text-stone-400">{i.how}.</em></span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-[#e3e3e3] bg-white p-4 space-y-2">
          <p className="text-xs font-bold uppercase tracking-[0.08em] text-[#0a0a0a] flex items-center gap-2"><Trophy className="w-4 h-4" aria-hidden="true" />Training suggestion</p>
          <p className="text-xs text-stone-600">{plan.training}</p>
          <p className="text-xs font-bold uppercase tracking-[0.08em] text-[#0a0a0a] flex items-center gap-2 pt-1"><Pill className="w-4 h-4" aria-hidden="true" />Recommended beyond your packs</p>
          <ul className="space-y-1">
            {plan.beyond.map((b) => (
              <li key={b.product.id} className="text-xs text-stone-600">
                <span className="font-semibold text-[#0a0a0a]">{b.product.name}</span> ({fmt(toCents(b.product.price ?? 0))}) — {b.why.split(': ')[1] ?? b.why}
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-xl border border-[#e3e3e3] bg-white p-4 space-y-2">
          <p className="text-xs font-bold uppercase tracking-[0.08em] text-[#0a0a0a] flex items-center gap-2"><Dumbbell className="w-4 h-4" aria-hidden="true" />Peptides — clinician-gated</p>
          <p className="text-xs text-stone-600">{plan.peptideNote}</p>
          <p className="text-xs text-stone-400">Manufacturing (OK Capsule) covers vitamins, minerals and herbs only. Everything here is a sample until the formulary is connected; this plan is not medical advice.</p>
        </div>
      </div>
    </section>
  );
}
