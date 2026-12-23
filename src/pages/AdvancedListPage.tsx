import {useMemo, useState} from 'react';
import {AlertCircle, Loader2, RefreshCw, SearchX} from 'lucide-react';
import {makeAdvancedSlotKey} from '../data/slots';
import {ADVANCED_SUBGROUPS} from '../domain/algorithmArchive';
import {isRotationless} from '../domain/cube';
import {useAlgorithmArchive} from '../hooks/useAlgorithmArchive';
import type {AdvancedSortId, AppState, LearnStatus, SlotName} from '../types';
import {AdvancedCaseCard} from '../components/learn/AdvancedCaseCard';
import {CompactFiltersToolbar, type StatusFilterId} from '../components/learn/LearnFiltersToolbar';

export interface AdvancedListPageProps {
  state: AppState;
  compact: boolean;
  onChangeCompact: (compact: boolean) => void;
  onSelectCase: (caseId: string, slot: SlotName) => void;
  onChangeGroup: (group: string) => void;
  onChangeSearch: (search: string) => void;
  onChangeSort: (sort: AdvancedSortId) => void;
}

const ADVANCED_SORT_OPTIONS = [
  {value: 'order', label: 'Library order'},
  {value: 'unlearned', label: 'Unlearned first'},
  {value: 'learned', label: 'Learned first'},
  {value: 'subgroup', label: 'Subgroup A–Z'},
];

