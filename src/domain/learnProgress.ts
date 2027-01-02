import {makeAdvancedSlotKey, makeSlotKey, SLOTS} from '../data/slots';
import type {LearnStatus, SlotBadgeInfo, SlotName} from '../types';

export const LEARN_SLOT_SCHEMA_VERSION = 5;

export const SLOT_SHORT_LABELS: Record<SlotName, string> = {
  'Front Right': 'FR',
  'Front Left': 'FL',
  'Back Right': 'BR',
  'Back Left': 'BL',
};

const VALID_SLOT_NAMES = new Set<string>(SLOTS);

export function deriveLearnStatusFromCount(learnedCount: number): LearnStatus {
  if (learnedCount <= 0) return 'Not Learned';
  if (learnedCount >= SLOTS.length) return 'Learned';
  return 'Learning';
}

export function countCoreLearnedSlots(
  learnSlots: Record<string, boolean> | undefined,
  caseNo: number,
): number {
  if (!learnSlots) return 0;
  let count = 0;
  for (const slot of SLOTS) {
    if (learnSlots[makeSlotKey(caseNo, slot)]) count += 1;
  }
  return count;
}

export function countAdvancedLearnedSlots(
  advancedLearnSlots: Record<string, boolean> | undefined,
  caseId: string,
): number {
  if (!advancedLearnSlots) return 0;
  let count = 0;
  for (const slot of SLOTS) {
    if (advancedLearnSlots[makeAdvancedSlotKey(caseId, slot)]) count += 1;
  }
  return count;
}

export function isCoreSlotLearned(
  learnSlots: Record<string, boolean> | undefined,
  caseNo: number,
  slot: SlotName,
): boolean {
  return Boolean(learnSlots?.[makeSlotKey(caseNo, slot)]);
}

export function isAdvancedSlotLearned(
  advancedLearnSlots: Record<string, boolean> | undefined,
  caseId: string,
  slot: SlotName,
): boolean {
  return Boolean(advancedLearnSlots?.[makeAdvancedSlotKey(caseId, slot)]);
}

export function getCoreDerivedStatus(
  learnSlots: Record<string, boolean> | undefined,
  caseNo: number,
): LearnStatus {
  return deriveLearnStatusFromCount(countCoreLearnedSlots(learnSlots, caseNo));
}

export function getAdvancedDerivedStatus(
  advancedLearnSlots: Record<string, boolean> | undefined,
  caseId: string,
): LearnStatus {
  return deriveLearnStatusFromCount(countAdvancedLearnedSlots(advancedLearnSlots, caseId));
}

export function getCoreSlotBadges(
  learnSlots: Record<string, boolean> | undefined,
  caseNo: number,
): Partial<Record<SlotName, SlotBadgeInfo>> {
  const badges: Partial<Record<SlotName, SlotBadgeInfo>> = {};
  for (const slot of SLOTS) {
    if (isCoreSlotLearned(learnSlots, caseNo, slot)) {
      badges[slot] = {mastered: true};
    }
  }
  return badges;
}

export function getAdvancedSlotBadges(
  advancedLearnSlots: Record<string, boolean> | undefined,
  caseId: string,
): Partial<Record<SlotName, SlotBadgeInfo>> {
  const badges: Partial<Record<SlotName, SlotBadgeInfo>> = {};
  for (const slot of SLOTS) {
    if (isAdvancedSlotLearned(advancedLearnSlots, caseId, slot)) {
      badges[slot] = {mastered: true};
    }
  }
  return badges;
}

