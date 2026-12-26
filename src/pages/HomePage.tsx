import {useMemo} from 'react';
import {ArrowRight, Check, CircleDashed, Clock, History, Infinity as InfinityIcon, Layers} from 'lucide-react';
import {F2L_CASES, getCaseByNumber} from '../data/cases';
import {makeAdvancedSlotKey} from '../data/slots';
import {getTargetSolveSlotCached} from '../domain/algorithmArchive';
import {computeNextUp, countAdvancedLearned} from '../domain/coach';
import {useAlgorithmArchive} from '../hooks/useAlgorithmArchive';
import type {AppState, LearnStatus, PageId, RecentCaseEntry, SlotName} from '../types';
import {AnimNum} from '../components/AnimNum';
import {BrandLogo} from '../components/BrandLogo';
import {CaseThumbnail} from '../components/CaseThumbnail';

export interface HomePageProps {
  state: AppState;
  onNavigate: (page: PageId) => void;
  onOpenCase: (caseNo: number, slot?: SlotName) => void;
  onOpenAdvancedCase: (caseId: string, slot?: SlotName) => void;
  onOpenCasesWithStatus: (status: 'all' | LearnStatus) => void;
  onOpenAdvancedList?: () => void;
  onDrillCase?: (caseNo: number, slot: SlotName) => void;
}

const STARTER_CASE_NOS = [1, 2, 3, 4] as const;

function shortSlot(slot: SlotName): string {
  return slot.replace('Front ', 'F').replace('Back ', 'B').replace('Right', 'R').replace('Left', 'L');
}

function statusMeta(status: LearnStatus): {label: string; dotClass: string; textStyle: string} {
  if (status === 'Learned') {
    return {
      label: 'Learned',
      dotClass: 'll-dot-learned',
      textStyle: 'var(--st-learned)',
    };
  }
  if (status === 'Learning') {
    return {
      label: 'Learning',
      dotClass: 'll-dot-learning',
      textStyle: 'var(--st-learning)',
    };
  }
  return {
    label: 'Not Learned',
    dotClass: 'll-dot-not-learned',
    textStyle: 'var(--st-not-learned)',
  };
}

