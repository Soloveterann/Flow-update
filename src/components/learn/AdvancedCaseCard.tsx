import {Check} from 'lucide-react';
import {GROUP_SHORT_LABELS, makeAdvancedSlotKey} from '../../data/slots';
import {getTargetSolveSlotCached} from '../../domain/algorithmArchive';
import type {AdvancedF2LCase, AppState, LearnStatus, SlotName} from '../../types';
import {CaseThumbnail} from '../CaseThumbnail';

export interface AdvancedCaseCardProps {
  caseInfo: AdvancedF2LCase;
  slot: SlotName;
  state: AppState;
  status: LearnStatus;
  compact: boolean;
  onSelectCase: (caseId: string, slot: SlotName) => void;
}

export function AdvancedCaseCard({
  caseInfo,
  slot,
  state,
  status,
  compact,
  onSelectCase,
}: AdvancedCaseCardProps) {
  const isLearned = status === 'Learned';
  const isLearning = status === 'Learning';
  const slotInfo = caseInfo.slots[slot];
  const slotKey = makeAdvancedSlotKey(caseInfo.id, slot);
  const alg = state.preferred[slotKey] || slotInfo.algorithm;
  const totalAlts = slotInfo.alternatives.length;
  const focusSlots = getTargetSolveSlotCached(slotInfo.setup, slot, alg);

  if (compact) {
    return (
      <button
        type="button"
        onClick={() => onSelectCase(caseInfo.id, slot)}
        data-learn-status={status}
        className="t-card t-card-interactive group ll-card ll-card-compact"
      >
        <div className="ll-card-top">
          <span className="ll-card-num t-text">{caseInfo.name}</span>
          {isLearned ? (
            <span className="ll-dot-learned" title="Learned">
              <Check className="w-2.5 h-2.5" aria-hidden="true" />
            </span>
          ) : isLearning ? (
            <span className="ll-dot-learning" title="Learning" />
          ) : (
            <span className="ll-dot-not-learned" title="Not Learned" />
          )}
        </div>
        <div className="ll-thumb-wrap">
          <CaseThumbnail
            caseNo={`adv-${caseInfo.id}`}
            label={caseInfo.name}
            setup={slotInfo.setup}
            slot={slot}
            crossColor={state.crossColor}
            maskingMode={state.maskingMode}
            focusSlots={focusSlots}
            className="w-14 h-14 transition-transform duration-200 group-hover:scale-105"
          />
        </div>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onSelectCase(caseInfo.id, slot)}
      data-learn-status={status}
      className="t-card t-card-interactive group ll-card"
    >
      <div className="ll-card-top">
        <span className="ll-card-num t-text">{caseInfo.name}</span>
        {isLearned ? (
          <span className="ll-badge-learned">
            <Check className="w-2.5 h-2.5" aria-hidden="true" />
            Learned
          </span>
        ) : isLearning ? (
          <span className="ll-badge-learning">
            <span className="ll-dot-learning" aria-hidden="true" />
            Learning
          </span>
        ) : (
          <span className="ll-badge-not-learned tabular-nums">
            <span className="ll-dot-not-learned" aria-hidden="true" />
            {totalAlts + 1} algs
          </span>
        )}
      </div>
      <div className="ll-thumb-wrap">
        <CaseThumbnail
          caseNo={`adv-${caseInfo.id}`}
          label={caseInfo.name}
          setup={slotInfo.setup}
          slot={slot}
          crossColor={state.crossColor}
          maskingMode={state.maskingMode}
          focusSlots={focusSlots}
          className="w-16 h-16 sm:w-20 sm:h-20 transition-transform duration-200 group-hover:scale-105"
        />
      </div>
      <div className="ll-card-foot">
        <span className="ll-card-group t-muted">{GROUP_SHORT_LABELS[caseInfo.subgroup] || caseInfo.subgroup}</span>
        <div className="ll-card-alg-row">
          <span className="ll-card-alg t-text">{alg}</span>
          {isLearned && <span className="ll-card-mastery t-muted shrink-0 tabular-nums">{totalAlts + 1}</span>}
        </div>
      </div>
    </button>
  );
}