function sanitizeSlotMap(raw: unknown, prefix: 'core' | 'advanced'): Record<string, boolean> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const clean: Record<string, boolean> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (val !== true) continue;
    const sep = key.indexOf('|');
    if (sep <= 0) continue;
    const idPart = key.slice(0, sep);
    const slotPart = key.slice(sep + 1);
    if (!VALID_SLOT_NAMES.has(slotPart)) continue;
    if (prefix === 'core') {
      const n = Number(idPart);
      if (!Number.isInteger(n) || n < 1 || n > 41) continue;
      clean[makeSlotKey(n, slotPart as SlotName)] = true;
    } else {
      if (!idPart.startsWith('adv:')) continue;
      const caseId = idPart.slice(4).trim();
      if (!caseId) continue;
      clean[makeAdvancedSlotKey(caseId, slotPart as SlotName)] = true;
    }
  }
  return clean;
}

export function buildCoreLearnStatusMap(
  learnSlots: Record<string, boolean>,
): Record<number, LearnStatus> {
  const counts = new Map<number, number>();
  for (const [key, val] of Object.entries(learnSlots)) {
    if (!val) continue;
    const sep = key.indexOf('|');
    if (sep <= 0) continue;
    const n = Number(key.slice(0, sep));
    if (!Number.isInteger(n) || n < 1 || n > 41) continue;
    counts.set(n, (counts.get(n) || 0) + 1);
  }
  const map: Record<number, LearnStatus> = {};
  counts.forEach((count, caseNo) => {
    const status = deriveLearnStatusFromCount(count);
    if (status !== 'Not Learned') {
      map[caseNo] = status;
    }
  });
  return map;
}

export function buildAdvancedLearnStatusMap(
  advancedLearnSlots: Record<string, boolean>,
): Record<string, LearnStatus> {
  const counts = new Map<string, number>();
  for (const [key, val] of Object.entries(advancedLearnSlots)) {
    if (!val) continue;
    const sep = key.indexOf('|');
    if (sep <= 4 || !key.startsWith('adv:')) continue;
    const caseId = key.slice(4, sep).trim();
    if (!caseId) continue;
    counts.set(caseId, (counts.get(caseId) || 0) + 1);
  }
  const map: Record<string, LearnStatus> = {};
  counts.forEach((count, caseId) => {
    const status = deriveLearnStatusFromCount(count);
    if (status !== 'Not Learned') {
      map[caseId] = status;
    }
  });
  return map;
}

export function applyCoreStatusToSlots(
  prevSlots: Record<string, boolean> | undefined,
  caseNo: number,
  status: LearnStatus,
): Record<string, boolean> {
  const next: Record<string, boolean> = {...(prevSlots || {})};
  for (const slot of SLOTS) {
    delete next[makeSlotKey(caseNo, slot)];
  }
  if (status === 'Learned') {
    for (const slot of SLOTS) {
      next[makeSlotKey(caseNo, slot)] = true;
    }
  } else if (status === 'Learning') {
    next[makeSlotKey(caseNo, 'Front Right')] = true;
  }
  return next;
}

export function applyAdvancedStatusToSlots(
  prevSlots: Record<string, boolean> | undefined,
  caseId: string,
  status: LearnStatus,
): Record<string, boolean> {
  const next: Record<string, boolean> = {...(prevSlots || {})};
  for (const slot of SLOTS) {
    delete next[makeAdvancedSlotKey(caseId, slot)];
  }
  if (status === 'Learned') {
    for (const slot of SLOTS) {
      next[makeAdvancedSlotKey(caseId, slot)] = true;
    }
  } else if (status === 'Learning') {
    next[makeAdvancedSlotKey(caseId, 'Front Right')] = true;
  }
  return next;
}

export function setCoreSlotLearnedInMaps(
  prevSlots: Record<string, boolean> | undefined,
  prevStatusMap: Record<number, LearnStatus> | undefined,
  caseNo: number,
  slot: SlotName,
  learned: boolean,
): {learnSlots: Record<string, boolean>; learnStatus: Record<number, LearnStatus>} {
  const learnSlots: Record<string, boolean> = {...(prevSlots || {})};
  const key = makeSlotKey(caseNo, slot);
  if (learned) {
    learnSlots[key] = true;
  } else {
    delete learnSlots[key];
  }
  const learnStatus: Record<number, LearnStatus> = {...(prevStatusMap || {})};
  const derived = getCoreDerivedStatus(learnSlots, caseNo);
  if (derived === 'Not Learned') {
    delete learnStatus[caseNo];
  } else {
    learnStatus[caseNo] = derived;
  }
  return {learnSlots, learnStatus};
}

