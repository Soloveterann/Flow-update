import {useEffect, useMemo, useState} from 'react';
import {ArrowDown, ArrowUp, Play, Plus, Search, Trash2, Trophy, X} from 'lucide-react';
import {getCaseByNumber} from '../../data/cases';
import {makeSlotKey} from '../../data/slots';
import {formatDrillSpeed} from '../../domain/drill';
import type {PracticeCaseItem} from '../../domain/practiceScrambles';
import type {DrillQueueItem, SlotName} from '../../types';

export interface DrillQueueModalProps {
  open: boolean;
  onClose: () => void;
  queue: DrillQueueItem[];
  activeQueueIndex: number;
  allLibraryItems: PracticeCaseItem[];
  preferredMap: Record<string, string>;
  customMap: Record<string, string[]>;
  bestSpeeds: Record<string, number>;
  currentItem: PracticeCaseItem;
  currentAlg: string;
  onAddQueueItem: (item: {itemKey: string; label: string; slot: SlotName; alg: string}) => void;
  onMoveQueueItem: (fromIndex: number, toIndex: number) => void;
  onRemoveQueueItem: (id: string) => void;
  onClearQueue: () => void;
  onJumpToQueueIndex: (index: number) => void;
}

const SLOT_SHORT: Record<SlotName, string> = {
  'Front Right': 'FR',
  'Front Left': 'FL',
  'Back Right': 'BR',
  'Back Left': 'BL',
};

const MAX_PICKER_RESULTS = 40;

