import {ChevronDown, RotateCcw, Search, SlidersHorizontal, X} from 'lucide-react';
import {GROUP_SHORT_LABELS, SLOTS} from '../../data/slots';
import type {LearnStatus, SlotName} from '../../types';
import {SlidingSegmentedBar} from '../SlidingSegmentedBar';

export type StatusFilterId = 'all' | LearnStatus;

export interface FilterSelectOption {
  value: string;
  label: string;
}

export interface CompactFiltersToolbarProps {
  searchId: string;
  searchLabel: string;
  searchPlaceholder: string;
  searchValue: string;
  onChangeSearch: (value: string) => void;
  slot: SlotName;
  onChangeSlot: (slot: SlotName) => void;
  statusFilter: StatusFilterId;
  onChangeStatusFilter: (status: StatusFilterId) => void;
  statusCounts: {
    all: number;
    'Not Learned': number;
    Learning: number;
    Learned: number;
  };
  groupLabel: string;
  groupSelectId: string;
  selectedGroup: string;
  groupOptions: Array<{value: string; label: string; count: number}>;
  onChangeGroup: (group: string) => void;
  sortSelectId: string;
  sortValue: string;
  sortOptions: FilterSelectOption[];
  onChangeSort: (sort: string) => void;
  compact: boolean;
  onChangeCompact: (compact: boolean) => void;
  filtersOpen: boolean;
  onToggleFilters: () => void;
  activeFilterCount: number;
  onResetFilters: () => void;
  ariaLabel?: string;
}

function shortSlotLabel(sName: SlotName): string {
  return sName.replace('Front ', 'F').replace('Back ', 'B').replace('Right', 'R').replace('Left', 'L');
}

export function CompactFiltersToolbar({
  searchId,
  searchLabel,
  searchPlaceholder,
  searchValue,
  onChangeSearch,
  slot,
  onChangeSlot,
  statusFilter,
  onChangeStatusFilter,
  statusCounts,
  groupLabel,
  groupSelectId,
  selectedGroup,
  groupOptions,
  onChangeGroup,
  sortSelectId,
  sortValue,
  sortOptions,
  onChangeSort,
  compact,
  onChangeCompact,
  filtersOpen,
  onToggleFilters,
  activeFilterCount,
  onResetFilters,
  ariaLabel = 'Case filters',
}: CompactFiltersToolbarProps) {
  const statusTabs: Array<{id: StatusFilterId; label: string; count: number}> = [
    {id: 'all', label: 'All', count: statusCounts.all},
    {id: 'Not Learned', label: 'To Learn', count: statusCounts['Not Learned']},
    {id: 'Learning', label: 'Learning', count: statusCounts.Learning},
    {id: 'Learned', label: 'Learned', count: statusCounts.Learned},
  ];

  return (
    <section className="ll-toolbar t-text" aria-label={ariaLabel}>
      <div className="ll-search-row">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 t-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
          <input
            id={searchId}
            type="search"
            aria-label={searchLabel}
            value={searchValue}
            onChange={ev => onChangeSearch(ev.target.value)}
            placeholder={searchPlaceholder}
            className="t-input w-full min-h-[44px] pl-9 pr-11 py-2 text-sm"
          />
          {searchValue && (
            <button
              type="button"
              onClick={() => onChangeSearch('')}
              aria-label="Clear search"
              className="absolute right-0 inset-y-0 min-w-[44px] min-h-[44px] inline-flex items-center justify-center t-muted hover:opacity-80 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleFilters}
          aria-expanded={filtersOpen}
          className={`ll-filters-btn ${filtersOpen || activeFilterCount > 0 ? 't-btn-accent-soft' : 't-btn-secondary'}`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Filters</span>
          {activeFilterCount > 0 && (
            <span className="font-mono text-[11px] font-bold tabular-nums opacity-90" aria-label={`${activeFilterCount} active filters`}>
              {activeFilterCount}
            </span>
          )}
          <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${filtersOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
      </div>

      <SlidingSegmentedBar<StatusFilterId>
        role="tablist"
        ariaLabel="Filter by learning status"
        fullWidth
        accentThumb
        size="sm"
        value={statusFilter}
        onChange={onChangeStatusFilter}
        options={statusTabs.map(tab => ({
          value: tab.id,
          label: tab.label,
          badge: <span className="ll-chip-count tabular-nums">{tab.count}</span>,
        }))}
      />

      {filtersOpen && (
        <div className="ll-options-drawer t-divider">
          <div className="ll-opt-full">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="ll-opt-label t-muted mb-0">More filters</span>
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={onResetFilters}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold t-accent hover:underline min-h-[28px] px-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  Reset all
                </button>
              )}
            </div>
          </div>

          <div>
            <span className="ll-opt-label t-muted">Slot angle</span>
            <SlidingSegmentedBar<SlotName>
              role="radiogroup"
              ariaLabel="Preview slot"
              fullWidth
              accentThumb
              size="sm"
              value={slot}
              onChange={onChangeSlot}
              options={SLOTS.map(sName => ({
                value: sName,
                label: shortSlotLabel(sName),
                title: `Preview ${sName} slot`,
              }))}
            />
          </div>

          <div>
            <label htmlFor={groupSelectId} className="ll-opt-label t-muted">
              {groupLabel}
            </label>
            <select
              id={groupSelectId}
              value={selectedGroup}
              onChange={ev => onChangeGroup(ev.target.value)}
              className="t-input w-full min-h-[44px] px-3 py-2 text-xs"
            >
              {groupOptions.map(opt => (
                <option key={opt.value} value={opt.value}>
                  {GROUP_SHORT_LABELS[opt.value] || opt.label} ({opt.count})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor={sortSelectId} className="ll-opt-label t-muted">
              Sort order
            </label>
            <select
              id={sortSelectId}
              value={sortValue}
              onChange={ev => onChangeSort(ev.target.value)}
              className="t-input w-full min-h-[44px] px-3 py-2 text-xs"
            >
              {sortOptions.map(opt => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="ll-opt-label t-muted">Card layout</span>
            <SlidingSegmentedBar<'detailed' | 'compact'>
              role="radiogroup"
              ariaLabel="Card layout"
              fullWidth
              accentThumb
              size="sm"
              value={compact ? 'compact' : 'detailed'}
              onChange={next => onChangeCompact(next === 'compact')}
              options={[
                {value: 'detailed', label: 'Detailed'},
                {value: 'compact', label: 'Compact'},
              ]}
            />
          </div>
        </div>
      )}
    </section>
  );
}