export function setAdvancedSlotLearnedInMaps(
  prevSlots: Record<string, boolean> | undefined,
  prevStatusMap: Record<string, LearnStatus> | undefined,
  caseId: string,
  slot: SlotName,
  learned: boolean,
): {advancedLearnSlots: Record<string, boolean>; advancedLearnStatus: Record<string, LearnStatus>} {
  const advancedLearnSlots: Record<string, boolean> = {...(prevSlots || {})};
  const key = makeAdvancedSlotKey(caseId, slot);
  if (learned) {
    advancedLearnSlots[key] = true;
  } else {
    delete advancedLearnSlots[key];
  }
  const advancedLearnStatus: Record<string, LearnStatus> = {...(prevStatusMap || {})};
  const derived = getAdvancedDerivedStatus(advancedLearnSlots, caseId);
  if (derived === 'Not Learned') {
    delete advancedLearnStatus[caseId];
  } else {
    advancedLearnStatus[caseId] = derived;
  }
  return {advancedLearnSlots, advancedLearnStatus};
}

export function migrateLearnProgress(
  prevSchemaVersion: number,
  rawCoreStatus: unknown,
  rawAdvStatus: unknown,
  rawCoreSlots: unknown,
  rawAdvSlots: unknown,
): {
  learnSlots: Record<string, boolean>;
  learnStatus: Record<number, LearnStatus>;
  advancedLearnSlots: Record<string, boolean>;
  advancedLearnStatus: Record<string, LearnStatus>;
} {
  let learnSlots = sanitizeSlotMap(rawCoreSlots, 'core');
  let advancedLearnSlots = sanitizeSlotMap(rawAdvSlots, 'advanced');

  const hasExplicitCoreSlots = rawCoreSlots !== undefined && rawCoreSlots !== null;
  const hasExplicitAdvSlots = rawAdvSlots !== undefined && rawAdvSlots !== null;

  if ((prevSchemaVersion < LEARN_SLOT_SCHEMA_VERSION || !hasExplicitCoreSlots) && rawCoreStatus && typeof rawCoreStatus === 'object' && !Array.isArray(rawCoreStatus)) {
    for (const [rawKey, rawVal] of Object.entries(rawCoreStatus as Record<string, unknown>)) {
      const caseNo = Number(rawKey);
      if (!Number.isInteger(caseNo) || caseNo < 1 || caseNo > 41) continue;
      if (countCoreLearnedSlots(learnSlots, caseNo) > 0) continue;
      if (rawVal === 'Learned' || rawVal === 'Learning') {
        learnSlots = applyCoreStatusToSlots(learnSlots, caseNo, rawVal);
      }
    }
  }

  if ((prevSchemaVersion < LEARN_SLOT_SCHEMA_VERSION || !hasExplicitAdvSlots) && rawAdvStatus && typeof rawAdvStatus === 'object' && !Array.isArray(rawAdvStatus)) {
    for (const [rawKey, rawVal] of Object.entries(rawAdvStatus as Record<string, unknown>)) {
      const caseId = rawKey.trim();
      if (!caseId) continue;
      if (countAdvancedLearnedSlots(advancedLearnSlots, caseId) > 0) continue;
      if (rawVal === 'Learned' || rawVal === 'Learning') {
        advancedLearnSlots = applyAdvancedStatusToSlots(advancedLearnSlots, caseId, rawVal);
      }
    }
  }

  return {
    learnSlots,
    learnStatus: buildCoreLearnStatusMap(learnSlots),
    advancedLearnSlots,
    advancedLearnStatus: buildAdvancedLearnStatusMap(advancedLearnSlots),
  };
}
