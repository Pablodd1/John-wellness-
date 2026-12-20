import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useTransform,
} from 'motion/react';
import { ArrowLeftToLine, ArrowRightToLine, ChevronUp, LogOut, MessageSquare } from 'lucide-react';
import { UserProfile } from '../types';
import { cn } from '../lib/utils';
import { HumanAvatar } from './HumanAvatar';

/**
 * GlassNav — the floating capsule menu (≥1280px).
 *
 * Built on the technique shown in ofellipesales' "Menu de Vidro" reel: one width value
 * (rail 76px → open 288px) driven by a spring, and a `clip-path: path()` capsule whose
 * right edge is a Bézier. That edge starts with a velocity of its own, so it runs ahead
 * of the body and swings back — the "curved glass" moment. A highlight pill springs to
 * whichever row the pointer is on.
 *
 * The capsule is a transient overlay: it opens to pick a section and closes again
 * (selection, Escape, or a press outside), so page content never shifts.
 */

const RAIL_W = 76;
const OPEN_W = 288;
const RADIUS = RAIL_W / 2; // fully round end caps
const ROW = 44; // tile height (44px hit targets)
const CHILD_ROW = 38;
const PROFILE_H = 68; // profile row incl. its top spacing
const CARD_H = 100;
// Height budget of the capsule. The rail needs 11 rows × 48px and keeps them down to 790px;
// the open panel holds everything from 900px up (card included). Below 790px (small laptops)
// the rail keeps only the sections — the profile row and the sub-section icon arrive with the
// glass — and under 800px the tree starts folded so the list never has to scroll at rest.
const CARD_MIN_VIEWPORT_H = 900;
const COMPACT_VIEWPORT_H = 790;
const TREE_DEFAULT_OPEN_H = 800;

const PERSONA_CHIP: Record<UserProfile['lifestylePersona'], string> = {
  'Peak Endurance Athlete': 'Athlete',
  'High-Stress Executive / Zero-Time': 'Executive',
  'Biohacking Enthusiast': 'Biohacker',
  'Recreational Maintenance': 'Maintenance',
};

/** Capsule outline; `bow` offsets the right edge's control points (≈ that many px of curve at mid-height). */
function capsulePath(w: number, h: number, r: number, bow: number) {
  const k = 1.333;
  const a = r + (h - 2 * r) * 0.24;
  const b = r + (h - 2 * r) * 0.76;
  return [
    `M${r},0`,
    `H${w - r}`,
    `A${r},${r} 0 0 1 ${w},${r}`,
    `C${w - bow * k},${a} ${w - bow * k},${b} ${w},${h - r}`,
    `A${r},${r} 0 0 1 ${w - r},${h}`,
    `H${r}`,
    `A${r},${r} 0 0 1 0,${h - r}`,
    `V${r}`,
    `A${r},${r} 0 0 1 ${r},0`,
    'Z',
  ].join(' ');
}

const SPRING = { type: 'spring', visualDuration: 0.26, bounce: 0.15 } as const;
// The right edge is not given a target, it is given a shove: a lightly damped spring that
// peaks ≈15px past straight at ~100ms, swings ≈4px the other way at ~360ms and rests by ~750ms.
const EDGE_SPRING = { type: 'spring', stiffness: 170, damping: 10, mass: 1, restSpeed: 10, restDelta: 0.25 } as const;

export interface GlassNavItem {
  key: string;
  label: string;
  icon: React.ElementType;
  active: boolean;
  go: () => void;
  /** Shown as a rail icon only; lives under its parent's tree once the capsule is open. */
  nestedUnder?: string;
  children?: GlassNavItem[];
}

interface GlassNavProps {
  items: GlassNavItem[];
  user: UserProfile;
  email?: string | null;
  cartCount: number;
  cartTotal: number;
  onOpenCart: () => void;
  onAskAi: () => void;
  onSignOut: () => void;
  canSignOut: boolean;
  personaMenuOpen: boolean;
  onTogglePersona: () => void;
  renderPersonaMenu: (position: string) => React.ReactNode;
}