export function AdvancedListPage({
  state,
  compact,
  onChangeCompact,
  onSelectCase,
  onChangeGroup,
  onChangeSearch,
  onChangeSort,
}: AdvancedListPageProps) {
  const {archive, status, error, retry} = useAlgorithmArchive(true);
  const [slot, setSlot] = useState<SlotName>(state.slot);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [rotationlessOnly, setRotationlessOnly] = useState(false);
  const [statusFilter, setStatusFilter] = useState<StatusFilterId>('all');

  const cases = archive?.advancedCases || [];
  const groups = useMemo(() => ['All groups', ...ADVANCED_SUBGROUPS], []);
  const groupOptions = useMemo(
    () =>
      groups.map(grp => ({
        value: grp,
        label: grp,
        count: grp === 'All groups' ? cases.length : cases.filter(c => c.subgroup === grp).length,
      })),
    [groups, cases],
  );
  const getStatus = (caseId: string): LearnStatus => state.advancedLearnStatus[caseId] || 'Not Learned';

  const groupCases = useMemo(
    () => (state.advancedGroup === 'All groups' ? cases : cases.filter(c => c.subgroup === state.advancedGroup)),
    [cases, state.advancedGroup],
  );

  const statusCounts = useMemo(() => {
    let notLearned = 0;
    let learning = 0;
    let learned = 0;
    for (const c of groupCases) {
      const st = getStatus(c.id);
      if (st === 'Learned') learned++;
      else if (st === 'Learning') learning++;
      else notLearned++;
    }
    return {
      all: groupCases.length,
      'Not Learned': notLearned,
      Learning: learning,
      Learned: learned,
    };
  }, [groupCases, state.advancedLearnStatus]);

  const filtered = useMemo(() => {
    const q = state.advancedSearch.trim().toLowerCase();
    let list = groupCases;
    if (statusFilter !== 'all') {
      list = list.filter(c => getStatus(c.id) === statusFilter);
    }
    if (q) {
      list = list.filter(c =>
        [c.id, c.name, `af2l ${c.id}`, c.subgroup, getStatus(c.id), c.slots[slot].algorithm].some(val =>
          val.toLowerCase().includes(q),
        ),
      );
    }
    if (rotationlessOnly) {
      list = list.filter(c => {
        const alg = state.preferred[makeAdvancedSlotKey(c.id, slot)] || c.slots[slot].algorithm;
        return isRotationless(alg);
      });
    }
    const orderMap = new Map(cases.map((c, idx) => [c.id, idx]));
    return [...list].sort((x, y) => {
      const lx = getStatus(x.id) === 'Learned';
      const ly = getStatus(y.id) === 'Learned';
      const ox = orderMap.get(x.id) ?? 0;
      const oy = orderMap.get(y.id) ?? 0;
      if (state.advancedSort === 'unlearned') return Number(lx) - Number(ly) || ox - oy;
      if (state.advancedSort === 'learned') return Number(ly) - Number(lx) || ox - oy;
      if (state.advancedSort === 'subgroup') return x.subgroup.localeCompare(y.subgroup) || ox - oy;
      return ox - oy;
    });
  }, [
    cases,
    groupCases,
    statusFilter,
    state.advancedSearch,
    rotationlessOnly,
    slot,
    state.advancedSort,
    state.advancedLearnStatus,
    state.preferred,
  ]);

  const groupedSections = useMemo(() => {
    if (state.advancedSort === 'unlearned' || state.advancedSort === 'learned') return null;
    const ordered =
      state.advancedSort === 'subgroup' ? [...ADVANCED_SUBGROUPS].sort((a, b) => a.localeCompare(b)) : ADVANCED_SUBGROUPS;
    const map = new Map<string, typeof filtered>();
    for (const c of filtered) {
      const arr = map.get(c.subgroup);
      if (arr) arr.push(c);
      else map.set(c.subgroup, [c]);
    }
    return ordered.map(name => ({name, cases: map.get(name) || []})).filter(sec => sec.cases.length > 0);
  }, [filtered, state.advancedSort]);

  const learnedTotal = statusCounts.Learned;
  const activeFilterCount =
    (statusFilter !== 'all' ? 1 : 0) +
    (state.advancedGroup !== 'All groups' ? 1 : 0) +
    (state.advancedSort !== 'order' ? 1 : 0) +
    (rotationlessOnly ? 1 : 0);
  const hasAnyFilter = Boolean(state.advancedSearch || activeFilterCount > 0);
  const gridClass = compact ? 'll-grid ll-grid-compact' : 'll-grid';

  const resetAllFilters = () => {
    onChangeSearch('');
    onChangeGroup('All groups');
    setStatusFilter('all');
    onChangeSort('order');
    setRotationlessOnly(false);
  };

  if (status === 'loading' || status === 'idle') {
    return (
      <div className="ll-screen">
        <div className="ll-header">
          <div className="ll-header-row">
            <div className="ll-title-group">
              <h1 className="ll-h1 t-canvas-title">Advanced cases</h1>
              <span className="ll-summary t-canvas-muted">Trapped-piece pairs</span>
            </div>
          </div>
        </div>
        <section className="t-card p-10 text-center flex flex-col items-center gap-3" role="status">
          <Loader2 className="w-6 h-6 animate-spin t-accent" aria-hidden="true" />
          <div className="space-y-1">
            <h2 className="text-sm font-semibold t-text">Loading advanced cases</h2>
            <p className="text-xs t-muted">Preparing trapped-piece pairs and algorithms across all 4 slots.</p>
          </div>
        </section>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="ll-screen">
        <div className="ll-header">
          <h1 className="ll-h1 t-canvas-title">Advanced cases</h1>
        </div>
        <section className="t-card p-8 text-center flex flex-col items-center gap-3" role="alert">
          <span className="w-11 h-11 rounded-full t-well inline-flex items-center justify-center t-danger">
            <AlertCircle className="w-5 h-5" aria-hidden="true" />
          </span>
          <div className="space-y-1 max-w-sm">
            <h2 className="text-base font-semibold t-text">Could not load Advanced F2L</h2>
            <p className="text-xs t-muted leading-relaxed">{error || 'Please check your connection and try again.'}</p>
          </div>
          <button
            type="button"
            onClick={retry}
            className="t-btn-secondary inline-flex items-center gap-1.5 px-4 min-h-[44px] text-xs font-semibold cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Retry
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="ll-screen">
      <div className="ll-header">
        <div className="ll-header-row">
          <div className="ll-title-group">
            <h1 className="ll-h1 t-canvas-title">Advanced cases</h1>
            <span className="ll-summary t-canvas-muted tabular-nums">
              {learnedTotal}/{groupCases.length} learned
            </span>
          </div>
          <div className="flex items-center gap-3">
            {statusFilter !== 'all' && !filtersOpen && (
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className="text-xs font-semibold t-accent hover:underline cursor-pointer whitespace-nowrap"
              >
                Clear {statusFilter}
              </button>
            )}
            <span className="ll-shown t-canvas-muted tabular-nums">
              {filtered.length} shown
            </span>
          </div>
        </div>
      </div>

      <CompactFiltersToolbar
        searchId="advancedSearch"
        searchLabel="Search Advanced F2L cases"
        searchPlaceholder="Search AF2L cases or moves…"
        searchValue={state.advancedSearch}
        onChangeSearch={onChangeSearch}
        slot={slot}
        onChangeSlot={setSlot}
        statusFilter={statusFilter}
        onChangeStatusFilter={setStatusFilter}
        statusCounts={statusCounts}
        groupLabel="Subgroup"
        groupSelectId="advancedGroupSelect"
        selectedGroup={state.advancedGroup}
        groupOptions={groupOptions}
        onChangeGroup={onChangeGroup}
        sortSelectId="advancedSort"
        sortValue={state.advancedSort}
        sortOptions={ADVANCED_SORT_OPTIONS}
        onChangeSort={val => onChangeSort(val as AdvancedSortId)}
        compact={compact}
        onChangeCompact={onChangeCompact}
        rotationlessOnly={rotationlessOnly}
        onToggleRotationless={() => setRotationlessOnly(v => !v)}
        filtersOpen={filtersOpen}
        onToggleFilters={() => setFiltersOpen(v => !v)}
        activeFilterCount={activeFilterCount}
        onResetFilters={resetAllFilters}
        ariaLabel="Advanced F2L filters"
      />

      {filtered.length === 0 ? (
        <section className="t-card p-8 sm:p-10 text-center flex flex-col items-center gap-3" aria-live="polite">
          <span className="w-11 h-11 rounded-full t-well inline-flex items-center justify-center t-muted">
            <SearchX className="w-5 h-5" aria-hidden="true" />
          </span>
          <div className="space-y-1 max-w-sm">
            <h2 className="text-base font-semibold t-text">No matching Advanced F2L cases</h2>
            <p className="text-xs t-muted leading-relaxed">
              {rotationlessOnly
                ? `No rotationless cases match the active filters for ${slot}.`
                : 'Try adjusting your search query or filters.'}
            </p>
          </div>
          {hasAnyFilter && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="t-btn-secondary px-4 min-h-[44px] text-xs font-semibold cursor-pointer"
            >
              Reset filters
            </button>
          )}
        </section>
      ) : groupedSections ? (
        <div className="ll-sections">
          {groupedSections.map(sec => (
            <section key={sec.name} className="ll-section">
              <div className="ll-section-head">
                <div className="min-w-0">
                  <h2 className="ll-section-title t-canvas-title">{sec.name}</h2>
                  <p className="ll-section-sub t-canvas-muted tabular-nums">
                    {sec.cases.length} cases
                  </p>
                </div>
              </div>
              <div className={gridClass}>
                {sec.cases.map(c => (
                  <AdvancedCaseCard
                    key={c.id}
                    caseInfo={c}
                    slot={slot}
                    state={state}
                    status={getStatus(c.id)}
                    compact={compact}
                    onSelectCase={onSelectCase}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="ll-section">
          <div className="ll-section-head">
            <span className="ll-section-sub t-canvas-muted tabular-nums">
              {filtered.length} cases sorted by {state.advancedSort === 'unlearned' ? 'unlearned first' : 'learned first'}
            </span>
          </div>
          <div className={gridClass}>
            {filtered.map(c => (
              <AdvancedCaseCard
                key={c.id}
                caseInfo={c}
                slot={slot}
                state={state}
                status={getStatus(c.id)}
                compact={compact}
                onSelectCase={onSelectCase}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
