export const DEFAULT_INTERNALS_COLOR = '#DFDDD5';
export const DEFAULT_MAGNET_COLOR = '#D4D91D';

const HEX_6_RE = /^#?[0-9a-fA-F]{6}$/;
const HEX_3_RE = /^#?[0-9a-fA-F]{3}$/;

export function normalizeHexColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (HEX_6_RE.test(trimmed)) {
    const body = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed;
    return `#${body.toUpperCase()}`;
  }
  if (HEX_3_RE.test(trimmed)) {
    const body = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed;
    return `#${body[0]}${body[0]}${body[1]}${body[1]}${body[2]}${body[2]}`.toUpperCase();
  }
  return fallback;
}

export function resolveCubeAppearance(internalsColor?: string, magnetColor?: string): {
  internalsColor: string;
  magnetColor: string;
} {
  return {
    internalsColor: normalizeHexColor(internalsColor, DEFAULT_INTERNALS_COLOR),
    magnetColor: normalizeHexColor(magnetColor, DEFAULT_MAGNET_COLOR),
  };
}

export function hexToRgb(hex: string): {r: number; g: number; b: number} {
  const clean = normalizeHexColor(hex, '#808080').slice(1);
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

export function shiftHexBrightness(hex: string, factor: number, offset = 0): string {
  const {r, g, b} = hexToRgb(hex);
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v * factor + offset)));
  const toHex = (v: number) => v.toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(clamp(r))}${toHex(clamp(g))}${toHex(clamp(b))}`;
}

export function deriveSpiderCoreColor(internalsColor: string): string {
  const {r, g, b} = hexToRgb(internalsColor);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  // Slightly cool-darker shadow core on light plastics; slightly lifted charcoal core on near-black plastics
  return lum > 0.35 ? shiftHexBrightness(internalsColor, 0.87, -2) : shiftHexBrightness(internalsColor, 1.18, 12);
}

export function isCustomCubeAppearance(internalsColor?: string, magnetColor?: string): boolean {
  const resolved = resolveCubeAppearance(internalsColor, magnetColor);
  return resolved.internalsColor !== DEFAULT_INTERNALS_COLOR || resolved.magnetColor !== DEFAULT_MAGNET_COLOR;
}
