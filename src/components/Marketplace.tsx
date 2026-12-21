import { canPurchase, excludedProduct } from '../lib/plan';
import { fmt, subUnitCents, toCents } from '../lib/money';
import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { UserProfile, Product, BiohackingCard } from '../types';
import { MOCK_PRODUCTS, BIOHACKING_PROTOCOLS } from '../data';
import { EvidenceGrade } from './EvidenceGrade';
import { 
  ShoppingCart, 
  CheckCircle2, 
  Sparkles, 
  Zap, 
  Check, 
  Clock, 
  Star, 
  Truck, 
  Repeat, 
  ShieldCheck, 
  Tag, 
  Info, 
  SlidersHorizontal, 
  ChevronRight,
  Eye,
  Plus,
  Dna,
  HeartPulse,
  Activity,
  X,
  ArrowRight
} from 'lucide-react';
import { cn } from '../lib/utils';
import { computeMatch } from '../lib/matchScore';
import { useInterestProfile } from '../lib/interestProfile';
import { createTracker } from '../lib/analytics';

interface MarketplaceProps {
  user: UserProfile;
  cartIds: string[];
  initialDepartment?: string;
  searchQuery?: string;
  onAddToCart?: (products: Product[], opts?: { isSubscription?: boolean }) => void;
  onBuyNow?: (product: Product) => void;
  onOpenCart?: () => void;
}

