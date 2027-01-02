import {useTraining} from '../../training/Training';
import {targetKey} from '../../domain/dashboard';
import {useEffect, useState} from 'react';
import {Check, Target, Undo2} from 'lucide-react';
import {SLOTS} from '../../data/slots';
import {deriveLearnStatusFromCount, SLOT_SHORT_LABELS} from '../../domain/learnProgress';
import type {SlotBadgeInfo, SlotName} from '../../types';

// Spatial 2x2 order matching the 4 corners of the 3D cube stage above
const GRID_SLOTS: SlotName[] = ['Back Left', 'Back Right', 'Front Left', 'Front Right'];

export interface CaseSlotProgressRowProps {
  activeSlot: SlotName;
  slotBadges?: Partial<Record<SlotName, SlotBadgeInfo>>;
  onToggleSlot: (slot: SlotName, nextLearned: boolean) => void;
  onMarkAllLearned?: () => void;
  onDrill: () => void;
}

export function CaseSlotProgressRow({
  activeSlot,
  slotBadges,
  onToggleSlot,
  onMarkAllLearned,
  onDrill,
}: CaseSlotProgressRowProps) {
  const {state}=useTraining();
  const mastered=(slot:SlotName)=>state.practice.mastered[targetKey({id:state.advancedDetail?state.advancedCaseId:state.caseNo,slot})];
  const learnedCount = SLOTS.reduce((acc, s) => acc + (slotBadges?.[s]?.mastered ? 1 : 0), 0);
  const derivedStatus = SLOTS.every(mastered)?'Mastered':deriveLearnStatusFromCount(learnedCount);
  const [addedSlots, setAddedSlots] = useState<SlotName[] | null>(null);
  const canUndo = addedSlots !== null && learnedCount === SLOTS.length;
  const canMarkAll = learnedCount < SLOTS.length && onMarkAllLearned;

  useEffect(() => {
    if (!addedSlots) return;
    const timer = window.setTimeout(() => setAddedSlots(null), 8000);
    return () => window.clearTimeout(timer);
  }, [addedSlots]);

  function undoMarkAll() {
    addedSlots?.forEach(slot => onToggleSlot(slot, false));
    setAddedSlots(null);
  }

  const statusColor =
    derivedStatus === 'Learned'||derivedStatus === 'Mastered'
      ? 'var(--st-learned)'
      : derivedStatus === 'Learning'
        ? 'var(--st-learning)'
        : 'var(--t-text)';

  return (
    <div
      className="cs-slot-progress t-well p-2 sm:p-2.5 flex items-stretch gap-2.5 sm:gap-3"
      data-slot-progress=""
      data-learn-status={derivedStatus}
    >
      {/* Left: Compact 2x2 Slot Toggle Grid mirroring the 3D cube corners */}
      <div
        className="grid grid-cols-2 grid-rows-2 gap-1 shrink-0 self-center"
        style={{width: 'var(--slot-width)', aspectRatio: '1'}}
        role="group"
        aria-label="Toggle learned slots for this case"
      >
        {GRID_SLOTS.map(slot => {
          const isLearned = Boolean(slotBadges?.[slot]?.mastered);
          const isActive = slot === activeSlot;
          const shortLabel = SLOT_SHORT_LABELS[slot];

          return (
            <button
              key={slot}
              type="button"
              data-slot-pill={slot}
              aria-pressed={isLearned}
              aria-label={
                isLearned
                  ? `${slot} slot learned, click to unmark`
                  : `Mark ${slot} slot learned`
              }
              title={
                isLearned
                  ? `${slot} learned — click to unmark`
                  : `Mark ${slot} slot learned`
              }
              onClick={() => {
                setAddedSlots(null);
                onToggleSlot(slot, !isLearned);
              }}
              className="inline-flex items-center justify-center gap-0.5 text-[11px] font-semibold cursor-pointer transition-colors"
              style={{
                border: 0,
                color: isLearned ? 'var(--st-learned)' : 'var(--t-text)',
                textDecoration: isActive ? 'underline 2px var(--t-accent)' : undefined,
                textUnderlineOffset: '4px',
                outlineOffset: '-3px',
              }}
            >
              {mastered(slot)?<span aria-label="Mastered">★</span>:isLearned && <Check className="cs-slot-check size-3 stroke-[3]" aria-hidden="true" />}
              <span>{shortLabel}</span>
            </button>
          );
        })}
      </div>

      <div className="flex-1 min-w-0 flex flex-col justify-center gap-2">
        <div
          role="status"
          data-derived-status={derivedStatus}
          className="flex flex-wrap items-center justify-between gap-x-2 text-xs font-semibold"
        >
          <span style={{color: statusColor}}>{derivedStatus}</span>
          <span className="t-muted tabular-nums font-medium">{learnedCount}/{SLOTS.length} slots</span>
        </div>
        <div className="flex gap-1.5 min-h-11 text-xs font-semibold">
          {canUndo && (
            <button
              type="button"
              className="t-btn-secondary flex-1 inline-flex items-center justify-center gap-1 cursor-pointer"
              onClick={undoMarkAll}
            >
              <Undo2 className="size-3.5" aria-hidden="true" />
              Undo
            </button>
          )}
          {canMarkAll && (
            <button
              type="button"
              className="t-btn-secondary flex-1 min-h-10 px-1 cursor-pointer"
              onClick={() => {
                setAddedSlots(SLOTS.filter(slot => !slotBadges?.[slot]?.mastered));
                onMarkAllLearned();
              }}
            >
              Mark all learned
            </button>
          )}
          <button
            type="button"
            onClick={onDrill}
            title={`Drill this case (${activeSlot})`}
            aria-label={`Quick Drill this case in ${activeSlot} slot`}
            className={`t-btn-accent-soft inline-flex items-center justify-center gap-1 min-h-10 px-2 cursor-pointer ${
              canMarkAll || canUndo ? '' : 'flex-1'
            }`}
          >
            <Target className="size-3.5" aria-hidden="true" />
            Quick Drill
          </button>
        </div>
      </div>
    </div>
  );
}