export function GlassNav({
  items,
  user,
  email,
  cartCount,
  cartTotal,
  onOpenCart,
  onAskAi,
  onSignOut,
  canSignOut,
  personaMenuOpen,
  onTogglePersona,
  renderPersonaMenu,
}: GlassNavProps) {
  const navRef = useRef<HTMLElement>(null);
  const rimRef = useRef<SVGPathElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const [open, setOpenState] = useState(false);
  const [viewportH, setViewportH] = useState(() => (typeof window === 'undefined' ? 0 : window.innerHeight));
  const [hovered, setHovered] = useState<string | null>(null);
  const [tip, setTip] = useState<{ label: string; y: number } | null>(null);
  const [treeOpen, setTreeOpen] = useState(true);
  const [overflowing, setOverflowing] = useState(false);
  // latest popup state for setOpen (it closes the popup together with the glass)
  const personaOpenRef = useRef(personaMenuOpen);
  useEffect(() => { personaOpenRef.current = personaMenuOpen; }, [personaMenuOpen]);

  // read by the transforms below, which evaluate once during render — so declared first
  const compact = viewportH < COMPACT_VIEWPORT_H;
  const gap = compact ? 2 : 4;

  const width = useMotionValue(RAIL_W);
  const bow = useMotionValue(0);
  // 0 = rail, 1 = open — labels and open-only rows fade in once the glass is mostly there
  const openness = useTransform(width, [RAIL_W + 56, OPEN_W - 28], [0, 1]);
  const nestedRowHeight = useTransform(openness, (t) => (compact ? 0 : (1 - t) * (ROW + gap)));
  const profileHeight = useTransform(openness, (t) => (compact ? t * PROFILE_H : PROFILE_H));
  const nestedRowOpacity = useTransform(openness, [0, 0.5], [1, 0]);
  // on short screens every pixel goes to the sections: no label row, tree starts folded
  const labelRowHeight = useTransform(openness, (t) => (compact ? 0 : t * 26));
  const cardHeight = useTransform(openness, (t) => t * (viewportH < CARD_MIN_VIEWPORT_H ? 0 : CARD_H));
  const childCount = items.find((i) => i.children?.length)?.children?.length ?? 0;

  // Redraw the capsule every frame the width or the bow moves; the same path rims it with light.
  const draw = useCallback(() => {
    const el = navRef.current;
    if (!el) return;
    const h = el.clientHeight;
    if (!h) return;
    const d = capsulePath(width.get(), h, RADIUS, bow.get());
    el.style.clipPath = `path('${d}')`;
    rimRef.current?.setAttribute('d', d);
  }, [width, bow]);

  useLayoutEffect(() => {
    const el = navRef.current;
    if (!el) return;
    const measure = () => {
      setViewportH(window.innerHeight);
      draw();
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [draw]);

  useMotionValueEvent(width, 'change', draw);
  useMotionValueEvent(bow, 'change', draw);

  // On short screens the open list continues below the dock (overlay scrollbars give no hint) — fade its last rows.
  useEffect(() => {
    const t = window.setTimeout(() => {
      const list = listRef.current;
      setOverflowing(!!list && list.scrollHeight > list.clientHeight + 1);
    }, 450);
    return () => window.clearTimeout(t);
  }, [open, treeOpen, compact, viewportH]);

  const setOpen = useCallback(
    (next: boolean) => {
      setOpenState(next);
      if (next) setTreeOpen(viewportH >= TREE_DEFAULT_OPEN_H);
      else {
        setTip(null);
        // the profile popup is drawn outside the glass — never leave it floating alone
        if (personaOpenRef.current) onTogglePersona();
      }
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        width.jump(next ? OPEN_W : RAIL_W);
        bow.jump(0);
        return;
      }
      animate(width, next ? OPEN_W : RAIL_W, { type: 'spring', visualDuration: 0.24, bounce: 0.12 });
      // opening: the edge runs ahead (outward) and swings back; closing: it leads inward.
      // Physics form on purpose — in this version of Motion a velocity passed with `bounce`
      // is discarded, which left the edge perfectly straight.
      animate(bow, 0, { ...EDGE_SPRING, velocity: next ? -320 : 320 });
    },
    [width, bow, onTogglePersona, viewportH],
  );

  const choose = (go?: () => void) => {
    go?.();
    setOpen(false);
  };

  // A press anywhere outside closes what is open: the capsule, or the profile popup.
  useEffect(() => {
    if (!open && !personaMenuOpen) return;
    const onPointer = (e: PointerEvent) => {
      if ((e.target as Element)?.closest('[role="menu"], [aria-haspopup="menu"]')) return;
      if (wrapRef.current && wrapRef.current.contains(e.target as Node)) return;
      if (open) setOpen(false); // also takes the profile popup with it
      else if (personaMenuOpen) onTogglePersona();
    };
    document.addEventListener('pointerdown', onPointer);
    return () => document.removeEventListener('pointerdown', onPointer);
  }, [open, personaMenuOpen, setOpen, onTogglePersona]);

  const topItems = items.filter((i) => !i.nestedUnder);
  const railOnlyItems = items.filter((i) => i.nestedUnder);
  const goHome = items.find((i) => i.key === 'marketplace')?.go;
  const chip = PERSONA_CHIP[user.lifestylePersona] ?? user.lifestylePersona;
  const handle = email && email.includes('@') ? email.toLowerCase() : `@${user.name.toLowerCase().replace(/\s+/g, '-')}`;

  // Rail tooltips live outside the clipped glass, so they are placed from the row's centre.
  const hoverIn = (key: string, label: string) => (e: React.FocusEvent<HTMLElement> | React.MouseEvent<HTMLElement>) => {
    setHovered(key);
    const nav = navRef.current;
    if (open || !nav) return;
    const r = e.currentTarget.getBoundingClientRect();
    const n = nav.getBoundingClientRect();
    setTip({ label, y: r.top - n.top + r.height / 2 });
  };
  const hoverOut = () => { setHovered(null); setTip(null); };

  const hoverPill = (rounded: string) => (
    <motion.span layoutId="glass-hover-pill" transition={SPRING} className={cn('pointer-events-none absolute inset-0 bg-white/10', rounded)} aria-hidden="true" />
  );

  const activeTile = (
    <motion.span layoutId="glass-active-tile" transition={{ type: 'spring', visualDuration: 0.3, bounce: 0.2 }} className="absolute inset-0 rounded-[14px] bg-[#e2452a]" aria-hidden="true" />
  );

  return (
    <div ref={wrapRef} className="hidden xl:block fixed left-3 top-3 bottom-3 z-[45]">
      <motion.nav
        ref={navRef}
        aria-label="Primary"
        initial={false}
        style={{ width }}
        className="glass-capsule absolute left-0 top-0 h-full"
        onKeyDown={(e) => {
          if (e.key === 'Escape' && open) {
            e.stopPropagation();
            setOpen(false);
          }
        }}
      >
        {/* rim light follows the same path as the clip */}
        <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
          <path ref={rimRef} fill="none" stroke="rgba(255,255,255,0.24)" strokeWidth="2" />
        </svg>

        <div className="relative flex h-full flex-col px-4 pt-3 pb-3">
          {/* Header: toggle tile · wordmark */}
          <div className="flex h-11 shrink-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setOpen(!open)}
              aria-expanded={open}
              aria-label={open ? 'Collapse menu' : 'Expand menu'}
              className="glass-tile glass-row relative grid h-11 w-11 shrink-0 place-items-center"
            >
              <ArrowRightToLine className="glass-fade absolute h-5 w-5" style={{ opacity: open ? 0 : 1 }} aria-hidden="true" />
              <ArrowLeftToLine className="glass-fade absolute h-5 w-5" style={{ opacity: open ? 1 : 0 }} aria-hidden="true" />
            </button>
            <motion.button
              type="button"
              tabIndex={open ? 0 : -1}
              onClick={() => choose(goHome)}
              aria-label="CuasarX home"
              style={{ opacity: openness }}
              className="glass-row min-w-0 flex-1 cursor-pointer text-left select-none"
            >
              <span className="block truncate text-[15px] font-semibold leading-tight tracking-[-0.03em] text-white">CuasarX</span>
              <span className="mt-0.5 block truncate font-mono text-[9px] font-medium uppercase text-[#a3a3a3]">Longevity by Keel</span>
            </motion.button>
          </div>

          {/* Profile */}
          <motion.div style={{ height: profileHeight }} className="shrink-0 overflow-hidden" aria-hidden={compact && !open}>
          <div className="flex h-[68px] items-center gap-3 border-b border-white/10 pb-2 pt-1.5">
            <button
              type="button"
              onClick={onTogglePersona}
              aria-expanded={personaMenuOpen}
              aria-haspopup="menu"
              aria-label={`Profile menu: ${user.name}`}
              tabIndex={compact && !open ? -1 : 0}
              className="relative h-11 w-11 shrink-0 cursor-pointer overflow-hidden rounded-[9999px]"
            >
              <HumanAvatar src={user.avatar} name={user.name} size={44} className="h-11 w-11" />
              <span className="absolute right-0 bottom-0 h-3 w-3 rounded-[9999px] border-2 border-[#1a1a1c] bg-emerald-400" aria-hidden="true" />
            </button>
            <motion.div style={{ opacity: openness }} className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate text-[17px] font-semibold leading-tight text-white">{user.name}</span>
                <span className="shrink-0 rounded-[9999px] bg-[#e2452a] px-2 py-0.5 font-mono text-[9.5px] font-semibold uppercase text-[#0a0a0a]">{chip}</span>
              </div>
              <div className="mt-1 truncate font-mono text-[11px] text-[#a3a3a3]">{handle}</div>
            </motion.div>
          </div>
          </motion.div>

          {/* Sections label */}
          <motion.div style={{ height: labelRowHeight, opacity: openness }} className="shrink-0 overflow-hidden" aria-hidden={!open}>
            <div className="flex items-center gap-3 pt-3 pb-0.5">
              <span className="font-mono text-[10px] font-medium uppercase text-[#8a8a8a]">Sections</span>
              <span className="h-px flex-1 bg-white/10" />
            </div>
          </motion.div>

          <div
            ref={listRef}
            className={cn('-mx-1 min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-1', open ? 'glass-scroll-open' : 'glass-scroll', overflowing && 'glass-scroll-fade')}
            onMouseLeave={() => { setHovered(null); setTip(null); }}
          >
            {topItems.map((item) => {
              const Icon = item.icon;
              const childActive = item.children?.some((c) => c.active) ?? false;
              const rowActive = item.active || childActive;
              // the tile lights up for the leaf — except when the compact rail has no row for it
              const tileActive = item.active || (compact && childActive);
              const treeOn = open && treeOpen && !!item.children?.length;
              return (
                <React.Fragment key={item.key}>
                  <div className="relative" style={{ height: ROW + gap }}>
                    <button
                      type="button"
                      onClick={() => {
                        if (item.children?.length && open) {
                          setTreeOpen((v) => !v);
                          if (!item.active) item.go();
                        } else {
                          choose(item.go);
                        }
                      }}
                      onMouseEnter={hoverIn(item.key, item.label)}
                      onFocus={hoverIn(item.key, item.label)}
                      onBlur={hoverOut}
                      aria-current={item.active ? 'page' : undefined}
                      aria-expanded={item.children?.length && open ? treeOn : undefined}
                      className="glass-row relative grid h-11 w-full grid-cols-[44px_minmax(0,1fr)_24px] items-center gap-3 rounded-[14px] text-left"
                    >
                      {hovered === item.key && hoverPill('rounded-[14px]')}
                      {rowActive && (
                        <motion.span
                          layoutId="glass-active-row"
                          transition={{ type: 'spring', visualDuration: 0.3, bounce: 0.12 }}
                          style={{ opacity: openness }}
                          className="pointer-events-none absolute inset-0 rounded-[14px] border border-white/10 bg-white/[0.08]"
                          aria-hidden="true"
                        />
                      )}
                      <span className="glass-tile relative grid h-11 w-11 place-items-center">
                        {tileActive && activeTile}
                        <Icon className={cn('relative h-5 w-5', tileActive ? 'text-white' : 'text-[#d4d4d4]')} strokeWidth={1.75} aria-hidden="true" />
                        {item.key === 'cart' && cartCount > 0 && (
                          <span className="absolute -top-1.5 -right-1.5 grid h-5 min-w-5 place-items-center rounded-[9999px] bg-[#e2452a] px-1 font-mono text-[10px] font-semibold leading-none text-[#0a0a0a]" aria-hidden="true">{cartCount}</span>
                        )}
                      </span>
                      <motion.span style={{ opacity: openness }} className={cn('min-w-0 truncate text-[15px]', rowActive ? 'font-semibold text-white' : 'font-medium text-[#e3e3e3]')}>
                        {item.label}
                      </motion.span>
                      <motion.span style={{ opacity: openness }} className="grid h-6 w-6 place-items-center text-[#a3a3a3]" aria-hidden="true">
                        {item.children?.length ? <ChevronUp className={cn('h-4 w-4 transition-transform duration-200', !treeOn && 'rotate-180')} /> : null}
                      </motion.span>
                    </button>
                  </div>

                  {/* Tree children (open state only) */}
                  {item.children?.length ? (
                    <motion.div
                      initial={false}
                      animate={{ height: treeOn ? childCount * CHILD_ROW : 0 }}
                      transition={{ type: 'spring', visualDuration: 0.3, bounce: 0.12 }}
                      style={{ opacity: openness }}
                      className="relative overflow-hidden"
                      aria-hidden={!treeOn}
                    >
                      <div className="absolute top-0 bottom-2 left-[23px] w-px bg-white/15" aria-hidden="true" />
                      {item.children.map((child) => (
                        <button
                          key={child.key}
                          type="button"
                          tabIndex={treeOn ? 0 : -1}
                          onClick={() => choose(child.go)}
                          onMouseEnter={() => setHovered(child.key)}
                          onFocus={() => setHovered(child.key)}
                          onBlur={() => setHovered(null)}
                          aria-current={child.active ? 'page' : undefined}
                          className="relative ml-[44px] flex h-[38px] w-[calc(100%-44px)] cursor-pointer items-center gap-3 rounded-[10px] pr-3 pl-2 text-left"
                        >
                          {hovered === child.key && hoverPill('rounded-[10px]')}
                          <span className={cn('h-1.5 w-1.5 shrink-0 rounded-[9999px]', child.active ? 'bg-[#e2452a]' : 'bg-[#7a7a7a]')} aria-hidden="true" />
                          <span className={cn('truncate text-[14px]', child.active ? 'font-semibold text-white' : 'font-medium text-[#bdbdbd]')}>{child.label}</span>
                        </button>
                      ))}
                    </motion.div>
                  ) : null}
                </React.Fragment>
              );
            })}

            {/* Rows that move into the tree once open keep a rail icon of their own */}
            {railOnlyItems.map((item) => {
              const Icon = item.icon;
              return (
                <motion.div key={item.key} style={{ height: nestedRowHeight, opacity: nestedRowOpacity }} className="relative overflow-hidden" aria-hidden={open || compact}>
                  <button
                    type="button"
                    tabIndex={open || compact ? -1 : 0}
                    onClick={() => choose(item.go)}
                    onMouseEnter={hoverIn(item.key, item.label)}
                    onFocus={hoverIn(item.key, item.label)}
                    onBlur={hoverOut}
                    aria-current={item.active ? 'page' : undefined}
                    className="glass-row relative grid h-11 w-11 cursor-pointer place-items-center rounded-[14px]"
                  >
                    {hovered === item.key && hoverPill('rounded-[14px]')}
                    <span className="glass-tile relative grid h-11 w-11 place-items-center">
                      {item.active && activeTile}
                      <Icon className={cn('relative h-5 w-5', item.active ? 'text-white' : 'text-[#d4d4d4]')} strokeWidth={1.75} aria-hidden="true" />
                    </span>
                  </button>
                </motion.div>
              );
            })}
          </div>

          {/* Cart card (open state only) */}
          <motion.div style={{ height: cardHeight, opacity: openness }} className="relative shrink-0 overflow-hidden" aria-hidden={!open}>
            <button
              type="button"
              tabIndex={open ? 0 : -1}
              onClick={() => choose(cartCount > 0 ? onOpenCart : goHome)}
              className="glass-row absolute inset-x-0 top-1.5 flex h-[92px] cursor-pointer flex-col justify-between rounded-[14px] bg-[#f4f2ea] p-3.5 text-left text-[#0a0a0a]"
            >
              <span className="font-mono text-[10px] font-medium uppercase text-[#616161]">Cart · {cartCount} {cartCount === 1 ? 'item' : 'items'}</span>
              <span className="text-[22px] font-semibold leading-none tracking-[-0.02em]">{cartCount > 0 ? `$${cartTotal.toFixed(2)}` : 'Your cart is empty'}</span>
              <span className="flex items-center justify-between font-mono text-[10px] font-medium uppercase">
                <span className="text-[#616161]">{cartCount > 0 ? 'Ready for checkout' : 'Browse the marketplace'}</span>
                <span className="text-[#c9371d]">{cartCount > 0 ? 'Review' : 'Go'} ›</span>
              </span>
            </button>
          </motion.div>

          {/* Dock: the AI assistant (the one action the section list lacks) + sign out */}
          <div className="mt-2 shrink-0">
            <div className="relative" style={{ height: ROW }}>
              <button
                type="button"
                onClick={() => choose(onAskAi)}
                onMouseEnter={hoverIn('ai', 'Ask CuasarX AI')}
                onFocus={hoverIn('ai', 'Ask CuasarX AI')}
                onBlur={hoverOut}
                aria-label="Ask CuasarX AI"
                className="glass-row relative grid h-11 w-full cursor-pointer grid-cols-[44px_minmax(0,1fr)] items-center gap-3 rounded-[14px] text-left"
              >
                {hovered === 'ai' && hoverPill('rounded-[14px]')}
                <span className="relative grid h-11 w-11 place-items-center rounded-[14px] bg-[#f4f2ea] text-[#0a0a0a]">
                  <MessageSquare className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                  <span className="absolute -top-1 -right-1 h-3 w-3 rounded-[9999px] border-2 border-[#1a1a1c] bg-[#e2452a]" aria-hidden="true" />
                </span>
                <motion.span style={{ opacity: openness }} className="text-[15px] font-medium text-[#e3e3e3]">
                  CuasarX AI <span className="font-mono text-[12px] text-[#a3a3a3]">· ask</span>
                </motion.span>
              </button>
            </div>
            <div className="relative" style={{ height: ROW }}>
              <button
                type="button"
                disabled={!canSignOut}
                onClick={() => { setOpen(false); onSignOut(); }}
                onMouseEnter={hoverIn('signout', 'Sign out')}
                onFocus={hoverIn('signout', 'Sign out')}
                onBlur={hoverOut}
                aria-label="Sign out"
                className={cn('glass-row relative grid h-11 w-full cursor-pointer grid-cols-[44px_minmax(0,1fr)] items-center gap-3 rounded-[14px] text-left', !canSignOut && 'pointer-events-none opacity-40')}
              >
                {hovered === 'signout' && hoverPill('rounded-[14px]')}
                <span className="glass-tile grid h-11 w-11 place-items-center">
                  <LogOut className="h-5 w-5 text-[#d4d4d4]" strokeWidth={1.75} aria-hidden="true" />
                </span>
                <motion.span style={{ opacity: openness }} className="text-[15px] font-medium text-[#e3e3e3]">Sign out</motion.span>
              </button>
            </div>
          </div>
        </div>
      </motion.nav>

      {/* Rail tooltips and the profile popup sit outside the clipped glass */}
      <AnimatePresence>
        {tip && !open && !personaMenuOpen && (
          <motion.div
            key="glass-tip"
            initial={{ opacity: 0, x: -6, y: '-50%', scale: 0.96 }}
            animate={{ opacity: 1, x: 0, y: '-50%', scale: 1 }}
            exit={{ opacity: 0, x: -4, y: '-50%' }}
            transition={{ duration: 0.14 }}
            className="pointer-events-none absolute z-10"
            style={{ left: RAIL_W + 8, top: tip.y }}
          >
            <span className="block rounded-[9999px] border border-white/10 bg-[#141414]/95 px-3 py-1.5 text-xs font-medium whitespace-nowrap text-white">{tip.label}</span>
          </motion.div>
        )}
      </AnimatePresence>
      {personaMenuOpen && renderPersonaMenu(cn('absolute z-20 w-64', open ? 'left-4 top-[122px]' : 'left-[88px] top-[76px]'))}
    </div>
  );
}
