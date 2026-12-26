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
        canvas: '#DAE6DC',
        canvasPreviewBg: 'radial-gradient(circle at 14% 12%, rgba(132, 224, 22, 0.28), transparent 52%), #DAE6DC',
        surface: '#FFFFFF',
        surfacePreview: 'rgba(255, 255, 255, 0.94)',
        well: '#E2EDE4',
        border: '#A8C4AE',
        text: '#0B1B13',
        accent: '#3F8F0A',
        ctaBg: '#B8F729',
        ctaText: '#091205',
        radius: '18px',
      },
      dark: {
        canvas: '#030907',
        canvasPreviewBg: 'radial-gradient(circle at 14% 10%, rgba(164, 240, 32, 0.28), transparent 48%), #030907',
        surface: '#0B1813',
        surfacePreview: 'rgba(11, 24, 19, 0.82)',
        well: '#07110E',
        border: '#243C32',
        text: '#F8FAFC',
        accent: '#B8F729',
        ctaBg: '#C2FF33',
        ctaText: '#091205',
        radius: '18px',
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
        canvas: '#D7DCE3',
        canvasPreviewBg: 'radial-gradient(rgba(17,18,20,0.2) 1px, transparent 1px)',
        canvasPreviewSize: '10px 10px',
        surface: '#FFFFFF',
        well: '#E1E5EC',
        border: '#ADB6C4',
        text: '#111318',
        accent: '#FF3D00',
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
        canvas: '#F1DADF',
        surface: '#FFFDFD',
        well: '#F7E4E8',
        border: '#E2B2BE',
        text: '#330A13',
        accent: '#E11D48',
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
        canvas: '#E2E5EB',
        surface: '#FFFFFF',
        well: '#EAEDF2',
        border: '#18181B',
        text: '#09090B',
        accent: '#65A30D',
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
        canvas: '#E6D6B7',
        canvasPreviewBg:
          'radial-gradient(circle at 22% 18%, rgba(217, 119, 6, 0.28), transparent 56%), radial-gradient(circle at 82% 84%, rgba(180, 83, 9, 0.2), transparent 60%), #E6D6B7',
        surface: '#FDF8EC',
        surfacePreview: 'rgba(253, 248, 236, 0.94)',
        well: '#EBE0C5',
        border: '#AD7E25',
        borderWidth: '2px',
        borderStyle: 'double',
        text: '#26180C',
        accent: '#B45309',
        ctaBg: 'linear-gradient(180deg, #D97706 0%, #92400E 100%)',
        ctaText: '#FFFBEB',
        ctaRadius: '8px',
        radius: '12px',
        shadow: '0 8px 20px -8px rgba(92, 58, 16, 0.26), inset 0 1px 0 rgba(255, 255, 255, 0.85)',
        titleBar: '#B8892E',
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
        canvas: '#EDDDE5',
        canvasPreviewBg: 'linear-gradient(155deg, #F5E6EE 0%, #E7CDD9 100%)',
        surface: '#FFFCFE',
        surfacePreview: 'rgba(255, 252, 254, 0.94)',
        well: '#F3E6EC',
        border: '#D4ADC0',
        text: '#23131B',
        accent: '#BE185D',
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
    tagline: 'Sleek molded brick studs with modern glass framing',
    group: 'new',
    defaultMode: 'light',
    palettes: {
      light: {
        canvas: '#CFD8E6',
        canvasPreviewBg:
          'radial-gradient(circle at 50% 42%, rgba(255,255,255,0.95) 20%, rgba(100,116,139,0.28) 28%, transparent 34%), #CFD8E6',
        canvasPreviewSize: '16px 16px, 100% 100%',
        surface: '#FFFFFF',
        surfacePreview: 'rgba(255, 255, 255, 0.96)',
        well: '#E2E8F0',
        border: '#94A3B8',
        borderWidth: '2px',
        text: '#0F172A',
        accent: '#E3000B',
        ctaBg: 'linear-gradient(180deg, #FF333D 0%, #E3000B 100%)',
        ctaText: '#FFFFFF',
        ctaRadius: '10px',
        radius: '14px',
        shadow: 'inset 0 2px 0 #FFFFFF, inset 0 -4px 0 rgba(100,116,139,0.26), 0 10px 22px -8px rgba(15,23,42,0.32)',
        titleBar: 'linear-gradient(90deg, #E3000B 0 25%, #FFD500 25% 50%, #006CB7 50% 75%, #00A650 75% 100%)',
        titleBarText: '#FFFFFF',
      },
      dark: {
        canvas: '#0B111B',
        canvasPreviewBg:
          'radial-gradient(circle at 50% 42%, rgba(148,163,184,0.2) 20%, rgba(0,0,0,0.52) 30%, transparent 36%), #0B111B',
        canvasPreviewSize: '16px 16px, 100% 100%',
        surface: '#1D293B',
        surfacePreview: 'rgba(29, 41, 59, 0.94)',
        well: '#101722',
        border: '#445978',
        borderWidth: '2px',
        text: '#F8FAFC',
        accent: '#FF2A2A',
        ctaBg: 'linear-gradient(180deg, #FF333D 0%, #E3000B 100%)',
        ctaText: '#FFFFFF',
        ctaRadius: '10px',
        radius: '14px',
        shadow: 'inset 0 2px 0 rgba(255,255,255,0.22), inset 0 -4px 0 rgba(0,0,0,0.55), 0 14px 28px -10px rgba(0,0,0,0.84)',
        titleBar: 'linear-gradient(90deg, #E3000B 0 25%, #FFD500 25% 50%, #006CB7 50% 75%, #00A650 75% 100%)',
        titleBarText: '#FFFFFF',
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
