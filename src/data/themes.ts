import type {ColorMode, GlassPreset, ThemeDefinition, ThemeId} from '../types';

export const THEME_IDS: ThemeId[] = [
  'studio',
  'hardware',
  'crimson-velvet',
  'digital-nostalgia',
  'pitch-obsidian',
  'rpg-quest',
  'sakura-ink',
  'brick-studio',
];

/** Hard-edged themes whose look depends on opaque surfaces; glass blur is disabled for them. */
const SOLID_THEME_IDS: ReadonlySet<ThemeId> = new Set<ThemeId>(['digital-nostalgia']);

export function isSolidTheme(theme: ThemeId): boolean {
  return SOLID_THEME_IDS.has(theme);
}

export const GLASS_PRESETS: GlassPreset[] = [
  {id: 'off', label: 'Off', value: 0},
  {id: 'matte', label: 'Matte', value: 35},
  {id: 'glass', label: 'Glass', value: 65},
  {id: 'clear', label: 'Clear', value: 100},
];

export function clampGlassLevel(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value))) : 65;
}

export function getGlassLabel(value: number): string {
  const clamped = clampGlassLevel(value);
  if (clamped === 0) return 'Off';
  if (clamped <= 45) return 'Matte';
  if (clamped <= 80) return 'Glass';
  return 'Clear';
}

export function buildGlassCssVars(value: number): Record<string, string> {
  const clamped = clampGlassLevel(value);
  if (clamped === 0) {
    return {
      '--t-glass-alpha': '1',
      '--t-glass-overlay-alpha': '1',
      '--t-glass-nav-alpha': '1',
      '--t-glass-well-alpha': '1',
      '--t-glass-blur': '0px',
      '--t-glass-sat': '1',
      '--t-glass-sheen': '0',
      '--t-glass-glow': '0',
    };
  }
  const n = clamped / 100;
  return {
    '--t-glass-alpha': (0.94 - n * 0.68).toFixed(3),
    '--t-glass-overlay-alpha': (0.92 - n * 0.48).toFixed(3),
    '--t-glass-nav-alpha': (0.92 - n * 0.56).toFixed(3),
    '--t-glass-well-alpha': (0.9 - n * 0.56).toFixed(3),
    '--t-glass-blur': `${Math.round(6 + n * 22)}px`,
    '--t-glass-sat': (1.18 + n * 0.82).toFixed(2),
    '--t-glass-sheen': (0.24 + n * 0.76).toFixed(3),
    '--t-glass-glow': (0.3 + n * 0.7).toFixed(3),
  };
}

