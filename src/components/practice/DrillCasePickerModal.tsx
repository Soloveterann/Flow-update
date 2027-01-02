import {useEffect, useMemo, useState} from 'react';
import {Check, Play, Search, Shuffle, Trophy, X} from 'lucide-react';
import {getCaseByNumber} from '../../data/cases';
import {formatDrillSpeed} from '../../domain/drill';
import type {PracticeCaseItem} from '../../domain/practiceScrambles';
import type {CrossColor, DrillQueueItem, LearnStatus, MaskingMode, SlotName} from '../../types';
import {CaseThumbnail} from '../CaseThumbnail';
import {SlidingSegmentedBar} from '../SlidingSegmentedBar';

export interface DrillCasePickerModalProps {
  open: boolean;
  onClose: () => void;
  weakKeys: string[];
  allLibraryItems: PracticeCaseItem[];
  preferredMap: Record<string, string>;
  customMap: Record<string, string[]>;
  bestSpeeds: Record<string, number>;
  learnStatusMap: Record<number, LearnStatus>;
  advancedLearnStatusMap: Record<string, LearnStatus>;
  crossColor: CrossColor;
  maskingMode: MaskingMode;
  activeSessionKeys: string[];
  currentItem: PracticeCaseItem;
  currentAlg: string;
  onStartSession: (items: Array<{itemKey: string; label: string; slot: SlotName; alg: string}>) => void;
}

type ScopeFilter = 'all' | 'core' | 'advanced';
type StatusFilter = 'all' | 'Not Learned' | 'Learning' | 'Learned';
type OrderMode = 'ordered' | 'shuffled';

const SLOT_SHORT: Record<SlotName, string> = {
  'Front Right': 'FR',
  'Front Left': 'FL',
  'Back Right': 'BR',
  'Back Left': 'BL',
};

const MAX_RENDERED_CARDS = 64;

function resolvePrimaryAlg(
  item: PracticeCaseItem,
  preferredMap: Record<string, string>,
  customMap: Record<string, string[]>,
): string {
  const pref = (preferredMap[item.key] || '').trim();
  if (pref) return pref;
  const customFirst = (customMap[item.key] || []).find(a => a.trim())?.trim();
  if (customFirst) return customFirst;
  if (item.solvingAlgorithm?.trim()) return item.solvingAlgorithm.trim();
  if (item.kind === 'core' && item.caseNo !== null) {
    return getCaseByNumber(item.caseNo).slots[item.slot]?.algorithm?.trim() || '';
  }
  return '';
}

function resolveStatus(
  item: PracticeCaseItem,
  learnStatusMap: Record<number, LearnStatus>,
  advancedLearnStatusMap: Record<string, LearnStatus>,
): LearnStatus {
  if (item.kind === 'core' && item.caseNo !== null) {
    return learnStatusMap[item.caseNo] || 'Not Learned';
  }
  return advancedLearnStatusMap[item.caseId] || 'Not Learned';
}

