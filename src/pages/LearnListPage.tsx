import {useMemo, useState} from 'react';
import {SearchX} from 'lucide-react';
import {F2L_CASES} from '../data/cases';
import {makeSlotKey} from '../data/slots';
import {isRotationless} from '../domain/cube';
import type {AppState, LearnSortId, LearnStatus, SlotName} from '../types';
import {LearnCaseCard} from '../components/learn/LearnCaseCard';
import {CompactFiltersToolbar, type StatusFilterId} from '../components/learn/LearnFiltersToolbar';

export interface LearnListPageProps {
  state: AppState;
  compact: boolean;
  statusFilter: StatusFilterId;
  onChangeStatusFilter: (status: StatusFilterId) => void;
  onChangeCompact: (compact: boolean) => void;
  onSelectCase: (caseNo: number, slot: SlotName) => void;
  onChangeGroup: (group: string) => void;
  onChangeSearch: (search: string) => void;
  onChangeSort: (sort: LearnSortId) => void;
}

const CORE_SORT_OPTIONS = [
  {value: 'number', label: 'Case number (1–41)'},
  {value: 'unlearned', label: 'Unlearned first'},
  {value: 'learned', label: 'Learned first'},
  {value: 'category', label: 'Group A–Z'},
];

export function LearnListPage({
  state,
  compact,
  statusFilter,
  onChangeStatusFilter,
  onChangeCompact,
  onSelectCase,
  onChangeGroup,
  onChangeSearch,
  onChangeSort,
}: LearnListPageProps) {
  const [slot, setSlot] = useState<SlotName>('Front Right');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [rotationlessOnly, setRotationlessOnly] = useState(false);

  const groups = useMemo(() => ['All groups', ...Array.from(new Set(F2L_CASES.map(c => c.group)))], []);
  const groupOptions = useMemo(
    () =>
      groups.map(grp => ({
        value: grp,
        label: grp,
        count: grp === 'All groups' ? F2L_CASES.length : F2L_CASES.filter(c => c.group === grp).length,
      })),
    [groups],
  );
  const getStatus = (caseNo: number): LearnStatus => state.learnStatus[caseNo] || 'Not Learned';

  const groupCases = useMemo(
    () => (state.learnGroup === 'All groups' ? F2L_CASES : F2L_CASES.filter(c => c.group === state.learnGroup)),
    [state.learnGroup],
  );

  const statusCounts = useMemo(() => {
    let notLearned = 0;
    let learning = 0;
    let learned = 0;
    for (const c of groupCases) {
      const st = getStatus(c.case);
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
  }, [groupCases, state.learnStatus]);

  const filtered = useMemo(() => {
    const q = state.learnSearch.trim().toLowerCase();
    let list = groupCases;
    if (statusFilter !== 'all') {
      list = list.filter(c => getStatus(c.case) === statusFilter);
    }
    if (q) {
      list = list.filter(c =>
        [String(c.case), `f2l-${c.case}`, `f2l ${c.case}`, c.group, getStatus(c.case)].some(val =>
          val.toLowerCase().includes(q),
        ),
      );
    }
    if (rotationlessOnly) {
      list = list.filter(c => isRotationless(state.preferred[makeSlotKey(c.case, slot)] || c.slots[slot].algorithm));
    }
    return [...list].sort((x, y) => {
      const lx = getStatus(x.case) === 'Learned';
      const ly = getStatus(y.case) === 'Learned';
      if (state.learnSort === 'unlearned') return Number(lx) - Number(ly) || x.case - y.case;
      if (state.learnSort === 'learned') return Number(ly) - Number(lx) || x.case - y.case;
      if (state.learnSort === 'category') return x.group.localeCompare(y.group) || x.case - y.case;
      return x.case - y.case;
    });
  }, [groupCases, statusFilter, state.learnSearch, rotationlessOnly, slot, state.learnSort, state.learnStatus, state.preferred]);

  const groupedSections = useMemo(() => {
    if (state.learnSort === 'unlearned' || state.learnSort === 'learned') return null;
    const baseGroups = groups.filter(g => g !== 'All groups');
    const ordered = state.learnSort === 'category' ? [...baseGroups].sort((x, y) => x.localeCompare(y)) : baseGroups;
    const map = new Map<string, typeof filtered>();
    for (const c of filtered) {
      const arr = map.get(c.group);
      if (arr) arr.push(c);
      else map.set(c.group, [c]);
    }
    return ordered
      .map(name => ({name, cases: map.get(name) || []}))
      .filter(sec => sec.cases.length > 0);
  }, [filtered, groups, state.learnSort]);

  const learnedTotal = statusCounts.Learned;
  const pct = groupCases.length ? Math.round((learnedTotal / groupCases.length) * 100) : 0;
  const activeFilterCount =
    (statusFilter !== 'all' ? 1 : 0) +
    (state.learnGroup !== 'All groups' ? 1 : 0) +
    (state.learnSort !== 'number' ? 1 : 0) +
    (rotationlessOnly ? 1 : 0);
  const hasAnyFilter = Boolean(state.learnSearch || activeFilterCount > 0);

  const resetAllFilters = () => {
    onChangeSearch('');
    onChangeGroup('All groups');
    onChangeStatusFilter('all');
    onChangeSort('number');
    setRotationlessOnly(false);
  };

  const gridClass = compact ? 'll-grid ll-grid-compact' : 'll-grid';

  return (
    <div className="ll-screen">
      <div className="ll-header">
        <div className="ll-header-row">
          <div className="ll-title-group">
            <h1 className="ll-h1 t-canvas-title">F2L Cases</h1>
            <span className="ll-summary t-canvas-muted">
              {learnedTotal}/{groupCases.length} learned · {pct}%
            </span>
          </div>
          <div className="flex items-center gap-3">
            {statusFilter !== 'all' && !filtersOpen && (
              <button
                type="button"
                onClick={() => onChangeStatusFilter('all')}
                className="text-xs font-semibold t-accent hover:underline cursor-pointer whitespace-nowrap"
              >
                Clear {statusFilter}
              </button>
            )}
            <span className="ll-shown t-canvas-muted">{filtered.length} shown</span>
          </div>
        </div>
        <div className="h-1.5 rounded-full t-progress-track overflow-hidden">
          <div className="h-full rounded-full t-progress-fill" style={{width: `${pct}%`}} />
        </div>
      </div>

      <CompactFiltersToolbar
        searchId="learnSearch"
        searchLabel="Search F2L cases"
        searchPlaceholder="Search cases…"
        searchValue={state.learnSearch}
        onChangeSearch={onChangeSearch}
        slot={slot}
        onChangeSlot={setSlot}
        statusFilter={statusFilter}
        onChangeStatusFilter={onChangeStatusFilter}
        statusCounts={statusCounts}
        groupLabel="F2L group"
        groupSelectId="learnGroupSelect"
        selectedGroup={state.learnGroup}
        groupOptions={groupOptions}
        onChangeGroup={onChangeGroup}
        sortSelectId="learnSort"
        sortValue={state.learnSort}
        sortOptions={CORE_SORT_OPTIONS}
        onChangeSort={val => onChangeSort(val as LearnSortId)}
        compact={compact}
        onChangeCompact={onChangeCompact}
        rotationlessOnly={rotationlessOnly}
        onToggleRotationless={() => setRotationlessOnly(v => !v)}
        filtersOpen={filtersOpen}
        onToggleFilters={() => setFiltersOpen(v => !v)}
        activeFilterCount={activeFilterCount}
        onResetFilters={resetAllFilters}
        ariaLabel="Case filters"
      />

      {filtered.length === 0 ? (
        <section className="t-card p-8 sm:p-10 text-center flex flex-col items-center gap-3" aria-live="polite">
          <span className="w-11 h-11 rounded-full t-well inline-flex items-center justify-center t-muted">
            <SearchX className="w-5 h-5" aria-hidden="true" />
          </span>
          <div className="space-y-1 max-w-sm">
            <h2 className="text-base font-semibold t-text">No matching F2L cases</h2>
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
          {groupedSections.map(sec => {
            const secLearned = sec.cases.filter(c => getStatus(c.case) === 'Learned').length;
            return (
              <section key={sec.name} className="ll-section">
                <div className="ll-section-head">
                  <div className="min-w-0">
                    <h2 className="ll-section-title t-canvas-title">{sec.name}</h2>
                    <p className="ll-section-sub t-canvas-muted">
                      {sec.cases.length} cases · {secLearned}/{sec.cases.length} learned
                    </p>
                  </div>
                </div>
                <div className={gridClass}>
                  {sec.cases.map(c => (
                    <LearnCaseCard
                      key={c.case}
                      caseInfo={c}
                      slot={slot}
                      state={state}
                      status={getStatus(c.case)}
                      compact={compact}
                      onSelectCase={onSelectCase}
                    />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="ll-section">
          <div className="ll-section-head">
            <span className="ll-section-sub t-canvas-muted">
              {filtered.length} cases sorted by {state.learnSort === 'unlearned' ? 'unlearned first' : 'learned first'}
            </span>
          </div>
          <div className={gridClass}>
            {filtered.map(c => (
              <LearnCaseCard
                key={c.case}
                caseInfo={c}
                slot={slot}
                state={state}
                status={getStatus(c.case)}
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