export const THEMES: ThemeDefinition[] = [
  {
    id: 'studio',
    name: 'Studio',
    tagline: 'Obsidian-emerald glass workbench with electric lime accents',
    group: 'original',
    defaultMode: 'dark',
    palettes: {
      light: {
        canvas: '#EDF3EF',
        canvasPreviewBg: 'radial-gradient(circle at 14% 12%, rgba(90, 178, 22, 0.12), transparent 52%), #EDF3EF',
        surface: '#FBFDFB',
        surfacePreview: 'rgba(251, 253, 251, 0.94)',
        well: '#E4EDE7',
        border: '#C2D1C8',
        text: '#0B1A13',
        accent: '#2E7D06',
        ctaBg: '#B8F729',
        ctaText: '#091205',
        radius: '18px',
      },
      dark: {
        canvas: '#040806',
        canvasPreviewBg: 'radial-gradient(circle at 52% 0%, rgba(28, 126, 72, 0.34), transparent 56%), radial-gradient(circle at 14% 12%, rgba(182, 248, 36, 0.22), transparent 48%), #040806',
        surface: '#0A130F',
        surfacePreview: 'rgba(10, 19, 15, 0.84)',
        well: '#070E0B',
        border: '#253D32',
        text: '#F8FAFC',
        accent: '#BCFA24',
        ctaBg: '#C4FF30',
        ctaText: '#081105',
        radius: '22px',
      },
    },
  },
  {
    id: 'hardware',
    name: 'Hardware Telemetry',
    tagline: 'Machined instrument deck with Swiss vermilion rules',
    group: 'original',
    defaultMode: 'dark',
    palettes: {
      light: {
        canvas: '#B4BCC7',
        canvasPreviewBg: 'radial-gradient(rgba(15,18,23,0.22) 1px, transparent 1px)',
        canvasPreviewSize: '10px 10px',
        surface: '#D2D8E1',
        well: '#A5AEBA',
        border: '#737F90',
        text: '#0F1217',
        accent: '#D93300',
        ctaBg: '#FF3D00',
        ctaText: '#FFFFFF',
        radius: '12px',
        titleBar: '#FF3D00',
        titleBarText: '#FFFFFF',
      },
      dark: {
        canvas: '#111214',
        canvasPreviewBg: 'radial-gradient(rgba(255,255,255,0.14) 1px, transparent 1px)',
        canvasPreviewSize: '10px 10px',
        surface: '#191B1F',
        well: '#0D0E10',
        border: '#2E323B',
        text: '#F4F4F5',
        accent: '#FF3D00',
        ctaBg: '#FF3D00',
        ctaText: '#FFFFFF',
        radius: '12px',
        titleBar: '#FF3D00',
        titleBarText: '#111214',
      },
    },
  },
  {
    id: 'crimson-velvet',
    name: 'Crimson Velvet',
    tagline: 'Luminous rose-crimson lounge with soft sculpted corners',
    group: 'original',
    defaultMode: 'dark',
    palettes: {
      light: {
        canvas: '#C8B6BC',
        surface: '#DDD0D5',
        well: '#BAA6AD',
        border: '#94747F',
        text: '#290910',
        accent: '#C4163D',
        ctaBg: '#E11D48',
        ctaText: '#FFFFFF',
        radius: '16px',
      },
      dark: {
        canvas: '#260F14',
        surface: '#3A1820',
        well: '#2D1218',
        border: '#5E2A35',
        text: '#FFF5F6',
        accent: '#FB7185',
        ctaBg: '#FB7185',
        ctaText: '#1F0A0E',
        radius: '16px',
      },
    },
  },
  {
    id: 'digital-nostalgia',
    name: 'Digital Nostalgia',
    tagline: 'Classic desktop bevel windows, pixel grid & retro CRT mood',
    group: 'new',
    defaultMode: 'light',
    palettes: {
      light: {
        canvas: '#3B6E75',
        surface: '#D4D0C8',
        well: '#C4C0B8',
        border: '#404040',
        borderWidth: '1.5px',
        text: '#111111',
        accent: '#0A246A',
        ctaBg: 'linear-gradient(180deg, #1E4AB0 0%, #0A246A 100%)',
        ctaText: '#FFFFFF',
        ctaRadius: '999px',
        radius: '18px',
        shadow: 'inset 1.5px 1.5px 0 #FFFFFF, inset -1.5px -1.5px 0 rgba(128, 128, 128, 0.65), 0 8px 20px -8px rgba(7, 24, 30, 0.34)',
        titleBar: 'linear-gradient(90deg, #0A246A 0%, #3A6EA5 100%)',
        titleBarText: '#FFFFFF',
        fontDisplayPreview: '"Pixelify Sans", monospace',
      },
      dark: {
        canvas: '#0C1E23',
        canvasPreviewBg: 'linear-gradient(to right, rgba(114, 210, 224, 0.1) 1px, transparent 1px), linear-gradient(to bottom, rgba(114, 210, 224, 0.1) 1px, transparent 1px)',
        canvasPreviewSize: '12px 12px',
        surface: '#1C2930',
        well: '#141F25',
        border: '#48606B',
        borderWidth: '1.5px',
        text: '#E6F2F5',
        accent: '#4CC9F0',
        ctaBg: 'linear-gradient(180deg, #2B8CB5 0%, #155E75 100%)',
        ctaText: '#FFFFFF',
        ctaRadius: '999px',
        radius: '18px',
        shadow: 'inset 1.5px 1.5px 0 rgba(154, 214, 228, 0.24), inset -1.5px -1.5px 0 rgba(0, 0, 0, 0.52), 0 12px 26px -10px rgba(0, 0, 0, 0.66)',
        titleBar: 'linear-gradient(90deg, #104E66 0%, #2484A8 100%)',
        titleBarText: '#F0FBFF',
        fontDisplayPreview: '"Pixelify Sans", monospace',
      },
    },
  },
  {
    id: 'pitch-obsidian',
    name: 'Pitch Obsidian',
    tagline: 'Stark gallery contrast with heavy type and acid lime',
    group: 'original',
    defaultMode: 'dark',
    palettes: {
      light: {
        canvas: '#B7BDC7',
        surface: '#D4D9E1',
        well: '#A8B0BC',
        border: '#262A33',
        text: '#090A0D',
        accent: '#4D8206',
        ctaBg: '#A3E635',
        ctaText: '#09090B',
        radius: '14px',
      },
      dark: {
        canvas: '#000000',
        surface: '#0C0E12',
        well: '#14171D',
        border: '#242933',
        text: '#FFFFFF',
        accent: '#A3E635',
        ctaBg: '#A3E635',
        ctaText: '#09090B',
        radius: '14px',
      },
    },
  },
  {
    id: 'rpg-quest',
    name: 'RPG Quest',
    tagline: 'Gilded quest panels, antique crests & enchanted progress meters',
    group: 'new',
    defaultMode: 'dark',
    palettes: {
      light: {
        canvas: '#C0B8A8',
        canvasPreviewBg:
          'radial-gradient(circle at 22% 18%, rgba(180, 96, 12, 0.24), transparent 56%), radial-gradient(circle at 82% 84%, rgba(146, 64, 14, 0.18), transparent 60%), #C0B8A8',
        surface: '#D8D1C2',
        surfacePreview: 'rgba(216, 209, 194, 0.94)',
        well: '#B0A795',
        border: '#8F681E',
        borderWidth: '2px',
        borderStyle: 'double',
        text: '#22160A',
        accent: '#9A4506',
        ctaBg: 'linear-gradient(180deg, #D97706 0%, #92400E 100%)',
        ctaText: '#FFFBEB',
        ctaRadius: '8px',
        radius: '12px',
        shadow: '0 8px 20px -8px rgba(45, 30, 12, 0.34), inset 0 1px 0 rgba(255, 248, 228, 0.45)',
        titleBar: '#9A7020',
        fontDisplayPreview: '"Cinzel", Georgia, serif',
      },
      dark: {
        canvas: '#12101B',
        canvasPreviewBg:
          'radial-gradient(circle at 50% 40%, rgba(200, 155, 60, 0.2), transparent 65%)',
        surface: '#1C1829',
        well: '#14111F',
        border: '#C89B3C',
        borderWidth: '2px',
        borderStyle: 'double',
        text: '#F7EED7',
        accent: '#F59E0B',
        ctaBg: 'linear-gradient(180deg, #F59E0B 0%, #B45309 100%)',
        ctaText: '#171005',
        ctaRadius: '8px',
        radius: '12px',
        shadow: '0 6px 18px rgba(0, 0, 0, 0.55), inset 0 0 0 1px rgba(245, 158, 11, 0.25)',
        titleBar: '#C89B3C',
        fontDisplayPreview: '"Cinzel", Georgia, serif',
      },
    },
  },
  {
    id: 'sakura-ink',
    name: 'Sakura Ink',
    tagline: 'Clean porcelain and plum paired with blossom rose',
    group: 'original',
    defaultMode: 'dark',
    palettes: {
      light: {
        canvas: '#C5B8C0',
        canvasPreviewBg: 'linear-gradient(155deg, #CFC3CB 0%, #B8A7B1 100%)',
        surface: '#DBD1D8',
        surfacePreview: 'rgba(219, 209, 216, 0.94)',
        well: '#B6A7B1',
        border: '#8F7586',
        text: '#201018',
        accent: '#A61350',
        ctaBg: '#BE185D',
        ctaText: '#FFFFFF',
        radius: '14px',
      },
      dark: {
        canvas: '#100A0D',
        canvasPreviewBg: 'linear-gradient(155deg, #130B10 0%, #291420 100%)',
        surface: '#1A1116',
        surfacePreview: 'rgba(26, 17, 22, 0.86)',
        well: '#251820',
        border: '#432B39',
        text: '#FDF2F8',
        accent: '#F472B6',
        ctaBg: '#F472B6',
        ctaText: '#1B0B14',
        radius: '14px',
      },
    },
  },
  {
    id: 'brick-studio',
    name: 'Brick Studio',
    tagline: 'Modern rounded glass over a subtle studded backdrop with warm gold accents',
    group: 'new',
    defaultMode: 'dark',
    palettes: {
      light: {
        canvas: '#B4BFD0',
        canvasPreviewBg:
          'radial-gradient(circle at 50% 44%, rgba(226,232,240,0.48) 18%, rgba(51,65,85,0.18) 28%, transparent 34%), #B4BFD0',
        canvasPreviewSize: '18px 18px, 100% 100%',
        surface: '#D4DCE7',
        surfacePreview: 'rgba(212, 220, 231, 0.84)',
        well: '#A7B4C7',
        border: '#7A8BA3',
        borderWidth: '1px',
        text: '#0D1420',
        accent: '#B87D00',
        ctaBg: 'linear-gradient(180deg, #FFE047 0%, #F2B600 100%)',
        ctaText: '#111318',
        ctaRadius: '9999px',
        radius: '20px',
        shadow: 'inset 0 1px 0 rgba(255,255,255,0.58), 0 12px 28px -12px rgba(15,23,42,0.28)',
      },
      dark: {
        canvas: '#12151B',
        canvasPreviewBg:
          'radial-gradient(circle at 50% 42%, rgba(76,86,104,0.34) 18%, rgba(0,0,0,0.42) 28%, transparent 34%), #12151B',
        canvasPreviewSize: '18px 18px, 100% 100%',
        surface: '#1D222B',
        surfacePreview: 'rgba(29, 34, 43, 0.78)',
        well: '#141820',
        border: 'rgba(148,163,184,0.2)',
        borderWidth: '1px',
        text: '#F8FAFC',
        accent: '#FFD500',
        ctaBg: 'linear-gradient(180deg, #FFE047 0%, #F2B600 100%)',
        ctaText: '#111318',
        ctaRadius: '9999px',
        radius: '20px',
        shadow: 'inset 0 1px 0 rgba(255,255,255,0.14), 0 14px 32px -14px rgba(0,0,0,0.72)',
      },
    },
  },
];