export function DrillQueueModal({
  open,
  onClose,
  queue,
  activeQueueIndex,
  allLibraryItems,
  preferredMap,
  customMap,
  bestSpeeds,
  currentItem,
  currentAlg,
  onAddQueueItem,
  onMoveQueueItem,
  onRemoveQueueItem,
  onClearQueue,
  onJumpToQueueIndex,
}: DrillQueueModalProps) {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<'all' | 'core' | 'advanced'>('all');
  const [pickerOpen, setPickerOpen] = useState(false);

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

  const currentAlreadyQueued = useMemo(
    () => queue.some(q => q.itemKey === currentItem.key && q.alg === currentAlg.trim()),
    [queue, currentItem.key, currentAlg],
  );

  const pickerResults = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    const filtered: Array<{
      item: PracticeCaseItem;
      alg: string;
      bestMps: number | null;
    }> = [];

    for (const item of allLibraryItems) {
      if (scope !== 'all' && item.kind !== scope) continue;
      const pref = (preferredMap[item.key] || '').trim();
      const customAlgs = customMap[item.key] || [];
      const defaultAlg = (item.solvingAlgorithm || '').trim();
      const primaryAlg = pref || defaultAlg;

      const candidateSet = new Set<string>();
      if (primaryAlg) candidateSet.add(primaryAlg);
      if (defaultAlg) candidateSet.add(defaultAlg);
      for (const c of customAlgs) {
        if (c.trim()) candidateSet.add(c.trim());
      }
      if (item.kind === 'core' && item.caseNo !== null) {
        const slotInfo = getCaseByNumber(item.caseNo).slots[item.slot];
        if (slotInfo?.algorithm?.trim()) candidateSet.add(slotInfo.algorithm.trim());
        for (const alt of slotInfo?.alternatives || []) {
          if (alt.trim() && trimmed) candidateSet.add(alt.trim());
        }
      }

      const keyMatchBase = `${item.label} ${item.name} ${item.slot} ${SLOT_SHORT[item.slot]} ${item.subgroup}`.toLowerCase();
      for (const alg of candidateSet) {
        if (trimmed && !keyMatchBase.includes(trimmed) && !alg.toLowerCase().includes(trimmed)) {
          continue;
        }
        const bestVal = bestSpeeds[alg];
        filtered.push({
          item,
          alg,
          bestMps: typeof bestVal === 'number' && Number.isFinite(bestVal) ? bestVal : null,
        });
        if (filtered.length >= MAX_PICKER_RESULTS) return filtered;
      }
    }
    return filtered;
  }, [allLibraryItems, scope, query, preferredMap, customMap, bestSpeeds]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Drill queue"
      onClick={onClose}
    >
      <div
        className="t-card-solid w-full max-w-lg max-h-[88vh] flex flex-col overflow-hidden"
        onClick={ev => ev.stopPropagation()}
      >
        <div
          className="px-4 py-3.5 flex items-center justify-between gap-3 border-b"
          style={{borderColor: 'var(--t-border-subtle, var(--t-border))'}}
        >
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold t-text truncate">Drill Queue</h2>
            <p className="text-[11px] t-muted">
              {queue.length === 0
                ? 'Pick algorithms to drill one after another'
                : `${queue.length} queued · tap Next when ready`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drill queue"
            className="t-well-btn w-11 h-11 inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Quick-add current algorithm & toggle full library picker */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!currentAlg.trim() || currentAlreadyQueued}
              onClick={() =>
                onAddQueueItem({
                  itemKey: currentItem.key || makeSlotKey(currentItem.caseNo ?? 1, currentItem.slot),
                  label: currentItem.label,
                  slot: currentItem.slot,
                  alg: currentAlg.trim(),
                })
              }
              className="t-btn-primary flex-1 min-h-[44px] px-3 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
            >
              <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{currentAlreadyQueued ? `${currentItem.label} in queue` : `Add ${currentItem.label} (${SLOT_SHORT[currentItem.slot]})`}</span>
            </button>
            <button
              type="button"
              onClick={() => setPickerOpen(v => !v)}
              aria-expanded={pickerOpen}
              className="t-btn-secondary min-h-[44px] px-3 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Search className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{pickerOpen ? 'Hide Library' : 'Add from Library'}</span>
            </button>
          </div>

          {/* Full library searchable picker */}
          {pickerOpen && (
            <div className="t-well p-3 space-y-2.5 rounded-[var(--t-radius-well)]">
              <div className="flex items-center gap-2">
                <input
                  type="search"
                  value={query}
                  onChange={ev => setQuery(ev.target.value)}
                  placeholder="Search F2L-1, AF2L, FR, or moves..."
                  aria-label="Search library algorithms"
                  className="t-input flex-1 min-h-[44px] px-3 text-xs"
                />
              </div>
              <div className="grid grid-cols-3 gap-1">
                {(['all', 'core', 'advanced'] as const).map(id => {
                  const active = scope === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setScope(id)}
                      className={`min-h-[38px] text-[11px] font-semibold capitalize rounded-[var(--t-radius-btn)] cursor-pointer ${
                        active ? 't-btn-primary' : 't-well t-muted'
                      }`}
                    >
                      {id}
                    </button>
                  );
                })}
              </div>

              <div className="max-h-56 overflow-y-auto space-y-1.5 pr-0.5">
                {pickerResults.length === 0 ? (
                  <p className="text-xs t-muted text-center py-4">No matching algorithms found.</p>
                ) : (
                  pickerResults.map((entry, idx) => {
                    const already = queue.some(
                      q => q.itemKey === entry.item.key && q.alg === entry.alg,
                    );
                    return (
                      <div
                        key={`${entry.item.key}-${entry.alg}-${idx}`}
                        className="flex items-center justify-between gap-2 p-2 rounded-[var(--t-radius-btn)] border"
                        style={{borderColor: 'var(--t-border-subtle, var(--t-border))'}}
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[11px] font-bold t-text">
                              {entry.item.label} · {SLOT_SHORT[entry.item.slot]}
                            </span>
                            {entry.bestMps !== null && (
                              <span className="inline-flex items-center gap-0.5 font-mono text-[10px] font-bold t-accent tabular-nums">
                                <Trophy className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                                <span>{formatDrillSpeed(entry.bestMps)}</span>
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-[11px] t-muted truncate">{entry.alg}</div>
                        </div>
                        <button
                          type="button"
                          disabled={already}
                          onClick={() =>
                            onAddQueueItem({
                              itemKey: entry.item.key,
                              label: entry.item.label,
                              slot: entry.item.slot,
                              alg: entry.alg,
                            })
                          }
                          aria-label={`Add ${entry.item.label} ${entry.item.slot}`}
                          className="t-btn-secondary min-h-[40px] min-w-[64px] px-2.5 text-xs font-semibold cursor-pointer disabled:opacity-40 shrink-0"
                        >
                          {already ? 'Added' : 'Add'}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* Ordered queue list */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold t-muted">Queue order ({queue.length})</span>
              {queue.length > 0 && (
                <button
                  type="button"
                  onClick={onClearQueue}
                  className="text-xs font-semibold t-muted hover:t-text min-h-[36px] px-2 cursor-pointer"
                >
                  Clear all
                </button>
              )}
            </div>

            {queue.length === 0 ? (
              <div className="t-well p-4 text-center text-xs t-muted rounded-[var(--t-radius-well)]">
                Your queue is empty. Add the current algorithm or pick from the full library.
              </div>
            ) : (
              <ul className="space-y-1.5">
                {queue.map((entry, idx) => {
                  const isActive = idx === activeQueueIndex;
                  const bestVal = bestSpeeds[entry.alg];
                  const bestMps = typeof bestVal === 'number' && Number.isFinite(bestVal) ? bestVal : null;
                  return (
                    <li
                      key={entry.id}
                      className={`p-2 rounded-[var(--t-radius-btn)] border flex items-center gap-2 ${
                        isActive ? 't-btn-accent-soft' : 't-well'
                      }`}
                      style={{borderColor: isActive ? 'var(--t-accent)' : 'var(--t-border-subtle, var(--t-border))'}}
                    >
                      <span className="font-mono text-xs font-bold t-muted tabular-nums w-6 text-center shrink-0">
                        {idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          onJumpToQueueIndex(idx);
                          onClose();
                        }}
                        className="min-w-0 flex-1 text-left cursor-pointer space-y-0.5 py-0.5"
                      >
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold t-text">
                            {entry.label} · {SLOT_SHORT[entry.slot]}
                          </span>
                          {bestMps !== null && (
                            <span className="inline-flex items-center gap-0.5 font-mono text-[10px] font-bold t-accent tabular-nums">
                              <Trophy className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                              <span>{formatDrillSpeed(bestMps)}</span>
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[11px] t-muted truncate">{entry.alg}</div>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => onMoveQueueItem(idx, idx - 1)}
                          aria-label={`Move ${entry.label} up`}
                          className="t-well-btn w-10 h-10 inline-flex items-center justify-center cursor-pointer disabled:opacity-30"
                        >
                          <ArrowUp className="w-4 h-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === queue.length - 1}
                          onClick={() => onMoveQueueItem(idx, idx + 1)}
                          aria-label={`Move ${entry.label} down`}
                          className="t-well-btn w-10 h-10 inline-flex items-center justify-center cursor-pointer disabled:opacity-30"
                        >
                          <ArrowDown className="w-4 h-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveQueueItem(entry.id)}
                          aria-label={`Remove ${entry.label} from queue`}
                          className="t-well-btn w-10 h-10 inline-flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        <div
          className="px-4 py-3 border-t flex items-center justify-end gap-2"
          style={{borderColor: 'var(--t-border-subtle, var(--t-border))'}}
        >
          {queue.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const target = activeQueueIndex >= 0 && activeQueueIndex < queue.length ? activeQueueIndex : 0;
                onJumpToQueueIndex(target);
                onClose();
              }}
              className="t-btn-primary min-h-[44px] px-4 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              <span>Drill queue</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="t-btn-secondary min-h-[44px] px-4 text-xs font-semibold cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