export function HomePage({
  state,
  onNavigate,
  onOpenCase,
  onOpenAdvancedCase,
  onOpenCasesWithStatus,
  onOpenAdvancedList,
  onDrillCase,
}: HomePageProps) {
  const recentEntries = state.recentCases || [];
  const hasAdvancedRecent = recentEntries.some(r => r.kind === 'advanced');
  const {archive, status: archiveStatus} = useAlgorithmArchive(hasAdvancedRecent);

  const nextUp = useMemo(() => computeNextUp(state), [state]);

  const coreCounts = useMemo(() => {
    let learned = 0;
    let learning = 0;
    let notLearned = 0;
    for (const c of F2L_CASES) {
      const st = state.learnStatus[c.case] || 'Not Learned';
      if (st === 'Learned') learned += 1;
      else if (st === 'Learning') learning += 1;
      else notLearned += 1;
    }
    return {learned, learning, notLearned, total: F2L_CASES.length};
  }, [state.learnStatus]);

  const advancedLearned = useMemo(
    () => countAdvancedLearned(state.advancedLearnStatus),
    [state.advancedLearnStatus],
  );

  const learnedPct = (coreCounts.learned / coreCounts.total) * 100;
  const learningPct = (coreCounts.learning / coreCounts.total) * 100;

  const renderRecentCard = (entry: RecentCaseEntry) => {
    if (entry.kind === 'core') {
      const cNo = Number(entry.id);
      const info = getCaseByNumber(cNo);
      const status: LearnStatus = state.learnStatus[cNo] || 'Not Learned';
      const meta = statusMeta(status);
      return (
        <button
          key={`core-${entry.id}`}
          type="button"
          data-learn-status={status}
          onClick={() => onOpenCase(cNo, entry.slot)}
          className="t-card ll-card t-card-interactive min-w-0"
        >
          <div className="ll-card-top">
            <span className="ll-card-num t-text">F2L-{cNo}</span>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold tabular-nums" style={{color: meta.textStyle}}>
              {status === 'Learned' ? (
                <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
              ) : status === 'Learning' ? (
                <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
              ) : (
                <CircleDashed className="w-3 h-3 shrink-0" aria-hidden="true" />
              )}
              <span>{shortSlot(entry.slot)}</span>
            </span>
          </div>
          <div className="ll-thumb-wrap">
            <CaseThumbnail
              caseNo={cNo}
              setup={info.slots[entry.slot].setup}
              slot={entry.slot}
              crossColor={state.crossColor}
              maskingMode={state.maskingMode}
              className="w-16 h-16 sm:w-[72px] sm:h-[72px]"
            />
          </div>
          <div className="ll-card-foot">
            <span className="ll-card-group t-muted">{info.group}</span>
          </div>
        </button>
      );
    }

    const adv = archive?.advancedById[entry.id];
    const status: LearnStatus = state.advancedLearnStatus[entry.id] || 'Not Learned';
    const meta = statusMeta(status);
    const slotInfo = adv?.slots[entry.slot];
    const slotKey = adv ? makeAdvancedSlotKey(adv.id, entry.slot) : '';
    const alg = slotInfo ? state.preferred[slotKey] || slotInfo.algorithm : '';
    const focusSlots = slotInfo ? getTargetSolveSlotCached(slotInfo.setup, entry.slot, alg) : undefined;
    return (
      <button
        key={`adv-${entry.id}`}
        type="button"
        data-learn-status={status}
        onClick={() => onOpenAdvancedCase(entry.id, entry.slot)}
        className="t-card ll-card t-card-interactive min-w-0"
      >
        <div className="ll-card-top">
          <span className="ll-card-num t-text truncate">{adv?.name || `AF2L-${entry.id}`}</span>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold shrink-0 tabular-nums" style={{color: meta.textStyle}}>
            {status === 'Learned' ? (
              <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
            ) : status === 'Learning' ? (
              <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
            ) : (
              <CircleDashed className="w-3 h-3 shrink-0" aria-hidden="true" />
            )}
            <span>{shortSlot(entry.slot)}</span>
          </span>
        </div>
        <div className="ll-thumb-wrap min-h-[64px] sm:min-h-[72px]">
          {slotInfo?.setup ? (
            <CaseThumbnail
              caseNo={`adv-${entry.id}`}
              label={adv?.name || `AF2L-${entry.id}`}
              setup={slotInfo.setup}
              slot={entry.slot}
              crossColor={state.crossColor}
              maskingMode={state.maskingMode}
              focusSlots={focusSlots}
              className="w-16 h-16 sm:w-[72px] sm:h-[72px]"
            />
          ) : archiveStatus === 'loading' || archiveStatus === 'idle' ? (
            <div className="w-16 h-16 sm:w-[72px] sm:h-[72px] t-well rounded-lg" aria-hidden="true" />
          ) : (
            <span className="t-well w-14 h-14 flex items-center justify-center t-accent">
              <Layers className="w-6 h-6" aria-hidden="true" />
            </span>
          )}
        </div>
        <div className="ll-card-foot">
          <span className="ll-card-group t-muted">{adv?.subgroup || 'Advanced pair'}</span>
        </div>
      </button>
    );
  };

  return (
    <div className="space-y-5 max-w-3xl mx-auto">
      {/* Brand Logo Hero Card */}
      <section className="t-card p-5 sm:p-6 flex items-center justify-center">
        <BrandLogo variant="hero" />
      </section>

      {/* Quick Status Overview (Core 41 clickable breakdown + quiet Advanced tally) */}
      <section className="t-card p-5 sm:p-6 space-y-4" aria-label="Quick status overview">
        <div className="flex items-baseline justify-between gap-3">
          <h1 className="text-base sm:text-lg font-bold tracking-tight t-text">Quick status</h1>
          <button
            type="button"
            onClick={() => onOpenCasesWithStatus('all')}
            className="text-xs font-semibold t-accent hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap min-h-[32px]"
          >
            All 41 cases
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Thin segmented bar matching floor pedestal colors */}
        <div
          className="h-2 rounded-full t-progress-track overflow-hidden flex"
          role="img"
          aria-label={`${coreCounts.learned} learned, ${coreCounts.learning} learning, ${coreCounts.notLearned} not learned out of 41`}
        >
          {learnedPct > 0 && (
            <div
              className="h-full transition-all duration-300"
              style={{width: `${learnedPct}%`, backgroundColor: 'var(--st-learned-line)'}}
            />
          )}
          {learningPct > 0 && (
            <div
              className="h-full transition-all duration-300"
              style={{width: `${learningPct}%`, backgroundColor: 'var(--st-learning-line)'}}
            />
          )}
        </div>

        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => onOpenCasesWithStatus('Learned')}
            className="t-well hover:opacity-90 transition-opacity p-3 text-left flex flex-col gap-1 cursor-pointer min-h-[68px]"
          >
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold" style={{color: 'var(--st-learned)'}}>
              <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Learned
            </span>
            <span className="text-xl sm:text-2xl font-bold t-text tabular-nums leading-none">
              <AnimNum value={coreCounts.learned} />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onOpenCasesWithStatus('Learning')}
            className="t-well hover:opacity-90 transition-opacity p-3 text-left flex flex-col gap-1 cursor-pointer min-h-[68px]"
          >
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold" style={{color: 'var(--st-learning)'}}>
              <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Learning
            </span>
            <span className="text-xl sm:text-2xl font-bold t-text tabular-nums leading-none">
              <AnimNum value={coreCounts.learning} />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onOpenCasesWithStatus('Not Learned')}
            className="t-well hover:opacity-90 transition-opacity p-3 text-left flex flex-col gap-1 cursor-pointer min-h-[68px]"
          >
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold" style={{color: 'var(--st-not-learned)'}}>
              <CircleDashed className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              To Learn
            </span>
            <span className="text-xl sm:text-2xl font-bold t-text tabular-nums leading-none">
              <AnimNum value={coreCounts.notLearned} />
            </span>
          </button>
        </div>

        <div className="pt-2.5 border-t t-divider flex items-center justify-between gap-3 text-xs">
          <span className="t-muted tabular-nums">
            Advanced cases · <span className="font-semibold t-text">{advancedLearned} learned</span>
          </span>
          <button
            type="button"
            onClick={() => (onOpenAdvancedList ? onOpenAdvancedList() : onNavigate('cases'))}
            className="font-semibold t-accent hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap min-h-[32px]"
          >
            Browse advanced
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* Next up coach recommendation (reviews always take priority over slow drill bests) */}
      <section className="t-card p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3" aria-label="Next up recommendation">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] font-semibold uppercase tracking-wider t-muted">Next up</span>
            <span className="text-xs font-bold t-text">{nextUp.title}</span>
            <span className="t-well px-1.5 py-0.5 text-[11px] font-semibold t-muted rounded-[var(--t-radius-btn)]">
              {shortSlot(nextUp.slot)}
            </span>
          </div>
          <p className="text-xs t-muted leading-snug">{nextUp.reason}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (nextUp.kind === 'slow-drill' && onDrillCase) {
              onDrillCase(nextUp.caseNo, nextUp.slot);
            } else if (nextUp.kind === 'advanced' && nextUp.advancedId) {
              onOpenAdvancedCase(nextUp.advancedId, nextUp.slot);
            } else {
              onOpenCase(nextUp.caseNo, nextUp.slot);
            }
          }}
          className="t-btn-primary min-h-[44px] px-4 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
        >
          {nextUp.kind === 'slow-drill' ? (
            <>
              <InfinityIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Drill now</span>
            </>
          ) : (
            <>
              <span>Open case</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </>
          )}
        </button>
      </section>

      {/* Recently Viewed Cases (or Starter cases for first-time learners) */}
      <section className="space-y-3" aria-label="Recently viewed cases">
        <div className="flex items-baseline justify-between gap-3 px-0.5">
          <h2 className="text-base sm:text-lg font-bold tracking-tight t-canvas-title inline-flex items-center gap-2">
            <History className="w-4 h-4 t-accent shrink-0" aria-hidden="true" />
            <span>{recentEntries.length > 0 ? 'Recently viewed' : 'Start with these cases'}</span>
          </h2>
          {recentEntries.length > 0 && (
            <span className="text-xs t-canvas-muted tabular-nums">{recentEntries.length} recent</span>
          )}
        </div>

        {recentEntries.length > 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 sm:gap-3">
            {recentEntries.map(renderRecentCard)}
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs sm:text-sm t-canvas-muted px-0.5">
              Cases you open will appear here so you can jump right back in.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
              {STARTER_CASE_NOS.map(cNo => {
                const info = getCaseByNumber(cNo);
                const status: LearnStatus = state.learnStatus[cNo] || 'Not Learned';
                return (
                  <button
                    key={cNo}
                    type="button"
                    data-learn-status={status}
                    onClick={() => onOpenCase(cNo, 'Front Right')}
                    className="t-card ll-card t-card-interactive min-w-0"
                  >
                    <div className="ll-card-top">
                      <span className="ll-card-num t-text">F2L-{cNo}</span>
                      <span className="text-[11px] font-semibold t-muted">FR</span>
                    </div>
                    <div className="ll-thumb-wrap">
                      <CaseThumbnail
                        caseNo={cNo}
                        setup={info.slots['Front Right'].setup}
                        slot="Front Right"
                        crossColor={state.crossColor}
                        maskingMode={state.maskingMode}
                        className="w-16 h-16 sm:w-[72px] sm:h-[72px]"
                      />
                    </div>
                    <div className="ll-card-foot">
                      <span className="ll-card-group t-muted">{info.group}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