export const ORIGINAL_THEMES: ThemeDefinition[] = THEMES.filter(item => item.group === 'original');
export const NEW_THEMES: ThemeDefinition[] = THEMES.filter(item => item.group === 'new');
export const SORTED_THEMES: ThemeDefinition[] = [...THEMES].sort((a, b) => a.name.localeCompare(b.name));

export function getThemeDefinition(themeId: string): ThemeDefinition {
  return THEMES.find(item => item.id === themeId) || THEMES[0];
}

export function getLockedColorMode(themeId: string): ColorMode | null {
  return getThemeDefinition(themeId).lockedMode ?? null;
}

export function resolveEffectiveColorMode(themeId: string, colorMode: ColorMode): ColorMode {
  return getLockedColorMode(themeId) ?? colorMode;
}

export function resolveThemeAndMode(
  theme: unknown,
  colorMode: unknown,
  _fallbackMode: ColorMode = 'dark',
): {theme: ThemeId; colorMode: ColorMode} {
  const explicitMode: ColorMode | null = colorMode === 'light' || colorMode === 'dark' ? colorMode : null;
  if (typeof theme === 'string' && (THEME_IDS as string[]).includes(theme)) {
    const def = getThemeDefinition(theme);
    return {theme: def.id, colorMode: def.lockedMode ?? explicitMode ?? def.defaultMode};
  }
  return {theme: 'studio', colorMode: 'dark'};
}
