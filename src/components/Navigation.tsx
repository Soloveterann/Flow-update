import {useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent} from 'react';
import {Moon, Palette, Settings, Sun} from 'lucide-react';
import {getThemeDefinition} from '../data/themes';
import {playHapticTick} from '../domain/sound';
import {F2L_THEME_SHEET_EVENT, useF2LPWA} from '../hooks/usePwa';
import {useHapticEnabled} from '../state/HapticContext';
import type {ColorMode, PageId, ThemeId} from '../types';
import {BrandLogo} from './BrandLogo';
import {DesktopThemeMenu} from './DesktopThemeMenu';

export interface NavItem {
  id: 'home' | 'cases' | 'practice';
  label: string;
}

export const NAV_ITEMS: NavItem[] = [
  {id: 'home', label: 'Home'},
  {id: 'cases', label: 'Cases'},
  {id: 'practice', label: 'Practice'},
];

type HeaderActionId = 'mode' | 'theme' | 'settings';
const HEADER_ACTION_IDS: HeaderActionId[] = ['mode', 'theme', 'settings'];
const DRAG_THRESHOLD_PX = 4;

function rubberBand(overshoot: number, limit = 10): number {
  const c = 0.52;
  const abs = Math.abs(overshoot);
  const damped = (abs * limit * c) / (limit + c * abs);
  return overshoot < 0 ? -damped : damped;
}

export function PwaHeaderInstallButton() {
  const {isInstalled, isInstallable, isIOS, triggerInstall} = useF2LPWA();
  if (isInstalled || (!isInstallable && !isIOS)) return null;

  return (
    <button
      type="button"
      onClick={triggerInstall}
      aria-label={isIOS ? 'Install F2L Flow on iPhone' : 'Install F2L Flow app'}
      className="pwa-hdr-btn t-btn-accent-soft min-h-[44px]"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2.1}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="w-3.5 h-3.5 shrink-0"
        aria-hidden="true"
      >
        {isIOS ? (
          <>
            <path d="M12 3v12" />
            <path d="m8 7 4-4 4 4" />
            <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
          </>
        ) : (
          <>
            <path d="M12 3v12" />
            <path d="m7 11 5 5 5-5" />
            <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
          </>
        )}
      </svg>
      <span className="pwa-hdr-lbl">Install</span>
    </button>
  );
}

export interface HeaderProps {
  currentPage: PageId;
  theme: ThemeId;
  colorMode: ColorMode;
  onNavigate: (page: PageId) => void;
  onSelectTheme: (theme: ThemeId) => void;
  onSelectColorMode: (mode: ColorMode) => void;
  onToggleColorMode: () => void;
  onOpenShortcuts?: () => void;
}

