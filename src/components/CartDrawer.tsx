import React, { useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Product, UserProfile } from '../types';
import {
  X,
  Trash2,
  Plus,
  Minus,
  ShoppingBag,
  ShieldCheck,
  Truck,
  Zap,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  Tag,
  Repeat,
  MapPin,
  CreditCard,
  FlaskConical,
} from 'lucide-react';
import { CuasarLogo } from './CuasarLogo';
import { cn } from '../lib/utils';
import { useDialogBehavior } from '../lib/useDialog';
import { useAuth } from '../lib/auth';
import { createOrder } from '../lib/dataService';
import { createTracker } from '../lib/analytics';
import { FREE_SHIPPING_THRESHOLD_CENTS, fmt, packRefillConflicts, promoFor, type Promo } from '../lib/money';
import { priceCartItems, toPriceLines, type CartItem, type PackMeta } from '../lib/cartPricing';

export type { CartItem } from '../lib/cartPricing';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  cartItems: CartItem[];
  onUpdateQuantity: (productId: string, quantity: number) => void;
  onToggleSubscription: (productId: string, isSub: boolean, freq?: '30' | '45' | '60' | '90') => void;
  onRemoveItem: (productId: string) => void;
  onClearCart: () => void;
  onDemoOrder: (order: import('../types').DemoOrder) => void;
  /** the fictitious purchase feeds the taking workflow: what was bought becomes the regimen */
  onPurchased?: (items: { product: import('../types').Product; quantity: number }[]) => void;
  user: UserProfile;
  /** pack id → slot + contents, so a pack line can be described and cross-checked against refills */
  packs?: PackMeta;
}

type CheckoutStep = 'cart' | 'address' | 'payment';

type OrderConfirmation = {
  orderNumber: string;
  persisted: boolean;
  notice: string | null;
  address: string;
  total: string;
  itemsCount: number;
  pointsEarned: number;
  pointsRedeemed: number;
  subscriptionsStarted: number;
};

