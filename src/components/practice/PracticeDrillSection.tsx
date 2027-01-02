import type {PracticeDrillController} from '../../hooks/usePracticeDrill';
import type {PracticeCaseItem} from '../../domain/practiceScrambles';
import type {CrossColor, LearnStatus, MaskingMode} from '../../types';
import {DrillCasePickerModal} from './DrillCasePickerModal';
import {DrillSessionSummaryModal} from './DrillSessionSummaryModal';
import {PracticeDrillPanel} from './PracticeDrillPanel';

export interface PracticeDrillSectionProps {
  drill: PracticeDrillController;
}

/** Renders the active Drill mode control panel. */
export function PracticeDrillSection({drill}: PracticeDrillSectionProps) {
  return (
    <PracticeDrillPanel
      ref={drill.panelRef}
      moves={drill.cycle.moves}
      cycleReps={drill.cycle.repsPerSet}
      exact={drill.cycle.exact}
      targetReps={drill.targetReps}
      isAutoReps={drill.isAutoReps}
      algSourceLabel={drill.algSourceLabel}
      algOptions={drill.algOptions}
      selectedAlg={drill.activeAlg}
      onSelectAlg={drill.selectAlg}
      currentRep={drill.currentRep}
      currentMoveIdx={drill.currentMoveIdx}
      completedSets={drill.completedSets}
      isPlaying={drill.isPlaying}
      setComplete={drill.setComplete}
      loopSets={drill.loopSets}
      ghostMode={drill.ghostMode}
      ghostLevel={drill.ghostLevel}
      onToggleGhost={() => drill.onUpdateDrillPrefs({ghostMode: !drill.ghostMode})}
      pushMyLimit={drill.pushMyLimit}
      onTogglePushMyLimit={() => drill.onUpdateDrillPrefs({pushMyLimit: !drill.pushMyLimit})}
      bestMps={drill.bestMps}
      newBestFlash={drill.newBestFlash}
      countdownLeft={drill.countdownLeft}
      awaitingCleanPrompt={drill.awaitingClean}
      autoNextPending={drill.autoNextPending}
      onAnswerClean={drill.answerClean}
      onCancelPending={drill.clearPendingTimers}
      speed={drill.speed}
      onSelectAutoReps={drill.selectAutoReps}
      onSelectCustomReps={drill.selectCustomReps}
      onTogglePlay={drill.togglePlay}
      onRestart={drill.restart}
      onChangeSpeed={drill.changeSpeed}
      pendingCleanSpeed={drill.pendingCleanSpeed}
      queueCount={drill.queue.length}
      activeQueueIndex={drill.activeQueueIndex}
      onOpenQueue={() => drill.setQueueModalOpen(true)}
      onQueueNext={drill.queueNext}
      canEndSession={drill.canEndSession}
      onEndSession={drill.endSession}
    />
  );
}

export interface PracticeDrillModalsProps {
  drill: PracticeDrillController;
  weakKeys: string[];
  allLibraryItems: PracticeCaseItem[];
  preferredMap: Record<string, string>;
  customMap: Record<string, string[]>;
  bestSpeeds: Record<string, number>;
  learnStatusMap: Record<number, LearnStatus>;
  advancedLearnStatusMap: Record<string, LearnStatus>;
  crossColor: CrossColor;
  maskingMode: MaskingMode;
  currentItem: PracticeCaseItem;
}

/** Renders the multi-select Drill Case Picker and Session Summary modals. */
export function PracticeDrillModals({
  drill,
  weakKeys,
  allLibraryItems,
  preferredMap,
  customMap,
  bestSpeeds,
  learnStatusMap,
  advancedLearnStatusMap,
  crossColor,
  maskingMode,
  currentItem,
}: PracticeDrillModalsProps) {
  return (
    <>
      <DrillCasePickerModal
        weakKeys={weakKeys}
        open={drill.queueModalOpen}
        onClose={() => drill.setQueueModalOpen(false)}
        allLibraryItems={allLibraryItems}
        preferredMap={preferredMap}
        customMap={customMap}
        bestSpeeds={bestSpeeds}
        learnStatusMap={learnStatusMap}
        advancedLearnStatusMap={advancedLearnStatusMap}
        crossColor={crossColor}
        maskingMode={maskingMode}
        activeSessionKeys={drill.queue.map(q => q.itemKey)}
        currentItem={currentItem}
        currentAlg={drill.activeAlg}
        onStartSession={drill.startSession}
      />

      <DrillSessionSummaryModal
        open={drill.summaryOpen}
        summary={drill.sessionStats}
        onClose={drill.closeSummary}
      />
    </>
  );
}