export function Marketplace({
  user,
  cartIds,
  initialDepartment = 'all',
  searchQuery = '',
  onAddToCart,
  onBuyNow,
  onOpenCart
}: MarketplaceProps) {
  const [activeDepartment, setActiveDepartment] = useState<string>(initialDepartment);
  const [localSearch, setLocalSearch] = useState<string>(searchQuery);
  const [sortBy, setSortBy] = useState<'featured' | 'grade' | 'price-asc' | 'price-desc' | 'rating'>('featured');
  const [riskFilter, setRiskFilter] = useState<'all' | 'low' | 'medium' | 'high'>('all');

  const [activeSubCadence, setActiveSubCadence] = useState<{ [productId: string]: boolean }>({});
  
  // Quick View Modal
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);

  // Consented activity → explainable interest bonus on match scores (see lib/interestProfile.ts).
  const activityTracker = useRef(createTracker());
  const viewedRef = useRef(new Set<string>());
  const { profile: interests, refresh: refreshInterests } = useInterestProfile(MOCK_PRODUCTS, user.id);
  const openQuickView = (product: Product) => {
    // tracker.track is inert unless Product Analytics consent is granted
    activityTracker.current.track('product_view', { productId: product.id, category: product.category }, 'marketplace');
    if (!viewedRef.current.has(product.id)) {
      viewedRef.current.add(product.id);
      setTimeout(refreshInterests, 800); // let the insert land, then re-derive the interests
    }
    setQuickViewProduct(product);
  };

  useEffect(() => {
    if (initialDepartment) {
      setActiveDepartment(initialDepartment);
    }
  }, [initialDepartment]);

  useEffect(() => {
    setLocalSearch(searchQuery);
  }, [searchQuery]);

  const handleAddToCart = (product: Product, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (cartIds.includes(product.id) || !canPurchase(product, user)) return;
    if (onAddToCart) {
      // The card's Subscribe & Save toggle is real: it now carries through to the cart.
      onAddToCart([product], { isSubscription: activeSubCadence[product.id] || false });
    }
  };

  const handleQuickBuy = (product: Product, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    handleAddToCart(product);
    if (onBuyNow) {
      onBuyNow(product);
    } else if (onOpenCart) {
      onOpenCart();
    }
  };

  const allProducts = React.useMemo(() => MOCK_PRODUCTS.filter(p => !excludedProduct(user, p)), [user]);

  // Transparent per-product match score (see lib/matchScore.ts — deterministic
  // rules over the signed-in user's persona, goals, intake data, and regimen,
  // plus a small explainable bonus from their own consented activity when
  // Product Analytics is on).
  const matchScores = React.useMemo(() => {
    const map: { [productId: string]: ReturnType<typeof computeMatch> } = {};
    for (const p of allProducts) {
      map[p.id] = computeMatch(p, user, interests);
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id, user.goals, JSON.stringify(user.baselineDiagnostics), JSON.stringify(user.inventory.map(i => i.id)), interests]);

  const filteredProducts = allProducts.filter(p => {
    if (localSearch.trim()) {
      const q = localSearch.toLowerCase();
      const matchName = p.name.toLowerCase().includes(q);
      const matchDesc = p.description.toLowerCase().includes(q);
      const matchCat = p.category.toLowerCase().includes(q);
      if (!matchName && !matchDesc && !matchCat) return false;
    }

    if (riskFilter !== 'all' && p.riskLevel !== riskFilter) return false;

    if (activeDepartment === 'all') return true;
    if (activeDepartment === 'vitamins') {
      return (
        p.id.startsWith('supp-') || 
        p.name.toLowerCase().includes('vitamin') || 
        p.name.toLowerCase().includes('omega') || 
        p.name.toLowerCase().includes('methyl') || 
        p.name.toLowerCase().includes('coq10') || 
        p.name.toLowerCase().includes('zinc') ||
        p.name.toLowerCase().includes('magnesium') ||
        p.name.toLowerCase().includes('curcumin') ||
        p.name.toLowerCase().includes('bergamot') ||
        p.name.toLowerCase().includes('berberine')
      );
    }
    if (activeDepartment === 'executive') return p.category === 'Executive Stack';
    if (activeDepartment === 'supplements') return p.category === 'Nutrition' || p.category === 'Recovery' || p.category === 'Hydration' || p.category === 'Nootropic';
    if (activeDepartment === 'diagnostics') return p.category === 'Diagnostics';
    if (activeDepartment === 'peptides') return p.category === 'Peptide' || p.riskLevel === 'high';
    return true;
  }).sort((a, b) => {
    if (sortBy === 'grade') {
      const gradeA = a.evidenceData?.grade || 'C';
      const gradeB = b.evidenceData?.grade || 'C';
      return gradeA.localeCompare(gradeB);
    }
    if (sortBy === 'price-asc') return (a.price || 0) - (b.price || 0);
    if (sortBy === 'price-desc') return (b.price || 0) - (a.price || 0);
    if (sortBy === 'rating') return (b.evidenceData?.confidenceScore || 80) - (a.evidenceData?.confidenceScore || 80);
    // 'featured' = personalized: highest transparent match score first
    return (matchScores[b.id]?.score ?? 0) - (matchScores[a.id]?.score ?? 0);
  });

  const vitaminProducts = allProducts.filter(p => 
    p.id.startsWith('supp-') || 
    p.name.toLowerCase().includes('vitamin') || 
    p.name.toLowerCase().includes('omega') || 
    p.name.toLowerCase().includes('methyl') || 
    p.name.toLowerCase().includes('coq10') || 
    p.name.toLowerCase().includes('zinc') ||
    p.name.toLowerCase().includes('magnesium')
  );

  const diagnosticProducts = allProducts.filter(p => p.category === 'Diagnostics');

  return (
    <div className="space-y-6 pb-16">
      <section className="bg-[#122f29] text-white p-6 rounded-2xl space-y-3">
        <p className="uppercase tracking-wider text-emerald-200 text-xs">Keel · Test store</p>
        <h1 className="text-2xl font-semibold">Explore your options</h1>
        <p className="text-sm">{user.goals?.length ? user.goals.join(' · ') : 'Choose goals in Profile to personalize this list.'}</p>
        {interests?.categories[0] && <p className="text-sm">Recent interest · {interests.categories[0].category} from {interests.events} shopping actions. Manage this in Privacy &amp; Consent.</p>}
        <p className="text-xs">Scores reflect preferences only. No payment or shipment. Check changes with your clinician.</p>
      </section>
      {/* 3. SOFT DEPARTMENT FILTER PILLS & CONTROLS TOOLBAR       */}
      {/* ======================================================== */}
      <div className="bg-white rounded-xl border border-[#e3e3e3] p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          
          {/* Department Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none flex-1">
            {[
              { id: 'all', label: 'All Protocols', count: allProducts.length },
              { id: 'vitamins', label: 'Micronutrients', count: vitaminProducts.length },
              { id: 'executive', label: 'Executive Stacks', count: 2 },
              { id: 'supplements', label: 'Nootropics', count: 4 },
              { id: 'diagnostics', label: 'Lab Panels & DNA', count: diagnosticProducts.length },
              { id: 'peptides', label: 'Peptides (Rx Gate)', count: 3 },
            ].map(dept => (
              <button
                key={dept.id}
                onClick={() => setActiveDepartment(dept.id)}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all border flex items-center gap-1.5 flex-shrink-0 cursor-pointer",
                  activeDepartment === dept.id
                    ? "bg-[#0a0a0a] text-white border-[#0a0a0a]"
                    : "bg-white hover:bg-[#f4f4f4] text-stone-400 border-[#e3e3e3]"
                )}
              >
                <span>{dept.label}</span>
                <span className={cn(
                  "text-[10px] px-1.5 py-0.5 rounded-full font-mono",
                  activeDepartment === dept.id ? "bg-white/20 text-white" : "bg-[#f4f4f4] text-[#616161]"
                )}>
                  {dept.count}
                </span>
              </button>
            ))}
          </div>

          {/* Sort & Filter */}
          <div className="flex items-center gap-2 flex-shrink-0">
            <div className="flex items-center gap-1 bg-white border border-[#e3e3e3] rounded-lg px-2.5 py-1 text-xs text-stone-400">
              <SlidersHorizontal className="w-3 h-3 text-stone-500" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="bg-transparent border-none text-xs font-medium text-[#0a0a0a] focus:outline-none cursor-pointer"
              >
                <option value="featured">Featured</option>
                <option value="grade">Clinical Grade (A → C)</option>
                <option value="rating">Highest Clinical Rating</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
              </select>
            </div>

            <div className="hidden sm:flex items-center gap-1 bg-white border border-[#e3e3e3] rounded-lg px-2.5 py-1 text-xs text-stone-400">
              <ShieldCheck className="w-3 h-3 text-stone-400" />
              <select
                value={riskFilter}
                onChange={(e) => setRiskFilter(e.target.value as any)}
                className="bg-transparent border-none text-xs font-medium text-[#0a0a0a] focus:outline-none cursor-pointer"
              >
                <option value="all">All Tiers</option>
                <option value="low">Standard (OTC)</option>
                <option value="medium">Enhanced Support</option>
                <option value="high">Clinical Review (Rx)</option>
              </select>
            </div>
          </div>
        </div>

        {/* Search — moved here from the global header */}
        <div className="flex items-center h-9 rounded-lg overflow-hidden bg-white border border-[#e3e3e3] focus-within:ring-1 focus-within:ring-orange-500 transition-all max-w-2xl">
          <input
            type="text"
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            placeholder="Search compounds, clinical panels, sleep protocols, peptides..."
            aria-label="Search the marketplace"
            className="w-full h-full px-3 text-xs text-[#0a0a0a] placeholder-[#9a9a9a] bg-transparent focus:outline-none"
          />
          {localSearch && (
            <button
              onClick={() => setLocalSearch('')}
              aria-label="Clear search"
              className="px-2.5 h-full text-stone-400 hover:text-[#0a0a0a] text-xs cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>

        {localSearch.trim() && (
          <div className="pt-2 border-t border-[#e3e3e3] flex items-center justify-between text-xs text-stone-400">
            <span>Matching query: <strong>&quot;{localSearch}&quot;</strong> ({filteredProducts.length} items)</span>
            <button
              onClick={() => setLocalSearch('')}
              className="text-red-600 hover:underline font-medium cursor-pointer"
            >
              Clear filter
            </button>
          </div>
        )}
      </div>

      {/* ======================================================== */}
      {/* 4. EXPANSIVE PRODUCT CATALOG GRID (Minimalist Cards)      */}
      {/* ======================================================== */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-[#0a0a0a] tracking-tight flex items-center gap-2">
            <span>Clinical Formulations &amp; Testing</span>
            <span className="text-xs font-normal text-stone-500 font-mono">({filteredProducts.length})</span>
          </h2>
          <span className="text-xs text-stone-400 flex items-center gap-1">
            <Truck className="w-3.5 h-3.5 text-stone-400" /> Simulation only
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredProducts.map(product => {
            const listCents = toCents(product.price ?? 0);
            const isSub = activeSubCadence[product.id] || false;
            const priceLabel = product.price ? fmt(isSub ? subUnitCents(listCents) : listCents) : '—';
            const isPurchased = cartIds.includes(product.id);
            const grade = product.evidenceData?.grade || 'Unrated';
            const match = matchScores[product.id] ?? { score: 50, reasons: [] as string[] };

            return (
              <div
                key={product.id}
                className="soft-card flex flex-col justify-between p-4 relative group"
              >
                <div>
                  <div className="flex items-center justify-between gap-1 mb-2">
                    <div className="flex items-center gap-1.5">
                      <span className={cn(
                        grade === 'A' ? "badge-clinical" : grade === 'B' ? "badge-warm" : "badge-neutral"
                      )}>
                        Grade {grade}
                      </span>
                      {product.hasHumanStudies && (
                        <span className="badge-clinical text-[10px]">
                          ✓ Human RCT
                        </span>
                      )}
                    </div>

                    {product.riskLevel === 'high' ? (
                      <span className="badge-flag">
                        Rx Gate
                      </span>
                    ) : (
                      <span className="badge-neutral">
                        {product.category}
                      </span>
                    )}
                  </div>

                  <h3
                    onClick={() => openQuickView(product)}
                    className="text-sm font-semibold text-[#0a0a0a] leading-snug hover:text-black cursor-pointer transition-colors line-clamp-2"
                  >
                    {product.name}
                  </h3>

                  <div className="flex items-center gap-1.5 mt-1.5">
                    {match.score >= 70 ? (
                      <span
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-[10px] font-bold text-emerald-700"
                        title={match.reasons.join(' • ') || 'Rule-based match for your profile'}
                      >
                        <Sparkles className="w-3 h-3 text-stone-400" aria-hidden="true" />
                        {match.score}% match
                      </span>
                    ) : (
                      <span className="text-[10px] text-stone-500 px-1.5 py-0.5">{match.score}% match</span>
                    )}
                    {match.reasons[0] && (
                      <span className="text-[10px] text-stone-600">— {match.reasons.join(" · ")}</span>
                    )}
                  </div>

                  <p className="text-xs text-stone-400 leading-relaxed mt-2 line-clamp-2">
                    {product.description}
                  </p>

                </div>

                <div className="mt-4 pt-3 border-t border-[#e3e3e3] space-y-2">
                  <div className="flex items-baseline justify-between">
                    <div>
                      <span className="text-base font-bold text-[#0a0a0a]">
                        {priceLabel}
                      </span>
                      {isSub && (
                        <span className="text-xs text-stone-500 line-through ml-1.5 font-mono">
                          {fmt(listCents)}
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] text-stone-400 bg-white px-1.5 py-0.5 rounded font-medium">
                      Simulation
                    </span>
                  </div>

                  {canPurchase(product, user) ? <>
                  <label className="flex items-center justify-between p-1.5 bg-white hover:bg-[#f4f4f4] rounded-lg border border-[#e3e3e3] text-xs cursor-pointer select-none transition-colors">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={isSub}
                        onChange={(e) => {
                          setActiveSubCadence(prev => ({
                            ...prev,
                            [product.id]: e.target.checked
                          }));
                        }}
                        className="w-3.5 h-3.5 accent-orange-500 rounded"
                      />
                      <span className="text-[11px] font-medium text-[#0a0a0a]">
                        Subscribe &amp; Save 15%
                      </span>
                    </div>
                    <span className="text-[10px] font-semibold text-emerald-700">
                      −{fmt(listCents - subUnitCents(listCents))}
                    </span>
                  </label>

                  {/* Buttons */}
                  <div className="grid grid-cols-2 gap-1.5 pt-1">
                    <button
                      disabled={isPurchased}
                      onClick={(e) => handleAddToCart(product, e)}
                      className={cn(
                        "py-2 px-2 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1 cursor-pointer",
                        isPurchased
                          ? "bg-[#0a0a0a] text-white"
                          : "btn-ink"
                      )}
                    >
                      {isPurchased ? (
                        <>
                          <Check className="w-3 h-3" />
                          <span>In Cart</span>
                        </>
                      ) : (
                        <>
                          <ShoppingCart className="w-3 h-3" />
                          <span>Add to Cart</span>
                        </>
                      )}
                    </button>

                    <button
                      onClick={(e) => handleQuickBuy(product, e)}
                      className="py-2 px-2 rounded-lg text-xs font-semibold btn-stone transition-all flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Zap className="w-3 h-3 text-amber-700" />
                      <span>Review cart</span>
                    </button>
                  </div>

                  </> : <p className="text-xs font-semibold">For clinician review only</p>}
                  <button
                    onClick={() => openQuickView(product)}
                    className="w-full text-center text-[11px] font-medium text-stone-400 hover:text-[#0a0a0a] py-0.5 transition-colors flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Eye className="w-3 h-3" />
                    <span>View Clinical Evidence &amp; Citations</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ======================================================== */}
      {/* 6. EVIDENCE-GRADED PROTOCOLS                             */}
      {/* ======================================================== */}
      <div className="space-y-4">
        <div>
          <h3 className="text-base font-bold text-[#0a0a0a]">
            Evidence-Graded Lifestyle Protocols (Non-Supplement)
          </h3>
          <p className="text-xs text-stone-400">
            Actionable behavioral interventions calibrated to your daily circadian rhythm and training load.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {BIOHACKING_PROTOCOLS.slice(0, 3).map(protocol => (
            <div
              key={protocol.id}
              className="soft-card p-4 flex flex-col justify-between space-y-3"
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="badge-clinical">
                    {protocol.category}
                  </span>
                  <span className="text-[10px] font-mono text-stone-500">
                    {protocol.evidenceGrade}
                  </span>
                </div>
                <h4 className="text-xs font-bold text-[#0a0a0a] leading-snug">
                  {protocol.title}
                </h4>
                <p className="text-xs text-stone-400 mt-1 leading-relaxed">
                  {protocol.protocol}
                </p>
              </div>

              <div className="pt-2 border-t border-[#e3e3e3] space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between text-stone-400">
                  <span className="font-semibold text-[#0a0a0a]">Timing:</span>
                  <span>{protocol.recommendedTiming}</span>
                </div>
                <div className="p-2 bg-white rounded-lg text-stone-400 text-[11px] leading-tight border border-[#e3e3e3]">
                  <strong>Outcome:</strong> {protocol.targetOutcome}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ======================================================== */}
      {/* 7. PRODUCT QUICK-VIEW CLINICAL MODAL                     */}
      {/* ======================================================== */}
      <AnimatePresence>
        {quickViewProduct && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs">
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-xl border border-[#e3e3e3] max-h-[90vh] overflow-y-auto space-y-4"
            >
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="badge-clinical">
                      {quickViewProduct.category}
                    </span>
                    <span className="badge-neutral font-mono">
                      Grade {quickViewProduct.evidenceData?.grade || 'A'}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-[#0a0a0a]">
                    {quickViewProduct.name}
                  </h3>
                </div>
                <button
                  onClick={() => setQuickViewProduct(null)}
                  className="p-1 text-stone-500 hover:text-[#0a0a0a] rounded"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <p className="text-xs text-stone-400 leading-relaxed">
                {quickViewProduct.description}
              </p>

              <div className="grid grid-cols-2 gap-3 p-3 bg-white rounded-xl border border-[#e3e3e3] text-xs">
                <div>
                  <span className="text-stone-500 font-medium block text-[10px] uppercase">Recommended Dosage:</span>
                  <span className="font-semibold text-[#0a0a0a]">{quickViewProduct.dailyDosage || '1 Serving Daily'}</span>
                </div>
                <div>
                  <span className="text-stone-500 font-medium block text-[10px] uppercase">Timing:</span>
                  <span className="font-semibold text-[#0a0a0a]">{quickViewProduct.timing || 'Morning with meal'}</span>
                </div>
              </div>

              <EvidenceGrade product={quickViewProduct} />

              <div className="p-3 rounded-xl border border-[#e3e3e3] bg-white flex items-center justify-between gap-3">
                <span className="text-[11px] font-semibold text-[#0a0a0a] flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-stone-400" aria-hidden="true" /> Lab report (Certificate of Analysis)
                </span>
                {quickViewProduct.coaUrl ? (
                  <a
                    href={quickViewProduct.coaUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] font-bold text-orange-400 hover:underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 rounded"
                  >
                    View COA
                  </a>
                ) : (
                  <span className="text-[10px] text-stone-400">Available on request</span>
                )}
              </div>

              <div className="pt-3 border-t border-[#e3e3e3] flex items-center justify-between gap-3">
                <div>
                  <span className="text-xl font-bold text-[#0a0a0a]">{quickViewProduct.price ? fmt(toCents(quickViewProduct.price)) : '—'}</span>
                  <span className="text-xs text-stone-500 block">Simulated delivery</span>
                </div>

                {canPurchase(quickViewProduct, user) && <div className="flex gap-2">
                  <button
                    onClick={() => {
                      handleAddToCart(quickViewProduct);
                      setQuickViewProduct(null);
                    }}
                    className="py-2 px-4 rounded-lg font-semibold text-xs btn-ink flex items-center gap-1.5 cursor-pointer"
                  >
                    <ShoppingCart className="w-3.5 h-3.5" />
                    <span>Add to Cart</span>
                  </button>

                  <button
                    onClick={() => {
                      handleQuickBuy(quickViewProduct);
                      setQuickViewProduct(null);
                    }}
                    className="py-2 px-4 rounded-lg font-semibold text-xs btn-stone flex items-center gap-1.5 cursor-pointer"
                  >
                    <Zap className="w-3.5 h-3.5 text-amber-700" />
                    <span>Review cart</span>
                  </button>
                </div>}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
