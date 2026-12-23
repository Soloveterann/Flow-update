import {Check} from 'lucide-react';
import type {F2LCase} from '../../types';
import {GROUP_SHORT_LABELS, makeSlotKey, SLOTS} from '../../data/slots';
import type {AppState, LearnStatus, SlotName} from '../../types';
import {CaseThumbnail} from '../CaseThumbnail';

export interface LearnCaseCardProps {
  caseInfo: F2LCase;
  slot: SlotName;
  state: AppState;
  status: LearnStatus;
  compact: boolean;
  onSelectCase: (caseNo: number, slot: SlotName) => void;
}

export function LearnCaseCard({
  caseInfo,
  slot,
  state,
  status,
  compact,
  onSelectCase,
}: LearnCaseCardProps) {
  const isLearned = status === 'Learned';
  const isLearning = status === 'Learning';
  const masteredCount = SLOTS.filter(sName => !!state.practice.mastered[makeSlotKey(caseInfo.case, sName)]).length;
  const slotInfo = caseInfo.slots[slot];
  const alg = state.preferred[makeSlotKey(caseInfo.case, slot)] || slotInfo.algorithm;

  if (compact) {
    return (
      <button
        type="button"
        onClick={() => onSelectCase(caseInfo.case, slot)}
        data-learn-status={status}
        className="t-card t-card-interactive group ll-card ll-card-compact"
      >
        <div className="ll-card-top">
          <span className="ll-card-num t-text">F2L-{caseInfo.case}</span>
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
            caseNo={caseInfo.case}
            setup={slotInfo.setup}
            slot={slot}
            crossColor={state.crossColor}
            maskingMode={state.maskingMode}
            className="w-14 h-14 transition-transform duration-200 group-hover:scale-105"
          />
        </div>
        <div className="h-1 rounded-full t-progress-track overflow-hidden w-full">
          <div className="h-full rounded-full t-progress-fill" style={{width: `${masteredCount * 25}%`}} />
        </div>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onSelectCase(caseInfo.case, slot)}
      data-learn-status={status}
      className="t-card t-card-interactive group ll-card"
    >
      <div className="ll-card-top">
        <span className="ll-card-num t-text">F2L-{caseInfo.case}</span>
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
          <span className="ll-badge-not-learned">
            <span className="ll-dot-not-learned" aria-hidden="true" />
            {masteredCount}/4
          </span>
        )}
      </div>
      <div className="ll-thumb-wrap">
        <CaseThumbnail
          caseNo={caseInfo.case}
          setup={slotInfo.setup}
          slot={slot}
          crossColor={state.crossColor}
          maskingMode={state.maskingMode}
          className="w-16 h-16 sm:w-20 sm:h-20 transition-transform duration-200 group-hover:scale-105"
        />
      </div>
      <div className="ll-card-foot">
        <span className="ll-card-group t-muted">{GROUP_SHORT_LABELS[caseInfo.group] || caseInfo.group}</span>
        <div className="ll-card-alg-row">
          <span className="ll-card-alg t-text">{alg}</span>
          {isLearned && <span className="ll-card-mastery t-muted shrink-0">{masteredCount}/4</span>}
        </div>
        <div className="h-1 rounded-full t-progress-track overflow-hidden">
          <div className="h-full rounded-full t-progress-fill" style={{width: `${masteredCount * 25}%`}} />
        </div>
      </div>
    </button>
  );
}
