import {useEffect, useRef, useState} from 'react';
import {Moon, Palette, Settings, Sun} from 'lucide-react';
import {getGlassLabel, getThemeDefinition, isSolidTheme} from '../data/themes';
import {F2L_THEME_SHEET_EVENT, useF2LPWA} from '../hooks/usePwa';
import type {ColorMode, PageId, ThemeId} from '../types';
import {BrandLogo} from './BrandLogo';
import {DesktopThemeMenu} from './DesktopThemeMenu';

export interface NavItem {
  id: 'home' | 'cases' | 'finger-tricks';
  label: string;
}

export const NAV_ITEMS: NavItem[] = [
  {id: 'home', label: 'Home'},
  {id: 'cases', label: 'Cases'},
  {id: 'finger-tricks', label: 'Finger Tricks'},
];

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
  glassLevel: number;
  onNavigate: (page: PageId) => void;
  onSelectTheme: (theme: ThemeId) => void;
  onSelectColorMode: (mode: ColorMode) => void;
  onToggleColorMode: () => void;
  onChangeGlassLevel: (level: number) => void;
  onOpenShortcuts?: () => void;
}

export function Header({
  currentPage,
  theme,
  colorMode,
  glassLevel: rawGlassLevel,
  onNavigate,
  onSelectTheme,
  onSelectColorMode,
  onToggleColorMode,
  onChangeGlassLevel,
}: HeaderProps) {
  const activeTab = currentPage === 'guide' ? 'cases' : currentPage;
  const [menuOpen, setMenuOpen] = useState(false);
  const menuWrapRef = useRef<HTMLDivElement | null>(null);

  const themeDef = getThemeDefinition(theme);
  const palette = themeDef.palettes[colorMode];
  const glassLevel = isSolidTheme(theme) ? 0 : rawGlassLevel;
  const glassLabel = getGlassLabel(glassLevel);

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

  return (
    <header className="t-nav sticky top-0 z-30 h-14 border-b">
      <div className="max-w-5xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          aria-label="F2L Flow Home"
          className="inline-flex items-center min-h-[44px] shrink-0 cursor-pointer rounded-md"
        >
          <BrandLogo variant="nav" />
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

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleColorMode}
            aria-label={colorMode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={colorMode === 'dark' ? 'Switch to Light mode' : 'Switch to Dark mode'}
            className="t-btn-secondary w-10 h-10 min-w-[44px] min-h-[44px] inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            {colorMode === 'dark' ? <Sun className="w-4 h-4" aria-hidden="true" /> : <Moon className="w-4 h-4" aria-hidden="true" />}
          </button>

          <div className="relative" ref={menuWrapRef}>
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined' && window.innerWidth < 768) {
                  setMenuOpen(false);
                  window.dispatchEvent(new CustomEvent(F2L_THEME_SHEET_EVENT));
                } else {
                  setMenuOpen(v => !v);
                }
              }}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              aria-label={`Theme: ${themeDef.name} (${colorMode}, ${glassLabel}). Switch visual theme`}
              title={`Theme: ${themeDef.name}`}
              className="t-btn-secondary inline-flex items-center gap-1.5 px-2.5 h-10 min-w-[44px] min-h-[44px] text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span
                className="w-2.5 h-2.5 rounded-full border border-black/20 shrink-0"
                style={{backgroundColor: palette.accent}}
                aria-hidden="true"
              />
              <Palette className="w-3.5 h-3.5 opacity-80" aria-hidden="true" />
              <span className="hidden lg:inline max-w-[100px] truncate">{themeDef.name}</span>
            </button>

            {menuOpen && (
              <DesktopThemeMenu
                theme={theme}
                colorMode={colorMode}
                glassLevel={rawGlassLevel}
                onSelectTheme={onSelectTheme}
                onSelectColorMode={onSelectColorMode}
                onChangeGlassLevel={onChangeGlassLevel}
                onClose={() => setMenuOpen(false)}
              />
            )}
          </div>

          <PwaHeaderInstallButton />

          <button
            type="button"
            onClick={() => onNavigate('settings')}
            aria-label="Settings"
            aria-current={currentPage === 'settings' ? 'page' : undefined}
            title="Settings"
            className={`inline-flex items-center justify-center w-10 h-10 min-w-[44px] min-h-[44px] shrink-0 cursor-pointer ${
              currentPage === 'settings' ? 't-btn-primary' : 't-btn-secondary'
            }`}
          >
            <Settings className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}

export function MobileNav({currentPage, onNavigate}: {currentPage: PageId; onNavigate: (page: PageId) => void}) {
  const active = currentPage === 'guide' ? 'cases' : currentPage;
  const activeIdx = NAV_ITEMS.findIndex(item => item.id === active);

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
    if (id === 'cases') {
      return (
        <svg {...common}>
          <path d="M11.34 4.18a1.5 1.5 0 0 1 1.32 0l8.65 4.22a.78.78 0 0 1 0 1.4l-8.65 4.22a1.5 1.5 0 0 1-1.32 0L5.3 11.08v4.24a1.45 1.45 0 0 1 .7 1.24v1.19a1 1 0 1 1-2 0v-1.19a1.45 1.45 0 0 1 .7-1.24v-4.53l-2.01-.99a.78.78 0 0 1 0-1.4l8.65-4.22Z" />
          <path d="M6.8 13.02 10.9 15a2.5 2.5 0 0 0 2.2 0l4.1-1.98v3.78c0 .54-.32 1.03-.82 1.24-1.36.57-2.85.91-4.38.91s-3.02-.34-4.38-.91a1.34 1.34 0 0 1-.82-1.24v-3.78Z" />
        </svg>
      );
    }
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="mb-nav-ico"
        aria-hidden="true"
      >
        <path d="M18 11V6a2 2 0 0 0-4 0" />
        <path d="M14 10V4a2 2 0 0 0-4 0v6" />
        <path d="M10 10.5V6a2 2 0 0 0-4 0v8" />
        <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
      </svg>
    );
  };

  return (
    <div className="mb-nav-wrap">
      <nav aria-label="Mobile navigation" className="mb-nav">
        <span
          className="mb-nav-pill"
          aria-hidden="true"
          style={activeIdx >= 0 ? {transform: `translateX(${activeIdx * 100}%)`, opacity: 1} : {opacity: 0}}
        />
        {NAV_ITEMS.map(item => {
          const on = active === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              aria-current={on ? 'page' : undefined}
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
