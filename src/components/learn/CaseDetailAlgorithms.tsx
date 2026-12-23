import {useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  Hand,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {verifyF2LStatusCached} from '../../domain/algorithmArchive';
import {classifyAlgStyle, countRotations} from '../../domain/coach';
import {countMoves, isRotationless, isValidNotation, tokenizeMoves} from '../../domain/cube';
import type {ArchiveLoadStatus} from '../../hooks/useAlgorithmArchive';
import type {AlgUserMeta, SlotAlgorithmData, SlotName} from '../../types';
import {AlgorithmCompareModal, type AlgorithmCompareItem} from './AlgorithmCompareModal';

export interface CaseDetailAlgorithmsProps {
  /** Stable identifier for clearing draft error on case change. */
  itemKey: string;
  slot: SlotName;
  slotInfo: SlotAlgorithmData;
  /** Additional verbatim alternatives from the full JSON archive shown when expanded. */
  archiveExtras?: string[];
  archiveStatus?: ArchiveLoadStatus;
  archiveError?: string | null;
  onRetryArchive?: () => void;
  /** Number of top alternatives (beyond primary) visible before expanding. Undefined = all slotInfo.alternatives. */
  initialAltLimit?: number;
  preferredAlg: string;
  activeAlg: string;
  mode: 'solve' | 'setup';
  customAlgs: string[];
  algMeta?: Record<string, AlgUserMeta>;
  hasOverrides: boolean;
  onSetPreferred: (alg: string) => void;
  onUpdateAlgMeta?: (algKey: string, patch: Partial<AlgUserMeta>) => void;
  onPreviewAlg: (alg: string) => void;
  onOpenFingerTricks?: (alg: string) => void;
  onAddCustom: (alg: string) => void;
  onEditCustom: (index: number) => void;
  onDeleteCustom: (index: number) => void;
  onRestoreOriginals: () => void;
}

interface AlgEntry {
  key: string;
  metaKey: string;
  alg: string;
  kind: 'original' | 'curated' | 'archive' | 'custom';
  customIndex: number;
  moveCount: number;
  rotationless: boolean;
  rotations: number;
  styleTag: 'sledgehammer' | 'rotationless' | 'intuitive' | null;
}

export function CaseDetailAlgorithms({
  itemKey,
  slot,
  slotInfo,
  archiveExtras = [],
  archiveStatus = 'ready',
  archiveError = null,
  onRetryArchive,
  initialAltLimit,
  preferredAlg,
  activeAlg,
  mode,
  customAlgs,
  algMeta = {},
  hasOverrides,
  onSetPreferred,
  onUpdateAlgMeta,
  onPreviewAlg,
  onOpenFingerTricks,
  onAddCustom,
  onEditCustom,
  onDeleteCustom,
  onRestoreOriginals,
}: CaseDetailAlgorithmsProps) {
  const [draft, setDraft] = useState('');
  const [draftError, setDraftError] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [algSearch, setAlgSearch] = useState('');
  const [rotationlessOnly, setRotationlessOnly] = useState(false);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareLeft, setCompareLeft] = useState<string | null>(null);
  const [compareRight, setCompareRight] = useState<string | null>(null);

  useEffect(() => {
    setDraftError(null);
    setExpanded(false);
    setAlgSearch('');
    setRotationlessOnly(false);
    setFavoritesOnly(false);
    setCompareOpen(false);
  }, [itemKey, slot]);

  const {topEntries, extraEntries, allCustomEntries} = useMemo(() => {
    const toEntry = (alg: string, kind: AlgEntry['kind'], idx: number, customIndex = -1): AlgEntry => {
      return {
        key: `${kind}-${idx}-${alg}`,
        metaKey: `${itemKey}|${slot}|${alg}`,
        alg,
        kind,
        customIndex,
        moveCount: countMoves(tokenizeMoves(alg)),
        rotationless: isRotationless(alg),
        rotations: countRotations(alg),
        styleTag: classifyAlgStyle(alg, kind === 'original'),
      };
    };

    const primary = toEntry(slotInfo.algorithm, 'original', 0);
    const curatedAlts = slotInfo.alternatives || [];
    const splitAt = initialAltLimit === undefined ? curatedAlts.length : Math.min(initialAltLimit, curatedAlts.length);

    const top: AlgEntry[] = [primary];
    const extra: AlgEntry[] = [];

    curatedAlts.slice(0, splitAt).forEach((alg, i) => {
      top.push(toEntry(alg, 'curated', i + 1));
    });
    curatedAlts.slice(splitAt).forEach((alg, i) => {
      extra.push(toEntry(alg, 'archive', i));
    });
    archiveExtras.forEach((alg, i) => {
      extra.push(toEntry(alg, 'archive', curatedAlts.length + i));
    });

    const customs = customAlgs.map((alg, i) => toEntry(alg, 'custom', i, i));
    return {topEntries: top, extraEntries: extra, allCustomEntries: customs};
  }, [itemKey, slot, slotInfo.algorithm, slotInfo.alternatives, archiveExtras, customAlgs, initialAltLimit]);

  const allEntries = useMemo(
    () => [...topEntries, ...extraEntries, ...allCustomEntries],
    [topEntries, extraEntries, allCustomEntries],
  );

  const hasRotatingAlgs = useMemo(
    () => allEntries.some(entry => !entry.rotationless),
    [allEntries],
  );

  const visibleEntries = useMemo(() => {
    const orderWithPinned = (entries: AlgEntry[]): AlgEntry[] => {
      const seen = new Set<string>();
      const deduped: AlgEntry[] = [];
      for (const entry of entries) {
        if (seen.has(entry.alg)) continue;
        seen.add(entry.alg);
        deduped.push(entry);
      }

      const preferred = deduped.filter(e => e.alg === preferredAlg);
      const pinnedFavs = deduped.filter(
        e => e.alg !== preferredAlg && Boolean(algMeta[e.metaKey]?.favorite),
      );
      const rest = deduped.filter(
        e => e.alg !== preferredAlg && !Boolean(algMeta[e.metaKey]?.favorite),
      );
      return [...preferred, ...pinnedFavs, ...rest];
    };

    if (!expanded && !favoritesOnly && !rotationlessOnly) {
      const pinnedExtras = extraEntries.filter(
        e => e.alg === preferredAlg || Boolean(algMeta[e.metaKey]?.favorite),
      );
      return orderWithPinned([...topEntries, ...pinnedExtras, ...allCustomEntries]);
    }

    const q = algSearch.trim().toLowerCase();
    const filtered = allEntries.filter(entry => {
      const meta = algMeta[entry.metaKey];
      if (favoritesOnly && !meta?.favorite) return false;
      if (rotationlessOnly && !entry.rotationless) return false;
      if (q && !entry.alg.toLowerCase().includes(q)) return false;
      return true;
    });
    return orderWithPinned(filtered);
  }, [
    expanded,
    favoritesOnly,
    rotationlessOnly,
    topEntries,
    extraEntries,
    allCustomEntries,
    allEntries,
    preferredAlg,
    algSearch,
    algMeta,
  ]);

  const compareOptions = useMemo<AlgorithmCompareItem[]>(() => {
    const seen = new Set<string>();
    const out: AlgorithmCompareItem[] = [];
    for (const entry of allEntries) {
      if (seen.has(entry.alg)) continue;
      seen.add(entry.alg);
      out.push({
        alg: entry.alg,
        label:
          entry.alg === preferredAlg
            ? 'Preferred'
            : entry.kind === 'original'
              ? 'Standard'
              : entry.kind === 'custom'
                ? 'Custom'
                : 'Alternative',
        isCustom: entry.kind === 'custom',
        meta: algMeta[entry.metaKey],
      });
    }
    return out;
  }, [allEntries, preferredAlg, algMeta]);

  const openCompare = (primaryAlg?: string) => {
    if (compareOptions.length < 2) return;
    const first = primaryAlg || compareOptions[0].alg;
    const second = compareOptions.find(o => o.alg !== first)?.alg || compareOptions[1].alg;
    setCompareLeft(first);
    setCompareRight(second);
    setCompareOpen(true);
  };

  const favoriteCount = useMemo(
    () => allEntries.filter(e => Boolean(algMeta[e.metaKey]?.favorite)).length,
    [allEntries, algMeta],
  );

  const totalExtraCount = extraEntries.length;
  const hasFilters = Boolean(algSearch.trim() || rotationlessOnly || favoritesOnly);
  const showHeaderActions = Boolean(onOpenFingerTricks || compareOptions.length >= 2 || hasOverrides);

  return (
    <section className="t-card cd-card cd-algs">
      {showHeaderActions && (
        <div className="cd-section-head">
          <div className="flex flex-wrap items-center gap-2">
            {onOpenFingerTricks && (
              <button
                type="button"
                onClick={() => onOpenFingerTricks(activeAlg)}
                className="t-btn-secondary inline-flex items-center gap-1.5 px-3 min-h-[38px] text-xs font-semibold cursor-pointer"
              >
                <Hand className="w-3.5 h-3.5" aria-hidden="true" />
                Finger Tricks
              </button>
            )}
            {compareOptions.length >= 2 && (
              <button
                type="button"
                onClick={() => openCompare(preferredAlg)}
                className="t-btn-secondary inline-flex items-center gap-1.5 px-3 min-h-[38px] text-xs font-semibold cursor-pointer"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
                Compare
              </button>
            )}
          </div>
          {hasOverrides && (
            <button type="button" onClick={onRestoreOriginals} className="cd-link t-muted shrink-0">
              Restore originals
            </button>
          )}
        </div>
      )}

      {(expanded || favoriteCount > 0 || hasRotatingAlgs || hasFilters) && (
        <div className="t-well p-2.5 flex flex-col sm:flex-row sm:items-center gap-2" style={{borderRadius: 'var(--t-radius-well)'}}>
          {expanded && (
            <div className="relative flex-1 min-w-0">
              <Search
                className="w-3.5 h-3.5 t-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Filter algorithms"
                value={algSearch}
                onChange={ev => setAlgSearch(ev.target.value)}
                placeholder="Filter moves (e.g. f, r, M, S)…"
                className="t-input w-full min-h-[40px] pl-8 pr-9 text-xs font-mono"
              />
              {algSearch && (
                <button
                  type="button"
                  aria-label="Clear algorithm filter"
                  onClick={() => setAlgSearch('')}
                  className="absolute right-0 inset-y-0 min-w-[36px] inline-flex items-center justify-center t-muted hover:opacity-80 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-1.5">
            {(hasRotatingAlgs || rotationlessOnly) && (
              <button
                type="button"
                aria-pressed={rotationlessOnly}
                onClick={() => setRotationlessOnly(v => !v)}
                className={`px-3 min-h-[40px] text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  rotationlessOnly ? 't-btn-accent-soft' : 't-btn-secondary'
                }`}
              >
                Rotationless only
              </button>
            )}
            {(favoriteCount > 0 || favoritesOnly) && (
              <button
                type="button"
                aria-pressed={favoritesOnly}
                onClick={() => setFavoritesOnly(v => !v)}
                className={`inline-flex items-center gap-1 px-3 min-h-[40px] text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  favoritesOnly ? 't-btn-accent-soft' : 't-btn-secondary'
                }`}
              >
                <Star className="w-3 h-3" aria-hidden="true" />
                Favourites ({favoriteCount})
              </button>
            )}
          </div>
        </div>
      )}

      {visibleEntries.length === 0 ? (
        <div className="t-well p-4 text-center space-y-2" style={{borderRadius: 'var(--t-radius-well)'}}>
          <p className="text-xs t-muted">No algorithms match your active filter.</p>
          <button
            type="button"
            onClick={() => {
              setAlgSearch('');
              setRotationlessOnly(false);
              setFavoritesOnly(false);
            }}
            className="t-btn-secondary px-3.5 min-h-[40px] text-xs font-semibold cursor-pointer"
          >
            Reset filter
          </button>
        </div>
      ) : (
        <div
          role="radiogroup"
          aria-label="Preferred algorithm"
          className={`cd-alg-list ${expanded && visibleEntries.length > 10 ? 'cd-alg-list-scroll' : ''}`}
        >
          {visibleEntries.map(entry => {
            const isOriginal = entry.kind === 'original';
            const isCustom = entry.kind === 'custom';
            const isPreferred = entry.alg === preferredAlg;
            const isActive = entry.alg === activeAlg && mode === 'solve';
            const verifyStatus = isCustom ? 'full' : verifyF2LStatusCached(slotInfo.setup, entry.alg);
            const meta = algMeta[entry.metaKey] || {};

            return (
              <div key={entry.key} className="space-y-1.5">
                <div className={`cd-alg ${isActive ? 'is-active' : ''}`}>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={isPreferred}
                    onClick={() => onSetPreferred(entry.alg)}
                    aria-label={
                      isPreferred ? `${entry.alg} is your preferred algorithm` : `Make ${entry.alg} your preferred algorithm`
                    }
                    title={isPreferred ? 'Preferred' : 'Make preferred'}
                    className={`cd-radio ${isPreferred ? 'is-on' : ''}`}
                  >
                    <span className="cd-radio-dot" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onPreviewAlg(entry.alg)}
                    aria-label={`Play ${entry.alg} on the cube`}
                    className="cd-alg-body"
                  >
                    <code className="cd-alg-text t-text">{entry.alg}</code>
                    <span className="cd-alg-meta t-muted tabular-nums">
                      {isPreferred ? 'Preferred' : isOriginal ? 'Standard' : isCustom ? 'Custom' : 'Alternative'}
                      {isPreferred && !isOriginal ? (isCustom ? ' · custom' : ' · alternative') : ''}
                      {entry.styleTag === 'sledgehammer' ? ' · sledgehammer' : entry.styleTag === 'intuitive' && !isPreferred ? ' · intuitive' : ''}
                      {` · ${entry.moveCount} ${entry.moveCount === 1 ? 'move' : 'moves'}`}
                      {entry.rotationless ? ' · rotationless' : ` · ${entry.rotations} rot`}
                      {verifyStatus === 'partial' && (
                        <span
                          title="Preserves the cross and solves one of the two open F2L slots (leaves one slot open as an empty slot)."
                        >
                          {' · 1-pair solve (empty slot)'}
                        </span>
                      )}
                      {verifyStatus === 'invalid' && (
                        <span
                          className="cd-warn"
                          title="Does not solve the cross and F2L slots from this setup in the move engine."
                        >
                          {' · '}
                          <AlertTriangle className="w-3 h-3" aria-hidden="true" /> not engine-verified
                        </span>
                      )}
                    </span>
                  </button>
                  <div className="cd-alg-actions">
                    {onOpenFingerTricks && (
                      <button
                        type="button"
                        aria-label={`Open Finger Tricks for ${entry.alg}`}
                        title="Finger Tricks"
                        onClick={() => onOpenFingerTricks(entry.alg)}
                        className="cd-icon-btn cd-ghost"
                      >
                        <Hand className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}
                    {onUpdateAlgMeta && (
                      <button
                        type="button"
                        aria-label={meta.favorite ? `Remove ${entry.alg} from favourites` : `Favourite ${entry.alg}`}
                        aria-pressed={Boolean(meta.favorite)}
                        title={meta.favorite ? 'Favourited' : 'Favourite algorithm'}
                        onClick={() => onUpdateAlgMeta(entry.metaKey, {favorite: !meta.favorite})}
                        className="cd-icon-btn cd-ghost"
                      >
                        <Star
                          className={`w-4 h-4 ${meta.favorite ? 'fill-amber-400 text-amber-400' : ''}`}
                          aria-hidden="true"
                        />
                      </button>
                    )}
                    {isCustom && (
                      <>
                        <button
                          type="button"
                          aria-label="Edit custom algorithm"
                          title="Edit custom algorithm"
                          onClick={() => onEditCustom(entry.customIndex)}
                          className="cd-icon-btn cd-ghost"
                        >
                          <Pencil className="w-4 h-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label="Delete custom algorithm"
                          title="Delete custom algorithm"
                          onClick={() => onDeleteCustom(entry.customIndex)}
                          className="cd-icon-btn cd-ghost cd-danger"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {archiveStatus === 'loading' && (
        <div className="flex items-center gap-2 text-xs t-muted py-1" role="status">
          <Loader2 className="w-3.5 h-3.5 animate-spin t-accent" aria-hidden="true" />
          <span>Loading full alternative archive…</span>
        </div>
      )}

      {archiveStatus === 'error' && (
        <div className="t-well p-3 flex flex-wrap items-center justify-between gap-2 text-xs" role="alert">
          <span className="t-muted">{archiveError || 'Could not load extra alternatives.'}</span>
          {onRetryArchive && (
            <button
              type="button"
              onClick={onRetryArchive}
              className="t-btn-secondary inline-flex items-center gap-1.5 px-3 min-h-[40px] text-xs font-semibold cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              Retry
            </button>
          )}
        </div>
      )}

      {totalExtraCount > 0 && (
        <button
          type="button"
          onClick={() => setExpanded(v => !v)}
          aria-expanded={expanded}
          className="t-btn-secondary w-full inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] text-xs font-semibold cursor-pointer"
        >
          {expanded ? (
            <>
              <ChevronUp className="w-4 h-4" aria-hidden="true" />
              <span>Hide alternatives</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-4 h-4" aria-hidden="true" />
              <span>Show alternatives ({totalExtraCount} more)</span>
            </>
          )}
        </button>
      )}

      {addOpen ? (
        <form
          className="cd-add"
          onSubmit={ev => {
            ev.preventDefault();
            const value = draft.trim();
            if (!value) {
              setDraftError('Enter an algorithm in standard notation.');
              return;
            }
            if (isValidNotation(value)) {
              setDraftError(null);
              onAddCustom(value);
              setDraft('');
              setAddOpen(false);
            } else {
              setDraftError("Not valid notation. Use moves like R U R' U2 r M x.");
            }
          }}
        >
          <label htmlFor="newAlgInput" className="cd-label t-muted">
            Custom algorithm
          </label>
          <div className="cd-add-row">
            <input
              id="newAlgInput"
              type="text"
              autoFocus
              value={draft}
              onChange={ev => {
                setDraft(ev.target.value);
                setDraftError(null);
              }}
              placeholder="e.g. R U' R' U2 R U' R'"
              className="t-input cd-input"
            />
            <div className="cd-add-actions">
              <button type="submit" className="t-btn-accent-soft cd-small-btn">
                Add
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddOpen(false);
                  setDraft('');
                  setDraftError(null);
                }}
                className="t-btn-secondary cd-small-btn"
              >
                Cancel
              </button>
            </div>
          </div>
          {draftError && (
            <p className="cd-error" role="alert">
              {draftError}
            </p>
          )}
        </form>
      ) : (
        <button type="button" onClick={() => setAddOpen(true)} className="cd-link t-accent">
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          Add custom algorithm
        </button>
      )}

      <AlgorithmCompareModal
        open={compareOpen}
        setup={slotInfo.setup}
        title={`${itemKey.startsWith('adv-') ? 'Advanced ' : 'F2L '}${itemKey.replace(/^(std|adv)-/, '')} · ${slot}`}
        left={compareOptions.find(o => o.alg === compareLeft) || compareOptions[0] || null}
        right={compareOptions.find(o => o.alg === compareRight) || compareOptions[1] || null}
        allOptions={compareOptions}
        onChangeLeft={setCompareLeft}
        onChangeRight={setCompareRight}
        onSwap={() => {
          const prevLeft = compareLeft;
          setCompareLeft(compareRight);
          setCompareRight(prevLeft);
        }}
        onPreview={onPreviewAlg}
        onSetPreferred={onSetPreferred}
        onClose={() => setCompareOpen(false)}
      />
    </section>
  );
}