export function CartDrawer({
  isOpen,
  onClose,
  cartItems,
  onUpdateQuantity,
  onToggleSubscription,
  onRemoveItem,
  onClearCart,
  onDemoOrder,
  onPurchased,
  user,
  packs = {},
}: CartDrawerProps) {
  const { user: authUser, profile, refreshProfile } = useAuth();
  const tracker = useRef(createTracker());
  const [promoCode, setPromoCode] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<Promo | null>(null);
  const [promoMessage, setPromoMessage] = useState<string | null>(null);

  const [step, setStep] = useState<CheckoutStep>('cart');
  const [orderError, setOrderError] = useState('');
  const [placing, setPlacing] = useState(false);
  const [orderConfirmed, setOrderConfirmed] = useState<OrderConfirmation | null>(null);
  const [redeemPoints, setRedeemPoints] = useState(false);

  // Loyalty: 100 pts = $5 off. Usable in blocks of 100 (balance filled in below).
  const pointsBalance = profile?.loyalty_points ?? 0;

  // Address form
  const [fullName, setFullName] = useState(user.name);
  const [email, setEmail] = useState(authUser?.email ?? 'tester@example.com');
  const [street, setStreet] = useState(user.demo ? '100 Example Street' : '');
  const [apt, setApt] = useState('');
  const [city, setCity] = useState(user.demo ? 'Miami' : '');
  const [stateCode, setStateCode] = useState(user.demo ? 'FL' : '');
  const [zip, setZip] = useState(user.demo ? '33101' : '');
  const [addressError, setAddressError] = useState<string | null>(null);

  const drawerRef = useRef<HTMLDivElement>(null);
  useDialogBehavior({
    containerRef: drawerRef,
    active: isOpen && !orderConfirmed,
    onEscape: placing ? undefined : () => {
      if (step !== 'cart') { setStep('cart'); return; }
      onClose();
    },
  });

  // One calculation for the whole app: integer cents, each line rounded half-up once (see money.ts).
  const breakdown = priceCartItems(cartItems, packs, appliedPromo, { redeem: redeemPoints, pointsBalance });
  // Dollars for the markup below. Every value is whole cents over 100, so toFixed(2) prints it exactly.
  const subtotal = breakdown.subtotal / 100;
  const shippingThreshold = FREE_SHIPPING_THRESHOLD_CENTS / 100;
  const freeShipping = breakdown.freeShipping;
  const shippingCost = breakdown.shipping / 100;
  const discountAmount = breakdown.promoDiscount / 100;
  const estimatedTax = breakdown.tax / 100;
  const maxLoyaltyDiscount = breakdown.loyaltyAvailable / 100;
  const loyaltyDiscount = breakdown.loyaltyDiscount / 100;
  const grandTotal = breakdown.total / 100;
  const appliedDiscount = appliedPromo ? appliedPromo.offBps / 10000 : 0;
  const itemsCount = breakdown.itemsCount;
  const conflicts = packRefillConflicts(toPriceLines(cartItems, packs));
  const [dismissedConflicts, setDismissedConflicts] = useState<string[]>([]);

  const handleApplyPromo = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = promoCode.trim().toUpperCase();
    const promo = promoFor(clean);
    setAppliedPromo(promo);
    if (promo) setPromoMessage(promo.label);
    else setPromoMessage('Invalid promo code. Try LONGEVITY20, BIOHACK15, or FREESHIP.');
  };

  const validateAddress = (): string | null => {
    if (!fullName.trim()) return 'Enter the full name for delivery.';
    if (!email.trim() || !email.includes('@')) return 'Enter a valid email for order updates.';
    if (!street.trim()) return 'Enter a street address.';
    if (!city.trim()) return 'Enter a city.';
    if (!stateCode.trim()) return 'Enter a state.';
    // Five digits (ZIP+4 allowed); an all-zero code is not a deliverable address and is rejected like a malformed one.
    if (!/^\d{5}(-\d{4})?$/.test(zip.trim()) || /^0{5}/.test(zip.trim())) return 'Enter a valid ZIP code (e.g. 33101).';
    return null;
  };

  const handleAddressContinue = (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateAddress();
    setAddressError(err);
    if (!err) {
      tracker.current.track('checkout_step', { step: 'address_complete' }, 'checkout');
      setStep('payment');
    }
  };

  const handlePlaceOrder = async () => {
    if (placing || (!authUser && !user.demo) || !cartItems.length) return;
    setOrderError('');
    setPlacing(true);
    const address = {
      name: fullName.trim(),
      street: street.trim(),
      apt: apt.trim(),
      city: city.trim(),
      state: stateCode.trim(),
      zip: zip.trim(),
    };
    const result = await createOrder(
      authUser?.id ?? user.id,
      email.trim(),
      cartItems,
      { subtotal, discount: discountAmount, tax: estimatedTax, shipping: shippingCost, total: grandTotal, loyaltyDiscount },
      address
    );
    if (!result.persisted && !user.demo) {
      setOrderError('Order was not saved. Your cart is intact. Please try again.');
      setPlacing(false);
      return;
    }
    if (user.demo) onDemoOrder({
      id: crypto.randomUUID(), order_number: result.orderNumber, created_at: new Date().toISOString(),
      total: Number(grandTotal.toFixed(2)), payment_status: 'test_simulated', fulfillment_status: 'Demo',
      shipping_address: null, items: cartItems.map(i => ({ product_id: i.product.id, name: i.product.name, quantity: i.quantity })),
    });
    tracker.current.track('order_placed', { total: grandTotal, persisted: result.persisted, items: cartItems.length, productIds: cartItems.map((p) => p.product.id), loyaltyRedeemed: loyaltyDiscount > 0 }, 'checkout');
    onPurchased?.(cartItems.map((i) => ({ product: i.product, quantity: i.quantity })));
    void refreshProfile();
    setOrderConfirmed({
      orderNumber: result.orderNumber,
      persisted: result.persisted,
      notice: user.demo ? 'Saved in this tab for today. Auto-delivery is simulated. No loyalty points are created.' : result.error ?? null,
      address: `${address.street}${address.apt ? `, ${address.apt}` : ''}, ${address.city}, ${address.state} ${address.zip}`,
      total: grandTotal.toFixed(2),
      itemsCount,
      pointsEarned: user.demo ? 0 : result.pointsEarned ?? 0,
      pointsRedeemed: result.pointsRedeemed ?? 0,
      subscriptionsStarted: user.demo ? cartItems.filter((i) => i.isSubscription).length : result.subscriptionsStarted ?? 0,
    });
    setPlacing(false);
    onClearCart();
    setStep('cart');
  };

  const stepIndicator = (
    <ol className="flex items-center gap-1.5 text-[10px] font-bold" aria-label="Checkout progress">
      {(['cart', 'address', 'payment'] as CheckoutStep[]).map((s, i) => {
        const labels = { cart: 'Cart', address: 'Address', payment: 'Payment' };
        const active = step === s;
        const done = ['cart', 'address', 'payment'].indexOf(step) > i;
        return (
          <li key={s} className="flex items-center gap-1.5">
            <span
              aria-current={active ? 'step' : undefined}
              className={cn(
                'px-2 py-0.5 rounded-md border',
                active ? 'bg-[#0a0a0a] text-white border-[#0a0a0a]'
                  : done ? 'bg-emerald-500/10 text-emerald-700 border-emerald-500/25'
                  : 'bg-white text-stone-400 border-[#e3e3e3]'
              )}
            >
              {i + 1}. {labels[s]}
            </span>
            {i < 2 && <span className="text-[#616161]" aria-hidden="true">›</span>}
          </li>
        );
      })}
    </ol>
  );

  const input = 'w-full px-3 py-2 rounded-lg text-xs bg-white border border-[#e3e3e3] focus:outline-none focus:ring-2 focus:ring-orange-500 focus:bg-white';
  const label = 'block text-[11px] font-bold text-[#0a0a0a] mb-1';

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.4 }}
              exit={{ opacity: 0 }}
              onClick={placing ? undefined : onClose}
              className="fixed inset-0 bg-black z-50"
            />

            <motion.aside
              ref={drawerRef}
              role="dialog"
              aria-modal="true"
              aria-label="Shopping cart and checkout"
              tabIndex={-1}
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 26, stiffness: 240 }}
              className="fixed right-0 top-0 bottom-0 w-full sm:w-[460px] bg-white z-50 shadow-2xl flex flex-col border-l border-[#e3e3e3] overflow-hidden focus:outline-none"
            >
              {/* Header */}
              <div className="p-4 flex items-center justify-between border-b border-[#e3e3e3] flex-shrink-0 gap-2">
                <CuasarLogo size="sm" showSubtitle={true} />
                <div className="flex items-center gap-2">
                  {step !== 'cart' && stepIndicator}
                  <button
                    onClick={() => (step !== 'cart' ? setStep('cart') : onClose())}
                    aria-label="Close cart"
                    className="p-1 text-stone-500 hover:text-[#0a0a0a] rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                  >
                    <X className="w-5 h-5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* ---- ADDRESS STEP ---- */}
              {step === 'address' && (
                <form onSubmit={handleAddressContinue} className="flex-1 overflow-y-auto p-4 space-y-3">
                  <p className="text-sm font-semibold">Simulation only · Use fictional delivery details.</p>
                  <h3 className="text-sm font-bold text-[#0a0a0a] flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-stone-400" aria-hidden="true" /> Delivery address
                  </h3>

                  <div>
                    <label htmlFor="co-name" className={label}>Full name <span className="text-red-600">*</span></label>
                    <input id="co-name" className={input} value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="name" />
                  </div>
                  <div>
                    <label htmlFor="co-email" className={label}>Email for order updates <span className="text-red-600">*</span></label>
                    <input id="co-email" type="email" className={input} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
                  </div>
                  <div>
                    <label htmlFor="co-street" className={label}>Street address <span className="text-red-600">*</span></label>
                    <input id="co-street" className={input} value={street} onChange={(e) => setStreet(e.target.value)} autoComplete="address-line1" placeholder="450 Mission St" />
                  </div>
                  <div>
                    <label htmlFor="co-apt" className={label}>Apt / Suite <span className="font-normal text-stone-400">(optional)</span></label>
                    <input id="co-apt" className={input} value={apt} onChange={(e) => setApt(e.target.value)} autoComplete="address-line2" />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="col-span-1">
                      <label htmlFor="co-city" className={label}>City <span className="text-red-600">*</span></label>
                      <input id="co-city" className={input} value={city} onChange={(e) => setCity(e.target.value)} autoComplete="address-level2" />
                    </div>
                    <div>
                      <label htmlFor="co-state" className={label}>State <span className="text-red-600">*</span></label>
                      <input id="co-state" className={input} value={stateCode} onChange={(e) => setStateCode(e.target.value)} autoComplete="address-level1" placeholder="TX" />
                    </div>
                    <div>
                      <label htmlFor="co-zip" className={label}>ZIP <span className="text-red-600">*</span></label>
                      <input id="co-zip" className={input} value={zip} onChange={(e) => setZip(e.target.value)} autoComplete="postal-code" placeholder="78701" inputMode="numeric" />
                    </div>
                  </div>

                  {addressError && (
                    <p role="alert" className="text-[11px] text-red-600 font-bold p-2.5 rounded-lg border border-red-500/25 bg-red-500/10">{addressError}</p>
                  )}

                  <button
                    type="submit"
                    className="w-full py-2.5 px-4 rounded-lg font-semibold text-xs btn-ink flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2"
                  >
                    Continue to payment <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep('cart')}
                    className="w-full text-[11px] font-semibold text-stone-400 hover:text-[#0a0a0a] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 rounded"
                  >
                    ← Back to cart
                  </button>
                </form>
              )}

              {/* ---- PAYMENT STEP (SIMULATED) ---- */}
              {step === 'payment' && (
                <div className="flex-1 overflow-y-auto p-4 space-y-4">
                  <h3 className="text-sm font-bold text-[#0a0a0a] flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-stone-400" aria-hidden="true" /> Payment
                  </h3>

                  <p className="text-[11px] text-amber-700 font-semibold p-3 rounded-xl border border-amber-500/25 bg-amber-500/10 flex items-start gap-2">
                    <FlaskConical className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      <strong>Test mode · No charge or shipment.</strong> Use fictional information. {user.demo ? 'Only the order summary stays in this tab.' : 'The order and delivery address will be saved to your test account.'}
                    </span>
                  </p>

                  <div className="p-4 rounded-xl border border-[#e3e3e3] bg-white space-y-2" aria-label="Simulated card details">
                    <span className="text-[11px] font-bold text-[#0a0a0a] block">Simulated card on file</span>
                    <div className="flex items-center gap-2 text-xs font-mono text-stone-400">
                      <CreditCard className="w-4 h-4 text-stone-500" aria-hidden="true" />
                      <span>•••• •••• •••• 4242</span>
                      <span className="ml-auto text-[10px] text-stone-400">TEST CARD</span>
                    </div>
                    <div className="flex gap-2 text-[10px] text-stone-400">
                      <span>Exp 12/29</span><span>CVC •••</span>
                    </div>
                  </div>

                  <div className="space-y-1 text-xs text-stone-400 border-t border-[#e3e3e3] pt-3">
                    <div className="flex justify-between"><span>Items ({itemsCount})</span><span className="font-semibold text-[#0a0a0a]">${subtotal.toFixed(2)}</span></div>
                    {appliedDiscount > 0 && (
                      <div className="flex justify-between text-emerald-700 font-medium"><span>Discount ({(appliedDiscount * 100).toFixed(0)}%)</span><span>-${discountAmount.toFixed(2)}</span></div>
                    )}
                    <div className="flex justify-between"><span>Shipping</span><span>{shippingCost === 0 ? <strong className="text-emerald-700">Free</strong> : `$${shippingCost.toFixed(2)}`}</span></div>
                    <div className="flex justify-between"><span>Estimated tax</span><span>${estimatedTax.toFixed(2)}</span></div>

                    {pointsBalance >= 100 && maxLoyaltyDiscount >= 5 ? (
                      <label className="flex items-center justify-between gap-2 p-2 mt-1 rounded-lg border border-orange-500/25 bg-orange-500/10 cursor-pointer">
                        <span className="text-[11px] font-bold text-emerald-700 flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={redeemPoints}
                            onChange={(e) => setRedeemPoints(e.target.checked)}
                            className="accent-orange-500 w-3.5 h-3.5"
                          />
                          Redeem {Math.min(pointsBalance, Math.ceil(maxLoyaltyDiscount / 5) * 100)} loyalty pts
                        </span>
                        <span className="text-[11px] font-bold text-emerald-700">−${maxLoyaltyDiscount.toFixed(2)}</span>
                      </label>
                    ) : (
                      <p className="text-[10px] text-stone-400 mt-1">{user.demo ? 'Demo orders do not earn loyalty points.' : 'Earn 1 loyalty point per $1 — 100 pts = $5 off a future order.'}</p>
                    )}

                    <div className="flex justify-between text-sm font-bold text-[#0a0a0a] pt-2 border-t border-[#e3e3e3]">
                      <span>Total (simulated)</span><span className="text-base">${grandTotal.toFixed(2)}</span>
                    </div>
                  </div>

                  {orderError && <p role="alert">{orderError}</p>}
                  <button
                    onClick={handlePlaceOrder}
                    disabled={placing}
                    className="w-full py-2.5 px-4 rounded-lg font-semibold text-xs btn-ink flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2"
                  >
                    {placing ? (
                      <span>Saving your order…</span>
                    ) : (
                      <><Zap className="w-3.5 h-3.5 text-[#616161]" aria-hidden="true" /> Place order — simulated payment</>
                    )}
                  </button>
                  <button
                    onClick={() => setStep('address')}
                    disabled={placing}
                    className="w-full text-[11px] font-semibold text-stone-400 hover:text-[#0a0a0a] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 rounded disabled:opacity-50"
                  >
                    ← Back to address
                  </button>
                </div>
              )}

              {/* ---- CART STEP ---- */}
              {step === 'cart' && (
                <>
                  {itemsCount > 0 && (
                  <div className="bg-white border-b border-[#e3e3e3] px-4 py-2.5 flex-shrink-0">
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="text-stone-400 flex items-center gap-1.5">
                        <Truck className="w-3.5 h-3.5 text-stone-400" aria-hidden="true" />
                        {freeShipping ? (
                          <span className="text-emerald-700 font-semibold">Free sample shipping unlocked</span>
                        ) : (
                          <span>Add {fmt(Math.max(0, FREE_SHIPPING_THRESHOLD_CENTS - breakdown.subtotal))} for <strong>free shipping</strong></span>
                        )}
                      </span>
                      <span className="font-mono text-[11px] text-stone-500">
                        {fmt(breakdown.subtotal)} / {fmt(FREE_SHIPPING_THRESHOLD_CENTS)}
                      </span>
                    </div>
                    <div className="w-full bg-white h-1 rounded-full overflow-hidden" aria-hidden="true">
                      <div
                        className="bg-[#0a0a0a] h-full rounded-full transition-all duration-300"
                        style={{ width: `${Math.min(100, (breakdown.subtotal / FREE_SHIPPING_THRESHOLD_CENTS) * 100)}%` }}
                      />
                    </div>
                  </div>

                  )}
                  {/* A pack already contains these items — the visitor decides whether to keep the separate unit */}
                  {conflicts.filter((c) => !dismissedConflicts.includes(c.refillId)).map((c) => (
                    <div key={c.refillId} role="status" className="bg-amber-50 border-b border-amber-200 px-4 py-2.5 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
                      <span>{c.packName} already includes {c.refillName}. You also have a separate unit in the cart.</span>
                      <span className="flex gap-2">
                        <button type="button" onClick={() => onRemoveItem(c.refillId)} className="min-h-11 px-3 rounded-lg border border-amber-700 font-semibold cursor-pointer">Remove separate unit</button>
                        <button type="button" onClick={() => setDismissedConflicts((prev) => [...prev, c.refillId])} className="min-h-11 px-3 rounded-lg font-semibold underline cursor-pointer">Keep both</button>
                      </span>
                    </div>
                  ))}

                  {/* Items List */}
                  <div className="flex-1 overflow-y-auto p-4 space-y-3 divide-y divide-[#e3e3e3]">
                    {cartItems.length === 0 ? (
                      <div className="h-full flex flex-col items-center justify-center text-center p-8 text-stone-500">
                        <ShoppingBag className="w-8 h-8 text-[#616161] mb-2" aria-hidden="true" />
                        <h3 className="text-sm font-semibold text-[#0a0a0a] mb-1">Your cart is empty</h3>
                        <p className="text-xs text-stone-400 max-w-xs mb-4">
                          Add a daily pack or a product to begin. This store is a simulation — nothing is charged or shipped.
                        </p>
                        <button
                          onClick={onClose}
                          className="px-4 py-2 bg-[#0a0a0a] text-white rounded-lg text-xs font-semibold hover:bg-[#e2452a] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                        >
                          Browse the store
                        </button>
                      </div>
                    ) : (
                      cartItems.map(item => {
                        const priced = breakdown.lines.find((line) => line.id === item.product.id);
                        return (
                          <div key={item.product.id} className="pt-3 first:pt-0 space-y-2">
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex-1">
                                <div className="flex items-center gap-1.5 mb-0.5">
                                  <span className="badge-clinical text-[10px]">
                                    {item.product.category}
                                  </span>
                                </div>
                                <h4 className="text-xs font-semibold text-[#0a0a0a] leading-snug">
                                  {item.product.name}
                                </h4>
                              </div>

                              <div className="text-right flex-shrink-0">
                                <span className="text-xs font-bold text-[#0a0a0a]">
                                  {priced ? fmt(priced.lineCents) : '—'}
                                </span>
                                {item.isSubscription && (
                                  <span className="block text-[10px] text-emerald-700 font-semibold">
                                    -15% Sub
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Subscription Cadence Selector */}
                            <div className="bg-white p-2 rounded-lg border border-[#e3e3e3] flex items-center justify-between text-xs">
                              <label className="flex items-center gap-2 cursor-pointer select-none">
                                <input
                                  type="checkbox"
                                  checked={item.isSubscription}
                                  onChange={(e) => onToggleSubscription(item.product.id, e.target.checked, item.frequency)}
                                  className="w-3.5 h-3.5 accent-orange-500 rounded"
                                />
                                <span className="text-[11px] font-medium text-[#0a0a0a] flex items-center gap-1">
                                  <Repeat className="w-3 h-3 text-stone-400" aria-hidden="true" />
                                  Auto-Delivery (Save 15%)
                                </span>
                              </label>

                              {item.isSubscription && (
                                <select
                                  value={item.frequency}
                                  onChange={(e) => onToggleSubscription(item.product.id, true, e.target.value as CartItem['frequency'])}
                                  aria-label={`Delivery frequency for ${item.product.name}`}
                                  className="text-[11px] bg-white border border-[#e3e3e3] rounded px-1.5 py-0.5 text-[#0a0a0a] focus:outline-none focus:ring-2 focus:ring-orange-500 cursor-pointer"
                                >
                                  <option value="30">Every 30 Days</option>
                                  <option value="45">Every 45 Days</option>
                                  <option value="60">Every 60 Days</option>
                                </select>
                              )}
                            </div>

                            {/* Quantity & Remove */}
                            <div className="flex items-center justify-between pt-0.5">
                              <div className="flex items-center border border-[#e3e3e3] rounded-md bg-white overflow-hidden">
                                <button
                                  onClick={() => onUpdateQuantity(item.product.id, Math.max(1, item.quantity - 1))}
                                  aria-label={`Decrease quantity of ${item.product.name}`}
                                  className="p-1 hover:bg-[#f4f4f4] text-stone-400 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                                >
                                  <Minus className="w-3 h-3" aria-hidden="true" />
                                </button>
                                <span className="px-2.5 text-xs font-mono text-[#0a0a0a]" aria-live="polite">
                                  {item.quantity}
                                </span>
                                <button
                                  onClick={() => onUpdateQuantity(item.product.id, item.quantity + 1)}
                                  aria-label={`Increase quantity of ${item.product.name}`}
                                  className="p-1 hover:bg-[#f4f4f4] text-stone-400 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                                >
                                  <Plus className="w-3 h-3" aria-hidden="true" />
                                </button>
                              </div>

                              <button
                                onClick={() => onRemoveItem(item.product.id)}
                                className="text-stone-500 hover:text-red-600 text-xs font-medium flex items-center gap-1 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 rounded"
                              >
                                <Trash2 className="w-3 h-3" aria-hidden="true" />
                                <span>Remove</span>
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Footer */}
                  {cartItems.length > 0 && (
                    <div className="bg-white border-t border-[#e3e3e3] p-4 space-y-3 flex-shrink-0">
                      <form onSubmit={handleApplyPromo} className="flex gap-2">
                        <div className="relative flex-1">
                          <label htmlFor="promo-input" className="sr-only">Promo code</label>
                          <Tag className="w-3.5 h-3.5 text-stone-500 absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                          <input
                            id="promo-input"
                            type="text"
                            value={promoCode}
                            onChange={(e) => setPromoCode(e.target.value)}
                            placeholder="Promo: LONGEVITY20"
                            className="w-full pl-8 pr-2 py-1.5 text-xs bg-white border border-[#e3e3e3] rounded-lg uppercase placeholder:normal-case focus:outline-none focus:ring-2 focus:ring-orange-500 font-mono"
                          />
                        </div>
                        <button
                          type="submit"
                          className="px-3 py-1.5 bg-[#0a0a0a] hover:bg-[#e2452a] text-white rounded-lg text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                        >
                          Apply
                        </button>
                      </form>

                      {promoMessage && (
                        <p className={cn(
                          "text-[11px] font-medium",
                          appliedDiscount > 0 ? "text-emerald-700" : "text-red-600"
                        )} role="status">
                          {promoMessage}
                        </p>
                      )}

                      <div className="space-y-1 text-xs text-stone-400">
                        <div className="flex justify-between">
                          <span>Subtotal</span>
                          <span className="font-semibold text-[#0a0a0a]">${subtotal.toFixed(2)}</span>
                        </div>
                        {appliedDiscount > 0 && (
                          <div className="flex justify-between text-emerald-700 font-medium">
                            <span>Discount ({(appliedDiscount * 100).toFixed(0)}%)</span>
                            <span>-${discountAmount.toFixed(2)}</span>
                          </div>
                        )}
                        <div className="flex justify-between">
                          <span>Cold-Chain Courier</span>
                          <span>{shippingCost === 0 ? <strong className="text-emerald-700">Free</strong> : `$${shippingCost.toFixed(2)}`}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Estimated Tax</span>
                          <span>${estimatedTax.toFixed(2)}</span>
                        </div>
                        <div className="flex justify-between text-sm font-bold text-[#0a0a0a] pt-2 border-t border-[#e3e3e3]">
                          <span>Total Due</span>
                          <span className="text-base">${grandTotal.toFixed(2)}</span>
                        </div>
                      </div>

                      {!authUser && !user.demo ? (
                        <p className="text-[11px] text-red-600 font-semibold p-2.5 rounded-lg border border-red-500/25 bg-red-500/10 text-center">
                          Sign in to place an order — your cart needs an account so it's saved and tracked.
                        </p>
                      ) : (
                        <button
                          onClick={() => setStep('address')}
                          className="w-full py-2.5 px-4 rounded-lg font-semibold text-xs btn-ink flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2"
                        >
                          <span>Checkout (${grandTotal.toFixed(2)})</span>
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}

                      <div className="flex items-center justify-center gap-4 text-[10px] text-stone-500">
                        <span className="flex items-center gap-1">
                          <ShieldCheck className="w-3 h-3 text-stone-400" aria-hidden="true" /> Test-mode checkout — no real charge
                        </span>
                      </div>
                    </div>
                  )}
                </>
              )}
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Confirmation Modal */}
      <AnimatePresence>
        {orderConfirmed && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs">
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              role="dialog"
              aria-modal="true"
              aria-labelledby="order-confirm-title"
              className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-[#e3e3e3] space-y-4"
            >
              <div className="w-10 h-10 bg-emerald-500/10 text-emerald-700 rounded-xl flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
              </div>

              <div className="text-center space-y-1">
                <h3 id="order-confirm-title" className="text-base font-bold text-[#0a0a0a]">
                  {user.demo ? "Demo order complete" : "Order placed"}
                </h3>
                <p className="text-xs text-stone-400">
                  Fulfillment is simulated here —
                  nothing ships and <strong>no charge was made</strong>.
                </p>
                <div className="inline-block bg-white text-[#0a0a0a] text-xs font-mono font-semibold px-2.5 py-0.5 rounded-md mt-1 border border-[#e3e3e3]">
                  Order #{orderConfirmed.orderNumber}
                </div>
              </div>

              <div className="bg-white rounded-xl p-3.5 border border-[#e3e3e3] space-y-2 text-xs">
                <div className="flex items-start gap-2">
                  <MapPin className="w-3.5 h-3.5 text-stone-400 flex-shrink-0 mt-0.5" aria-hidden="true" />
                  <span className="text-stone-400">{orderConfirmed.address}</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-[#e3e3e3]">
                  <span className="text-stone-400">Items:</span>
                  <span className="font-semibold text-[#0a0a0a]">{orderConfirmed.itemsCount}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-400">Payment:</span>
                  <span className="font-semibold text-amber-700">Simulated (test mode)</span>
                </div>
                <div className="flex justify-between font-bold text-[#0a0a0a] pt-1 border-t border-[#e3e3e3]">
                  <span>Order total:</span>
                  <span>${orderConfirmed.total}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-400">Saved to database:</span>
                  <span className={cn('font-semibold', orderConfirmed.persisted ? 'text-emerald-700' : 'text-red-600')}>
                    {orderConfirmed.persisted ? 'Yes — visible on your account' : 'No — demo mode only'}
                  </span>
                </div>
                <div className="flex justify-between pt-1 border-t border-[#e3e3e3]">
                  <span className="text-stone-400">Loyalty points:</span>
                  <span className="font-semibold text-emerald-700">
                    {orderConfirmed.pointsRedeemed > 0 ? `−${orderConfirmed.pointsRedeemed} redeemed • ` : ''}+{orderConfirmed.pointsEarned} earned
                  </span>
                </div>
                {orderConfirmed.subscriptionsStarted > 0 && (
                  <div className="flex justify-between">
                    <span className="text-stone-400">Auto-deliveries started:</span>
                    <span className="font-semibold text-[#0a0a0a]">{orderConfirmed.subscriptionsStarted} — manage them in Profile</span>
                  </div>
                )}
              </div>

              {orderConfirmed.notice && (
                <p role="status" className="text-[11px] text-amber-700 p-2.5 rounded-lg border border-amber-500/25 bg-amber-500/10">
                  {orderConfirmed.notice}
                </p>
              )}

              <button
                onClick={() => {
                  setOrderConfirmed(null);
                  onClose();
                }}
                className="w-full py-2 bg-[#0a0a0a] hover:bg-[#e2452a] text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
              >
                Return to Storefront
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
