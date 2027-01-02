import {SLOTS} from '../data/slots';
import type {AppState} from '../types';
import {countCoreLearned} from './coach';
import {sumDrillTotalReps} from './drill';
import {CURRENT_SCHEMA_VERSION, migrateState} from './storage';

export interface BackupPayload {
  app: 'f2l-flow';
  version: number;
  exportedAt: string;
  state: AppState;
}

export interface ParsedBackupSummary {
  casesLearned: number;
  advancedCasesLearned: number;
  slotsMastered: number;
  historyCount: number;
  lessonsCompleted: number;
  coachingEntries: number;
  drillBestSpeedCount: number;
  drillTotalRepsCount: number;
  drillQueueCount: number;
}

export type ParseBackupResult =
  | {ok: true; state: AppState; exportedAt: string | null; summary: ParsedBackupSummary}
  | {ok: false; error: string};

export function buildBackupPayload(state: AppState, now: Date = new Date()): BackupPayload {
  return {
    app: 'f2l-flow',
    version: CURRENT_SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    state: {...state, learnSearch: '', advancedSearch: '', schemaVersion: CURRENT_SCHEMA_VERSION},
  };
}

export function exportBackupJson(state: AppState, now: Date = new Date()): string {
  return JSON.stringify(buildBackupPayload(state, now), null, 2);
}

export function triggerBackupDownload(state: AppState, now: Date = new Date()): string {
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const filename = `f2l-flow-backup-${yyyy}-${mm}-${dd}.json`;
  const json = exportBackupJson(state, now);
  const blob = new Blob([json], {type: 'application/json'});
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}

const KNOWN_KEYS = [
  'learnStatus',
  'learnSlots',
  'advancedLearnStatus',
  'advancedLearnSlots',
  'practice',
  'history',
  'preferred',
  'custom',
  'algMeta',
  'coachingLog',
  'completedLessons',
  'operatingMode',
  'theme',
  'srs',
  'drillBestSpeeds',
  'drillTotalReps',
  'drillRepsByDay',
  'drillPrefs',
  'drillQueue',
];

export function parseBackupJson(rawText: string): ParseBackupResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {ok: false, error: 'That file is not valid JSON.'};
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {ok: false, error: 'Invalid backup structure. Expected a F2L Flow backup object.'};
  }

  const record = parsed as Record<string, unknown>;
  let candidate: unknown = null;
  let exportedAt: string | null = null;

  if (record.app === 'f2l-flow' && record.state && typeof record.state === 'object') {
    candidate = record.state;
    exportedAt = typeof record.exportedAt === 'string' ? record.exportedAt : null;
  } else if (KNOWN_KEYS.some(k => k in record)) {
    candidate = record;
  } else {
    return {ok: false, error: 'This JSON file does not look like an F2L Flow progress backup.'};
  }

  const normalized = migrateState(candidate);
  const nextState: AppState = {
    ...normalized,
    onboardingCompleted: true,
    practice: {
      ...normalized.practice,
      active: false,
      paused: false,
      session: null,
      assisted: false,
      attemptStarted: null,
    },
  };

  const casesLearned = countCoreLearned(nextState.learnStatus);
  const advancedCasesLearned = Object.values(nextState.advancedLearnStatus || {}).filter(v => v === 'Learned').length;
  const slotsMastered = Object.keys(nextState.practice.mastered).filter(
    k => nextState.practice.mastered[k] && SLOTS.some(s => k.endsWith(`|${s}`)),
  ).length;

  const drillBestSpeedCount = Object.keys(nextState.drillBestSpeeds || {}).length;
  const drillTotalRepsCount = sumDrillTotalReps(nextState.drillTotalReps);
  const drillQueueCount = (nextState.drillQueue || []).length;

  return {
    ok: true,
    state: nextState,
    exportedAt,
    summary: {
      casesLearned,
      advancedCasesLearned,
      slotsMastered,
      historyCount: nextState.history.length+(nextState.advancedHistory?.length??0),
      lessonsCompleted: (nextState.completedLessons || []).length,
      coachingEntries: (nextState.coachingLog || []).length,
      drillBestSpeedCount,
      drillTotalRepsCount,
      drillQueueCount,
    },
  };
}