export function DrillCasePickerModal({
  open,
  onClose,
  weakKeys,
  allLibraryItems,
  preferredMap,
  customMap,
  bestSpeeds,
  learnStatusMap,
  advancedLearnStatusMap,
  crossColor,
  maskingMode,
  activeSessionKeys,
  currentItem,
  currentAlg,
  onStartSession,
}: DrillCasePickerModalProps) {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<ScopeFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [orderMode, setOrderMode] = useState<OrderMode>('ordered');
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set(activeSessionKeys));

  useEffect(() => {
    if (!open) return;
    setSelectedKeys(new Set(activeSessionKeys.length > 0 ? activeSessionKeys : [currentItem.key]));
  }, [open, activeSessionKeys, currentItem.key]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const enrichedItems = useMemo(() => {
    return allLibraryItems.map(item => {
      const alg =
        item.key === currentItem.key && currentAlg.trim()
          ? currentAlg.trim()
          : resolvePrimaryAlg(item, preferredMap, customMap);
      const status = resolveStatus(item, learnStatusMap, advancedLearnStatusMap);
      const bestRaw = bestSpeeds[alg];
      const bestMps = typeof bestRaw === 'number' && Number.isFinite(bestRaw) ? bestRaw : null;
      return {item, alg, status, bestMps};
    });
  }, [allLibraryItems, currentItem.key, currentAlg, preferredMap, customMap, bestSpeeds, learnStatusMap, advancedLearnStatusMap]);

  const filteredItems = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    return enrichedItems.filter(entry => {
      if (scope !== 'all' && entry.item.kind !== scope) return false;
      if (statusFilter !== 'all' && entry.status !== statusFilter) return false;
      if (!trimmed) return true;
      const haystack =
        `${entry.item.label} ${entry.item.name} ${entry.item.slot} ${SLOT_SHORT[entry.item.slot]} ${entry.item.subgroup} ${entry.alg}`.toLowerCase();
      return haystack.includes(trimmed);
    });
  }, [enrichedItems, scope, statusFilter, query]);

  const displayedItems = useMemo(
    () => filteredItems.slice(0, MAX_RENDERED_CARDS),
    [filteredItems],
  );

  const toggleKey = (key: string) => {
    setSelectedKeys(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleSelectFiltered = () => {
    setSelectedKeys(prev => {
      const next = new Set(prev);
      for (const entry of filteredItems) {
        if (entry.alg) next.add(entry.item.key);
      }
      return next;
    });
  };

  const handleClear = () => setSelectedKeys(new Set());

  const startWeakQueue = () => {
    const chosen = weakKeys.flatMap(key => {
      const entry = enrichedItems.find(row => row.item.key === key);
      if (!entry?.alg) return [];
      return [{itemKey: key, label: entry.item.label, slot: entry.item.slot, alg: entry.alg}];
    });
    if (!chosen.length) return;
    onStartSession(chosen);
    onClose();
  };

  const handleConfirm = () => {
    const chosen: Array<{itemKey: string; label: string; slot: SlotName; alg: string}> = [];
    for (const entry of enrichedItems) {
      if (selectedKeys.has(entry.item.key) && entry.alg) {
        chosen.push({
          itemKey: entry.item.key,
          label: entry.item.label,
          slot: entry.item.slot,
          alg: entry.alg,
        });
      }
    }
    if (chosen.length === 0) return;
    if (orderMode === 'shuffled' && chosen.length > 1) {
      for (let i = chosen.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [chosen[i], chosen[j]] = [chosen[j], chosen[i]];
      }
    }
    onStartSession(chosen);
    onClose();
  };

  if (!open) return null;

  const selectedCount = selectedKeys.size;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Choose cases for drill session"
      onClick={onClose}
    >
      <div
        className="t-card-solid w-full sm:max-w-2xl max-h-[90dvh] rounded-t-2xl sm:rounded-2xl flex flex-col overflow-hidden"
        onClick={ev => ev.stopPropagation()}
      >
        {/* Header */}
        <div
          className="px-4 py-3.5 flex items-center justify-between gap-3 border-b"
          style={{borderColor: 'var(--t-border-subtle, var(--t-border))'}}
        >
          <div className="min-w-0">
            <h2 className="text-base font-bold t-text truncate">Choose Cases to Drill</h2>
            <p className="text-xs t-muted tabular-nums">
              {selectedCount === 0
                ? 'Select one or more cases to start a drill session'
                : `${selectedCount} ${selectedCount === 1 ? 'case' : 'cases'} selected`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close case picker"
            className="t-well-btn w-11 h-11 inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Search & filters */}
        <div
          className="p-3 sm:p-4 space-y-2.5 border-b"
          style={{borderColor: 'var(--t-border-subtle, var(--t-border))'}}
        >
          {weakKeys.length ? (
            <button type="button" onClick={startWeakQueue}
              className="t-btn-accent-soft w-full min-h-[44px] px-3 py-2 cursor-pointer text-left">
              <span className="block text-xs font-bold">Start weak queue ({weakKeys.length})</span>
              <span className="block text-[11px]">Replace queue with missed, due and learning slots across all cases.</span>
            </button>
          ) : (
            <p className="t-muted text-xs">Missed sets and due reviews will appear here as a weak queue.</p>
          )}
          <div className="relative">
            <Search
              className="w-4 h-4 t-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={ev => setQuery(ev.target.value)}
              placeholder="Search F2L-1, AF2L, slot (FR/FL/BR/BL), or moves…"
              aria-label="Search cases to drill"
              className="t-input w-full min-h-[44px] pl-9 pr-10 text-xs sm:text-sm"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-0 inset-y-0 w-11 inline-flex items-center justify-center t-muted hover:opacity-80 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[auto_1fr] gap-2 items-center">
            <SlidingSegmentedBar<ScopeFilter>
              role="radiogroup"
              ariaLabel="Filter by library"
              size="sm"
              accentThumb
              value={scope}
              onChange={setScope}
              options={[
                {value: 'all', label: 'All'},
                {value: 'core', label: 'Core 41'},
                {value: 'advanced', label: 'Advanced', disabled: !allLibraryItems.some(item => item.kind === 'advanced')},
              ]}
            />
            <SlidingSegmentedBar<StatusFilter>
              role="radiogroup"
              ariaLabel="Filter by learning status"
              fullWidth
              size="sm"
              accentThumb
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                {value: 'all', label: 'Any'},
                {value: 'Not Learned', label: 'New'},
                {value: 'Learning', label: 'Learning'},
                {value: 'Learned', label: 'Learned'},
              ]}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="t-muted tabular-nums">
              Showing {displayedItems.length}
              {filteredItems.length > displayedItems.length ? ` of ${filteredItems.length}` : ''} matching
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSelectFiltered}
                disabled={filteredItems.length === 0}
                className="font-semibold t-accent hover:underline min-h-[32px] px-1.5 cursor-pointer disabled:opacity-40"
              >
                Select filtered
              </button>
              <span className="t-muted" aria-hidden="true">·</span>
              <button
                type="button"
                onClick={handleClear}
                disabled={selectedCount === 0}
                className="font-semibold t-muted hover:t-text min-h-[32px] px-1.5 cursor-pointer disabled:opacity-40"
              >
                Clear
              </button>
            </div>
          </div>
        </div>

        {/* Selectable case grid */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4">
          {displayedItems.length === 0 ? (
            <div className="t-well p-6 text-center text-xs t-muted rounded-[var(--t-radius-well)]">
              No cases match your current search and filters.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {displayedItems.map(entry => {
                const isSelected = selectedKeys.has(entry.item.key);
                return (
                  <button
                    key={entry.item.key}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => toggleKey(entry.item.key)}
                    className={`p-2.5 rounded-[var(--t-radius-btn)] border flex items-center gap-3 text-left transition-colors cursor-pointer ${
                      isSelected ? 't-btn-accent-soft' : 't-well hover:opacity-95'
                    }`}
                    style={{
                      borderColor: isSelected
                        ? 'var(--t-accent)'
                        : 'var(--t-border-subtle, var(--t-border))',
                    }}
                  >
                    <div className="relative shrink-0 w-12 h-12 flex items-center justify-center rounded-lg overflow-hidden bg-black/5">
                      <CaseThumbnail
                        caseNo={entry.item.caseNo ?? 1}
                        setup={entry.item.scrambleSetup}
                        slot={entry.item.slot}
                        crossColor={crossColor}
                        maskingMode={maskingMode}
                        className="w-12 h-12"
                        label={entry.item.label}
                      />
                    </div>

                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold t-text truncate">
                          {entry.item.label} · {SLOT_SHORT[entry.item.slot]}
                        </span>
                        <span className="text-[11px] t-muted ml-auto shrink-0">{entry.status}</span>
                      </div>
                      <div className="font-mono text-[11px] t-muted truncate">{entry.alg || 'No algorithm'}</div>
                      {entry.bestMps !== null && (
                        <div className="inline-flex items-center gap-1 font-mono text-[10px] font-bold t-accent tabular-nums">
                          <Trophy className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                          <span>{formatDrillSpeed(entry.bestMps)}</span>
                        </div>
                      )}
                    </div>

                    <span
                      aria-hidden="true"
                      className={`w-6 h-6 rounded-full inline-flex items-center justify-center shrink-0 border transition-colors ${
                        isSelected
                          ? 'border-[var(--t-accent)] bg-[var(--t-accent)] text-white'
                          : 'border-[var(--t-border)] bg-transparent'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5" strokeWidth={2.6} />}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer confirmation */}
        <div
          className="px-4 py-3 border-t flex flex-wrap items-center justify-between gap-2"
          style={{borderColor: 'var(--t-border-subtle, var(--t-border))'}}
        >
          <SlidingSegmentedBar<OrderMode>
            role="radiogroup"
            ariaLabel="Session order"
            size="sm"
            accentThumb
            value={orderMode}
            onChange={setOrderMode}
            options={[
              {value: 'ordered', label: 'In order'},
              {
                value: 'shuffled',
                label: (
                  <>
                    <Shuffle className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>Shuffle</span>
                  </>
                ),
              },
            ]}
          />

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="t-btn-secondary min-h-[44px] px-4 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={selectedCount === 0}
              onClick={handleConfirm}
              className="t-btn-primary min-h-[44px] px-4 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
            >
              <Play className="w-3.5 h-3.5 fill-current shrink-0" aria-hidden="true" />
              <span>Start session ({selectedCount})</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export type {DrillQueueItem};