export function Header({
  currentPage,
  theme,
  colorMode,
  onNavigate,
  onSelectTheme,
  onSelectColorMode,
  onToggleColorMode,
}: HeaderProps) {
  const activeTab = currentPage === 'guide' ? 'cases' : currentPage;
  const hapticsOn = useHapticEnabled();
  const [menuOpen, setMenuOpen] = useState(false);
  const [previewAction, setPreviewAction] = useState<HeaderActionId | null>(null);
  const lastThumbRef = useRef({x: 0, width: 0, visible: false});

  const menuWrapRef = useRef<HTMLDivElement | null>(null);
  const capsuleRef = useRef<HTMLDivElement | null>(null);
  const thumbRef = useRef<HTMLSpanElement | null>(null);
  const actionRefs = useRef<Record<HeaderActionId, HTMLButtonElement | null>>({
    mode: null,
    theme: null,
    settings: null,
  });
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    moved: boolean;
    activeId: HeaderActionId;
  } | null>(null);
  const suppressClickRef = useRef(false);

  const themeDef = getThemeDefinition(theme);
  const isSettingsPage = currentPage === 'settings';
  const displayedAction: HeaderActionId | null =
    previewAction ?? (menuOpen ? 'theme' : isSettingsPage ? 'settings' : null);

  const triggerAction = useCallback(
    (id: HeaderActionId) => {
      if (id === 'mode') {
        onToggleColorMode();
      } else if (id === 'theme') {
        if (typeof window !== 'undefined' && window.innerWidth < 768) {
          setMenuOpen(false);
          window.dispatchEvent(new CustomEvent(F2L_THEME_SHEET_EVENT));
        } else {
          setMenuOpen(v => !v);
        }
      } else if (id === 'settings') {
        setMenuOpen(false);
        onNavigate('settings');
      }
    },
    [onNavigate, onToggleColorMode],
  );

  const paintCapsuleThumb = useCallback((next: {x: number; width: number; visible: boolean}, lift = false) => {
    lastThumbRef.current = next;
    const el = thumbRef.current;
    if (!el) return;
    el.style.width = `${next.width}px`;
    el.style.transform = `translate3d(${next.x}px, 0, 0)${lift ? ' scale(1.04)' : ''}`;
    el.style.opacity = next.visible ? '1' : '0';
    el.classList.toggle('is-dragging', lift);
  }, []);

  const measureThumb = useCallback(() => {
    if (dragRef.current?.moved) return;
    const btn = displayedAction ? actionRefs.current[displayedAction] : null;
    if (!btn) {
      if (lastThumbRef.current.visible) {
        paintCapsuleThumb({...lastThumbRef.current, visible: false}, false);
      }
      return;
    }
    const x = btn.offsetLeft;
    const width = btn.offsetWidth;
    const prev = lastThumbRef.current;
    if (prev.visible && Math.abs(prev.x - x) < 0.25 && Math.abs(prev.width - width) < 0.25) {
      return;
    }
    paintCapsuleThumb({x, width, visible: true}, false);
  }, [displayedAction, paintCapsuleThumb]);

  useLayoutEffect(() => {
    measureThumb();
  }, [measureThumb, themeDef.name]);

  useEffect(() => {
    const capsule = capsuleRef.current;
    if (!capsule || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measureThumb());
    ro.observe(capsule);
    HEADER_ACTION_IDS.forEach(id => {
      const el = actionRefs.current[id];
      if (el) ro.observe(el);
    });
    return () => ro.disconnect();
  }, [measureThumb]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (ev: PointerEvent) => {
      if (menuWrapRef.current && ev.target instanceof Node && !menuWrapRef.current.contains(ev.target)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const findActionAtClientX = (clientX: number): HeaderActionId => {
    let bestId: HeaderActionId = 'theme';
    let bestDist = Infinity;
    for (const id of HEADER_ACTION_IDS) {
      const btn = actionRefs.current[id];
      if (!btn) continue;
      const rect = btn.getBoundingClientRect();
      if (clientX >= rect.left && clientX <= rect.right) return id;
      const dist = Math.abs(clientX - (rect.left + rect.width * 0.5));
      if (dist < bestDist) {
        bestDist = dist;
        bestId = id;
      }
    }
    return bestId;
  };

  const computeCapsuleThumb = (localX: number) => {
    const rects = HEADER_ACTION_IDS.map(id => {
      const btn = actionRefs.current[id];
      return btn
        ? {id, left: btn.offsetLeft, width: btn.offsetWidth, center: btn.offsetLeft + btn.offsetWidth * 0.5}
        : null;
    }).filter((r): r is {id: HeaderActionId; left: number; width: number; center: number} => r !== null);
    if (rects.length === 0) return null;
    const first = rects[0];
    const last = rects[rects.length - 1];
    if (localX <= first.center) {
      return {x: first.left + rubberBand(localX - first.center, 8), width: first.width, visible: true};
    }
    if (localX >= last.center) {
      return {x: last.left + rubberBand(localX - last.center, 8), width: last.width, visible: true};
    }
    for (let i = 0; i < rects.length - 1; i += 1) {
      const a = rects[i];
      const b = rects[i + 1];
      if (localX >= a.center && localX <= b.center) {
        const t = (localX - a.center) / Math.max(1, b.center - a.center);
        const width = a.width + (b.width - a.width) * t;
        return {x: localX - width * 0.5, width, visible: true};
      }
    }
    return {x: first.left, width: first.width, visible: true};
  };

  const handleCapsulePointerDown = (ev: ReactPointerEvent<HTMLDivElement>) => {
    if (ev.button !== 0 && ev.pointerType === 'mouse') return;
    dragRef.current = {
      pointerId: ev.pointerId,
      startX: ev.clientX,
      moved: false,
      activeId: findActionAtClientX(ev.clientX),
    };
  };

  const handleCapsulePointerMove = (ev: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const capsule = capsuleRef.current;
    if (!drag || !capsule || drag.pointerId !== ev.pointerId) return;
    if (!drag.moved && Math.abs(ev.clientX - drag.startX) >= DRAG_THRESHOLD_PX) {
      drag.moved = true;
      setPreviewAction(drag.activeId);
      try {
        ev.currentTarget.setPointerCapture(ev.pointerId);
      } catch {
        // ignore
      }
    }
    if (!drag.moved) return;
    const rect = capsule.getBoundingClientRect();
    const liveThumb = computeCapsuleThumb(ev.clientX - rect.left);
    if (liveThumb) paintCapsuleThumb(liveThumb, true);
    const nextId = findActionAtClientX(ev.clientX);
    if (nextId !== drag.activeId) {
      drag.activeId = nextId;
      setPreviewAction(nextId);
      playHapticTick(hapticsOn, 7);
    }
  };

  const finishCapsuleDrag = (ev: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== ev.pointerId) return;
    const targetId = drag.activeId;
    const wasMoved = drag.moved;
    dragRef.current = null;
    if (wasMoved) {
      try {
        ev.currentTarget.releasePointerCapture(ev.pointerId);
      } catch {
        // ignore
      }
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
      setPreviewAction(null);
      const snapBtn = actionRefs.current[targetId];
      if (snapBtn && !cancelled) {
        paintCapsuleThumb({x: snapBtn.offsetLeft, width: snapBtn.offsetWidth, visible: true}, false);
      } else {
        thumbRef.current?.classList.remove('is-dragging');
      }
      if (!cancelled) {
        playHapticTick(hapticsOn, 8);
        triggerAction(targetId);
      }
    }
  };

  return (
    <header className="t-nav h-14">
      <div className="max-w-5xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          aria-label="F2L Flow Home"
          className="inline-flex items-center min-h-[44px] shrink-0 cursor-pointer rounded-md"
        >
          <BrandLogo variant="nav" theme={theme} />
        </button>

        <nav className="hidden md:flex items-center gap-6" aria-label="Main navigation">
          {NAV_ITEMS.map(item => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                aria-current={active ? 'page' : undefined}
                className="relative min-h-[44px] inline-flex items-center px-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                style={{color: active ? 'var(--t-nav-text)' : 'var(--t-nav-muted)'}}
              >
                {item.label}
                {active && (
                  <span
                    className="absolute inset-x-0 bottom-0 h-0.5"
                    style={{backgroundColor: 'var(--t-accent)'}}
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 shrink-0" ref={menuWrapRef}>
          <PwaHeaderInstallButton />

          <div className="relative">
            <div
              ref={capsuleRef}
              role="group"
              aria-label="Appearance and settings"
              className="hdr-action-capsule"
              onPointerDown={handleCapsulePointerDown}
              onPointerMove={handleCapsulePointerMove}
              onPointerUp={ev => finishCapsuleDrag(ev, false)}
              onPointerCancel={ev => finishCapsuleDrag(ev, true)}
            >
              <span
                ref={thumbRef}
                aria-hidden="true"
                className={`hdr-action-thumb ${
                  displayedAction === 'settings' && !previewAction ? 'is-settings' : ''
                }`}
                style={{opacity: 0}}
              />

              <button
                ref={el => {
                  actionRefs.current.mode = el;
                }}
                type="button"
                onClick={() => {
                  if (suppressClickRef.current) return;
                  playHapticTick(hapticsOn, 7);
                  triggerAction('mode');
                }}
                aria-label={colorMode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                title={colorMode === 'dark' ? 'Switch to Light mode' : 'Switch to Dark mode'}
                className={`hdr-action-btn ${previewAction === 'mode' ? 'is-preview' : ''}`}
              >
                {colorMode === 'dark' ? (
                  <Sun className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
                ) : (
                  <Moon className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
                )}
              </button>

              <button
                ref={el => {
                  actionRefs.current.theme = el;
                }}
                type="button"
                onClick={() => {
                  if (suppressClickRef.current) return;
                  playHapticTick(hapticsOn, 7);
                  triggerAction('theme');
                }}
                aria-expanded={menuOpen}
                aria-haspopup="dialog"
                aria-label={`Theme: ${themeDef.name} (${colorMode}). Switch visual theme`}
                title={`Theme: ${themeDef.name}`}
                className={`hdr-action-btn lg:px-3 ${
                  previewAction === 'theme' || menuOpen ? 'is-preview' : ''
                }`}
              >
                <Palette className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
                <span className="hidden lg:inline max-w-[100px] truncate">{themeDef.name}</span>
              </button>

              <button
                ref={el => {
                  actionRefs.current.settings = el;
                }}
                type="button"
                onClick={() => {
                  if (suppressClickRef.current) return;
                  playHapticTick(hapticsOn, 7);
                  triggerAction('settings');
                }}
                aria-label="Settings"
                aria-current={isSettingsPage ? 'page' : undefined}
                title="Settings"
                className={`hdr-action-btn ${
                  previewAction === 'settings'
                    ? 'is-preview'
                    : isSettingsPage
                      ? 'is-settings-active'
                      : ''
                }`}
              >
                <Settings className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
              </button>
            </div>

            {menuOpen && (
              <DesktopThemeMenu
                theme={theme}
                colorMode={colorMode}
                onSelectTheme={onSelectTheme}
                onSelectColorMode={onSelectColorMode}
                onClose={() => setMenuOpen(false)}
              />
            )}
          </div>
        </div>
      </div>
    </header>
  );
}

export function MobileNav({currentPage, onNavigate}: {currentPage: PageId; onNavigate: (page: PageId) => void}) {
  const active = currentPage === 'guide' ? 'cases' : currentPage;
  const activeIdx = NAV_ITEMS.findIndex(item => item.id === active);
  const hapticsOn = useHapticEnabled();

  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const navRef = useRef<HTMLElement | null>(null);
  const pillRef = useRef<HTMLSpanElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    moved: boolean;
    idx: number;
  } | null>(null);
  const suppressClickRef = useRef(false);

  const displayedIdx = dragIdx !== null ? dragIdx : activeIdx;

  const findIndexAtClientX = (clientX: number): number => {
    const nav = navRef.current;
    if (!nav) return 0;
    const rect = nav.getBoundingClientRect();
    const rel = Math.max(0, Math.min(rect.width - 1, clientX - rect.left));
    return Math.min(NAV_ITEMS.length - 1, Math.floor((rel / Math.max(1, rect.width)) * NAV_ITEMS.length));
  };

  const computeDragPct = (clientX: number): number => {
    const nav = navRef.current;
    if (!nav) return Math.max(0, activeIdx) * 100;
    const rect = nav.getBoundingClientRect();
    const slotW = Math.max(1, rect.width / NAV_ITEMS.length);
    const rawPct = ((clientX - rect.left - slotW * 0.5) / slotW) * 100;
    const maxPct = (NAV_ITEMS.length - 1) * 100;
    if (rawPct < 0) return rubberBand(rawPct, 18);
    if (rawPct > maxPct) return maxPct + rubberBand(rawPct - maxPct, 18);
    return rawPct;
  };

  const handlePointerDown = (ev: ReactPointerEvent<HTMLElement>) => {
    if (ev.button !== 0 && ev.pointerType === 'mouse') return;
    dragRef.current = {
      pointerId: ev.pointerId,
      startX: ev.clientX,
      moved: false,
      idx: findIndexAtClientX(ev.clientX),
    };
  };

  const paintMobilePill = (pct: number | null, lift: boolean) => {
    const pill = pillRef.current;
    if (!pill) return;
    if (pct === null) {
      pill.style.opacity = '0';
      pill.classList.remove('is-dragging');
      return;
    }
    pill.style.opacity = '1';
    pill.style.transform = `translate3d(${pct}%, 0, 0)${lift ? ' scale(1.035)' : ''}`;
    pill.classList.toggle('is-dragging', lift);
  };

  useLayoutEffect(() => {
    if (dragRef.current?.moved) return;
    paintMobilePill(displayedIdx >= 0 ? displayedIdx * 100 : null, false);
  }, [displayedIdx]);

  const handlePointerMove = (ev: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== ev.pointerId) return;
    if (!drag.moved && Math.abs(ev.clientX - drag.startX) >= DRAG_THRESHOLD_PX) {
      drag.moved = true;
      setDragIdx(drag.idx);
      paintMobilePill(computeDragPct(ev.clientX), true);
      try {
        ev.currentTarget.setPointerCapture(ev.pointerId);
      } catch {
        // ignore
      }
    }
    if (!drag.moved) return;
    paintMobilePill(computeDragPct(ev.clientX), true);
    const nextIdx = findIndexAtClientX(ev.clientX);
    if (nextIdx !== drag.idx) {
      drag.idx = nextIdx;
      setDragIdx(nextIdx);
      playHapticTick(hapticsOn, 7);
    }
  };

  const finishDrag = (ev: ReactPointerEvent<HTMLElement>, cancelled: boolean) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== ev.pointerId) return;
    const wasMoved = drag.moved;
    const targetIdx = drag.idx;
    dragRef.current = null;
    if (wasMoved) {
      try {
        ev.currentTarget.releasePointerCapture(ev.pointerId);
      } catch {
        // ignore
      }
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
      setDragIdx(null);
      const snapIdx = !cancelled ? targetIdx : activeIdx;
      paintMobilePill(snapIdx >= 0 ? snapIdx * 100 : null, false);
      if (!cancelled) {
        const target = NAV_ITEMS[targetIdx];
        if (target && target.id !== active) {
          onNavigate(target.id);
        }
      }
    }
  };

  const renderIcon = (id: NavItem['id']) => {
    const common = {viewBox: '0 0 24 24', fill: 'currentColor', className: 'mb-nav-ico', 'aria-hidden': true as const};
    if (id === 'home') {
      return (
        <svg {...common}>
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M11.2 2.9a1.25 1.25 0 0 1 1.6 0l8.35 7.15a1 1 0 0 1-.65 1.76H19v7.44A1.75 1.75 0 0 1 17.25 21H6.75A1.75 1.75 0 0 1 5 19.25v-7.44H3.5a1 1 0 0 1-.65-1.76L11.2 2.9ZM9.6 15.2a2.4 2.4 0 0 1 4.8 0V21H9.6v-5.8Z"
          />
        </svg>
      );
    }
    if (id === 'practice') {
      return (
        <svg {...common}>
          <path d="M9 2a1 1 0 0 0 0 2h2v1.07A7.5 7.5 0 0 0 4.5 12.5a7.5 7.5 0 1 0 15 0 7.46 7.46 0 0 0-1.7-4.76l1.02-1.02a1 1 0 1 0-1.42-1.42l-1.06 1.06A7.46 7.46 0 0 0 13 5.07V4h2a1 1 0 1 0 0-2H9Zm3 6a1 1 0 0 1 1 1v3.38l2.12 1.27a1 1 0 1 1-1.04 1.7l-2.6-1.56A1 1 0 0 1 11 13V9a1 1 0 0 1 1-1Z" />
        </svg>
      );
    }
    return (
      <svg {...common}>
        <path d="M11.34 4.18a1.5 1.5 0 0 1 1.32 0l8.65 4.22a.78.78 0 0 1 0 1.4l-8.65 4.22a1.5 1.5 0 0 1-1.32 0L5.3 11.08v4.24a1.45 1.45 0 0 1 .7 1.24v1.19a1 1 0 1 1-2 0v-1.19a1.45 1.45 0 0 1 .7-1.24v-4.53l-2.01-.99a.78.78 0 0 1 0-1.4l8.65-4.22Z" />
        <path d="M6.8 13.02 10.9 15a2.5 2.5 0 0 0 2.2 0l4.1-1.98v3.78c0 .54-.32 1.03-.82 1.24-1.36.57-2.85.91-4.38.91s-3.02-.34-4.38-.91a1.34 1.34 0 0 1-.82-1.24v-3.78Z" />
      </svg>
    );
  };

  return (
    <div className="mb-nav-wrap">
      <nav
        ref={navRef}
        aria-label="Mobile navigation"
        className="mb-nav"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={ev => finishDrag(ev, false)}
        onPointerCancel={ev => finishDrag(ev, true)}
      >
        <span
          ref={pillRef}
          className="mb-nav-pill"
          aria-hidden="true"
          style={
            displayedIdx >= 0
              ? {transform: `translate3d(${displayedIdx * 100}%, 0, 0)`, opacity: 1}
              : {opacity: 0}
          }
        />
        {NAV_ITEMS.map((item, idx) => {
          const on = displayedIdx === idx;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (suppressClickRef.current) return;
                if (item.id !== active || item.id === 'cases') {
                  playHapticTick(hapticsOn, 7);
                  onNavigate(item.id);
                }
              }}
              aria-current={active === item.id ? 'page' : undefined}
              className={`mb-nav-btn${on ? ' is-active' : ''}`}
            >
              {renderIcon(item.id)}
              <span className="mb-nav-lbl">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
