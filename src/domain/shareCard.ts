import {F2L_CASES} from '../data/cases';
import {makeSlotKey, SLOTS} from '../data/slots';
import {getThemeDefinition} from '../data/themes';
import type {AppState} from '../types';
import {buildHeatmap, computeStreak, countsByDay} from './activity';
import {countCoreLearned} from './coach';

export const SHARE_CARD_WIDTH = 960;
export const SHARE_CARD_HEIGHT = 560;

interface CardPalette {
  canvas: string;
  surface: string;
  well: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  accentText: string;
  fontDisplay: string;
  fontBody: string;
  fontMono: string;
}

function readCardPalette(state: AppState): CardPalette {
  const def = getThemeDefinition(state.theme);
  const pal = def.palettes[state.colorMode];
  const rootStyle = typeof window !== 'undefined' ? getComputedStyle(document.documentElement) : null;
  const pick = (varName: string, fallback: string) => {
    const v = rootStyle?.getPropertyValue(varName).trim();
    return v || fallback;
  };
  const isLight = state.colorMode === 'light';
  return {
    canvas: pal.canvas || pick('--t-canvas', isLight ? '#f8fafc' : '#090c11'),
    surface: pal.surface?.startsWith('radial') ? pick('--t-surface-solid', pal.well) : pal.surface || pick('--t-surface-solid', '#11161f'),
    well: pal.well || pick('--t-well', isLight ? '#f1f5f9' : '#0b0e14'),
    border: pal.border || pick('--t-border', isLight ? '#cbd5e1' : '#334155'),
    text: pal.text || pick('--t-text', isLight ? '#0f172a' : '#f1f5f9'),
    muted: pick('--t-text-muted', isLight ? '#64748b' : '#94a3b8'),
    accent: pal.accent || pick('--t-accent', '#10b981'),
    accentText: pick('--t-accent-text', pal.accent || '#10b981'),
    fontDisplay: pick('--t-font-display', '"Plus Jakarta Sans", system-ui, sans-serif'),
    fontBody: pick('--t-font-body', '"Plus Jakarta Sans", system-ui, sans-serif'),
    fontMono: pick('--t-font-mono', '"JetBrains Mono", ui-monospace, monospace'),
  };
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function heatAlpha(count: number): number {
  if (count >= 20) return 1;
  if (count >= 10) return 0.76;
  if (count >= 4) return 0.52;
  if (count >= 1) return 0.28;
  return 0;
}

/** Renders the active-theme Progress Summary Card (ring + KPIs + heatmap) onto a high-DPI canvas. */
export function renderProgressCardToCanvas(canvas: HTMLCanvasElement, state: AppState, now: Date = new Date()): void {
  const dpr = 2;
  canvas.width = SHARE_CARD_WIDTH * dpr;
  canvas.height = SHARE_CARD_HEIGHT * dpr;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.scale(dpr, dpr);

  const pal = readCardPalette(state);
  const def = getThemeDefinition(state.theme);
  const mastered = state.practice.mastered || {};
  const casesMastered = F2L_CASES.filter(c => SLOTS.every(s => !!mastered[makeSlotKey(c.case, s)])).length;
  const slotsMastered = Object.keys(mastered).filter(k => mastered[k]).length;
  const learnedCases = countCoreLearned(state.learnStatus);
  const pct = Math.round((slotsMastered / 164) * 100);
  const attempts = state.attempts || 0;
  const accuracy = attempts > 0 ? `${Math.round(((state.correct || 0) / attempts) * 100)}%` : 'Untimed';
  const counts = countsByDay(state.history || []);
  const streak = computeStreak(counts, now);
  const columns = buildHeatmap(counts, 18, now);

  // Outer canvas backdrop + subtle accent glow
  ctx.fillStyle = pal.canvas;
  ctx.fillRect(0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT);

  const glow = ctx.createRadialGradient(SHARE_CARD_WIDTH * 0.85, 40, 20, SHARE_CARD_WIDTH * 0.85, 40, 420);
  glow.addColorStop(0, pal.accent);
  glow.addColorStop(1, 'transparent');
  ctx.save();
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT);
  ctx.restore();

  // Main surface card
  const pad = 28;
  const cardW = SHARE_CARD_WIDTH - pad * 2;
  const cardH = SHARE_CARD_HEIGHT - pad * 2;
  ctx.fillStyle = pal.surface;
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 2;
  roundRect(ctx, pad, pad, cardW, cardH, 24);
  ctx.fill();
  ctx.stroke();

  // Header row
  ctx.fillStyle = pal.text;
  ctx.font = `800 26px ${pal.fontDisplay}`;
  ctx.fillText('F2L FLOW', pad + 32, pad + 50);

  ctx.fillStyle = pal.accentText;
  ctx.font = `700 13px ${pal.fontMono}`;
  ctx.fillText(`${def.name.toUpperCase()} · ${state.colorMode.toUpperCase()}`, pad + 186, pad + 48);

  const dateLabel = now.toLocaleDateString(undefined, {month: 'short', day: 'numeric', year: 'numeric'});
  ctx.fillStyle = pal.muted;
  ctx.font = `600 13px ${pal.fontMono}`;
  ctx.textAlign = 'right';
  ctx.fillText(dateLabel, SHARE_CARD_WIDTH - pad - 32, pad + 48);
  ctx.textAlign = 'left';

  // Left: Progress Ring
  const cx = pad + 150;
  const cy = pad + 210;
  const radius = 92;
  ctx.lineWidth = 16;
  ctx.lineCap = 'round';
  ctx.strokeStyle = pal.well;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();

  if (slotsMastered > 0) {
    ctx.strokeStyle = pal.accent;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (slotsMastered / 164));
    ctx.stroke();
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = pal.text;
  ctx.font = `800 40px ${pal.fontDisplay}`;
  ctx.fillText(`${pct}%`, cx, cy + 10);
  ctx.fillStyle = pal.muted;
  ctx.font = `600 13px ${pal.fontMono}`;
  ctx.fillText(`${casesMastered}/41 mastered`, cx, cy + 34);
  ctx.textAlign = 'left';

  // Left bottom: 2x2 KPI wells
  const kpis: Array<[string, string]> = [
    ['MASTERED', `${casesMastered}/41`],
    ['LEARNED', `${learnedCases}/41`],
    ['STREAK', `${streak.current}d`],
    ['ACCURACY', accuracy],
  ];
  const kpiX = pad + 32;
  const kpiY = pad + 332;
  const boxW = 114;
  const boxH = 68;
  kpis.forEach(([label, value], i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const bx = kpiX + col * (boxW + 10);
    const by = kpiY + row * (boxH + 10);
    ctx.fillStyle = pal.well;
    roundRect(ctx, bx, by, boxW, boxH, 12);
    ctx.fill();
    ctx.fillStyle = pal.muted;
    ctx.font = `700 10px ${pal.fontMono}`;
    ctx.fillText(label, bx + 12, by + 22);
    ctx.fillStyle = pal.text;
    ctx.font = `700 20px ${pal.fontMono}`;
    ctx.fillText(value, bx + 12, by + 50);
  });

  // Right: Heatmap card well
  const rightX = pad + 296;
  const rightW = cardW - 328;
  const heatY = pad + 82;
  const heatH = 240;
  ctx.fillStyle = pal.well;
  roundRect(ctx, rightX, heatY, rightW, heatH, 18);
  ctx.fill();

  ctx.fillStyle = pal.text;
  ctx.font = `700 16px ${pal.fontDisplay}`;
  ctx.fillText('Practice Activity', rightX + 22, heatY + 34);

  ctx.fillStyle = pal.muted;
  ctx.font = `600 12px ${pal.fontMono}`;
  ctx.textAlign = 'right';
  ctx.fillText(`${(state.history || []).length} reps · best streak ${streak.best}d`, rightX + rightW - 22, heatY + 34);
  ctx.textAlign = 'left';

  const cellSize = 18;
  const gap = 5;
  const gridLeft = rightX + 24;
  const gridTop = heatY + 54;
  columns.forEach((col, cIdx) => {
    col.forEach((cell, rIdx) => {
      const x = gridLeft + cIdx * (cellSize + gap);
      const y = gridTop + rIdx * (cellSize + gap);
      roundRect(ctx, x, y, cellSize, cellSize, 4);
      if (cell.future) {
        ctx.strokeStyle = pal.border;
        ctx.lineWidth = 1;
        ctx.save();
        ctx.globalAlpha = 0.25;
        ctx.stroke();
        ctx.restore();
      } else {
        const alpha = heatAlpha(cell.count);
        if (alpha > 0) {
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.fillStyle = pal.accent;
          ctx.fill();
          ctx.restore();
        } else {
          ctx.save();
          ctx.globalAlpha = 0.14;
          ctx.fillStyle = pal.muted;
          ctx.fill();
          ctx.restore();
        }
      }
    });
  });

  // Right bottom: Slot angle bars
  const slotY = pad + 344;
  const slotH = 134;
  ctx.fillStyle = pal.well;
  roundRect(ctx, rightX, slotY, rightW, slotH, 18);
  ctx.fill();

  ctx.fillStyle = pal.text;
  ctx.font = `700 15px ${pal.fontDisplay}`;
  ctx.fillText('Slot Angles', rightX + 22, slotY + 30);

  const shortNames = ['FR', 'FL', 'BR', 'BL'];
  const barWidth = (rightW - 44 - 36) / 4;
  SLOTS.forEach((slot, idx) => {
    const count = F2L_CASES.filter(c => !!mastered[makeSlotKey(c.case, slot)]).length;
    const bx = rightX + 22 + idx * (barWidth + 12);
    const by = slotY + 50;
    ctx.fillStyle = pal.muted;
    ctx.font = `700 12px ${pal.fontMono}`;
    ctx.fillText(shortNames[idx], bx, by + 12);
    ctx.textAlign = 'right';
    ctx.fillStyle = pal.text;
    ctx.fillText(`${count}/41`, bx + barWidth, by + 12);
    ctx.textAlign = 'left';

    ctx.fillStyle = pal.surface;
    roundRect(ctx, bx, by + 24, barWidth, 10, 5);
    ctx.fill();
    if (count > 0) {
      ctx.fillStyle = pal.accent;
      roundRect(ctx, bx, by + 24, Math.max(10, (count / 41) * barWidth), 10, 5);
      ctx.fill();
    }
  });

  ctx.restore();
}

export async function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error('PNG encoding failed.'));
    }, 'image/png');
  });
}

export async function downloadProgressCardPng(canvas: HTMLCanvasElement): Promise<string> {
  const blob = await canvasToPngBlob(canvas);
  const url = URL.createObjectURL(blob);
  const now = new Date();
  const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const filename = `f2l-flow-progress-${stamp}.png`;
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}
