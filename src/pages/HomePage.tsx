import {useMemo} from 'react';
import {
  ArrowRight,
  BarChart3,
  Check,
  ChevronRight,
  CircleDashed,
  Clock,
  Layers,
  Sparkles,
  Star,
} from 'lucide-react';
import {F2L_CASES, getCaseByNumber} from '../data/cases';
import {makeAdvancedSlotKey} from '../data/slots';
import {getTargetSolveSlotCached} from '../domain/algorithmArchive';
import {computeNextUp} from '../domain/coach';
import {useAlgorithmArchive} from '../hooks/useAlgorithmArchive';
import type {AppState, LearnStatus, PageId, RecentCaseEntry, SlotName} from '../types';
import {AnimNum} from '../components/AnimNum';
import {CaseThumbnail} from '../components/CaseThumbnail';
import {HeroOrbitCube} from '../components/home/HeroOrbitCube';

export interface HomePageProps {
  state: AppState;
  onNavigate: (page: PageId) => void;
  onOpenCase: (caseNo: number, slot?: SlotName) => void;
  onOpenAdvancedCase: (caseId: string, slot?: SlotName) => void;
  onOpenCasesWithStatus: (status: 'all' | LearnStatus) => void;
  onOpenAdvancedList?: () => void;
  onDrillCase?: (caseNo: number, slot: SlotName) => void;
  onReviewDue?: () => void;
  onContinueDrillQueue?: () => void;
  onOpenPractice?: () => void;
  onSaveDailyGoal?: (goal: number) => void;
}

const STARTER_CASE_NOS = [1, 2, 3, 4] as const;

function StatusGlyph({status, size = 'sm'}: {status: LearnStatus; size?: 'sm' | 'md'}) {
  if (status === 'Learned') {
    return (
      <span
        className={size === 'md' ? 'hv-stat-check-ring' : 'hv-stat-check-ring scale-90'}
        aria-hidden="true"
      >
        <Check className="w-3 h-3 stroke-[2.8]" />
      </span>
    );
  }
  if (status === 'Learning') {
    return (
      <Clock
        className={size === 'md' ? 'w-5 h-5 shrink-0' : 'w-4 h-4 shrink-0'}
        style={{color: 'var(--st-learning)'}}
        aria-hidden="true"
      />
    );
  }
  return (
    <CircleDashed
      className={size === 'md' ? 'w-5 h-5 shrink-0 opacity-85' : 'w-4 h-4 shrink-0 opacity-75'}
      style={{color: 'var(--st-not-learned, var(--t-text-muted))'}}
      aria-hidden="true"
    />
  );
}

function RecommendedWaveDecor() {
  return (
    <svg
      className="pointer-events-none absolute inset-x-0 bottom-0 w-full h-[58%] z-0 opacity-90"
      viewBox="0 0 600 180"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="hvWaveFill1" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="var(--t-accent)" stopOpacity="0.22" />
          <stop offset="48%" stopColor="var(--t-accent)" stopOpacity="0.07" />
          <stop offset="100%" stopColor="var(--t-accent)" stopOpacity="0.24" />
        </linearGradient>
        <linearGradient id="hvWaveStroke" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="var(--t-accent)" stopOpacity="0" />
          <stop offset="28%" stopColor="var(--t-accent)" stopOpacity="0.44" />
          <stop offset="68%" stopColor="var(--t-accent)" stopOpacity="0.26" />
          <stop offset="100%" stopColor="var(--t-accent)" stopOpacity="0.52" />
        </linearGradient>
      </defs>
      <path
        d="M0 112 C125 68, 225 148, 360 114 C465 88, 535 128, 600 84 L600 180 L0 180 Z"
        fill="url(#hvWaveFill1)"
      />
      <path
        d="M0 128 C110 156, 245 78, 392 126 C475 152, 545 102, 600 112"
        fill="none"
        stroke="url(#hvWaveStroke)"
        strokeWidth="1.5"
      />
      <path
        d="M0 98 C145 58, 258 138, 412 96 C492 74, 550 112, 600 74"
        fill="none"
        stroke="url(#hvWaveStroke)"
        strokeWidth="1"
        opacity="0.65"
      />
    </svg>
  );
}

export function HomePage({
  state,
  onOpenCase,
  onOpenAdvancedCase,
  onOpenCasesWithStatus,
  onDrillCase,
}: HomePageProps) {
  const isBrick = state.theme === 'brick-studio';
  const recentEntries = state.recentCases || [];
  const nextUp = useMemo(() => computeNextUp(state), [state]);
  const hasAdvancedRecent = recentEntries.some(r => r.kind === 'advanced');
  const needArchive = hasAdvancedRecent || nextUp.kind === 'advanced';
  const {archive, status: archiveStatus} = useAlgorithmArchive(needArchive);

  const coreCounts = useMemo(() => {
    let learned = 0;
    let learning = 0;
    let notLearned = 0;
    for (const c of F2L_CASES) {
      const st: LearnStatus = state.learnStatus[c.case] || 'Not Learned';
      if (st === 'Learned') learned += 1;
      else if (st === 'Learning') learning += 1;
      else notLearned += 1;
    }
    return {learned, learning, notLearned, total: F2L_CASES.length};
  }, [state.learnStatus]);

  const learnedPct = (coreCounts.learned / coreCounts.total) * 100;
  const learnedPctRounded = Math.round(learnedPct);
  const progressBarWidth = coreCounts.learned > 0 ? Math.max(4, learnedPct) : 0;

  const openNextUpTarget = () => {
    if (nextUp.kind === 'slow-drill' && onDrillCase) {
      onDrillCase(nextUp.caseNo, nextUp.slot);
    } else if (nextUp.kind === 'advanced' && nextUp.advancedId) {
      onOpenAdvancedCase(nextUp.advancedId, nextUp.slot);
    } else {
      onOpenCase(nextUp.caseNo, nextUp.slot);
    }
  };

  const visibleRecentEntries = recentEntries.slice(0, 4);

  const nextUpVisual = useMemo(() => {
    if (nextUp.kind === 'advanced' && nextUp.advancedId) {
      const adv = archive?.advancedById[nextUp.advancedId];
      const slotInfo = adv?.slots[nextUp.slot];
      const slotKey = adv ? makeAdvancedSlotKey(adv.id, nextUp.slot) : '';
      const alg = slotInfo ? state.preferred[slotKey] || slotInfo.algorithm : '';
      const focusSlots = slotInfo
        ? getTargetSolveSlotCached(slotInfo.setup, nextUp.slot, alg)
        : undefined;
      return {
        isAdvanced: true,
        caseKey: `adv-${nextUp.advancedId}`,
        label: adv?.name || nextUp.title,
        setup: slotInfo?.setup || null,
        focusSlots,
      };
    }
    const info = getCaseByNumber(nextUp.caseNo);
    return {
      isAdvanced: false,
      caseKey: nextUp.caseNo,
      label: nextUp.title,
      setup: info.slots[nextUp.slot]?.setup || info.slots['Front Right'].setup,
      focusSlots: undefined,
    };
  }, [archive, nextUp, state.preferred]);

  const renderRecentCard = (entry: RecentCaseEntry) => {
    if (entry.kind === 'core') {
      const cNo = Number(entry.id);
      const info = getCaseByNumber(cNo);
      const status: LearnStatus = state.learnStatus[cNo] || 'Not Learned';
      return (
        <button
          key={`core-${entry.id}`}
          type="button"
          data-learn-status={status}
          onClick={() => onOpenCase(cNo, entry.slot)}
          className="hv-recent-card group"
        >
          <div className="min-w-0 flex-1 pr-1">
            <div className="text-[14px] sm:text-[15px] font-bold tracking-tight t-text truncate">
              F2L-{cNo}
            </div>
            <div className="text-[11px] sm:text-xs t-muted truncate mt-0.5 leading-snug">
              {info.group}
            </div>
          </div>

          <div className="shrink-0 flex items-center gap-1.5">
            <CaseThumbnail
              caseNo={cNo}
              setup={info.slots[entry.slot].setup}
              slot={entry.slot}
              crossColor={state.crossColor}
              maskingMode={state.maskingMode}
              className="w-11 h-11 sm:w-12 sm:h-12 shrink-0"
            />
            <span className="self-start pt-0.5 shrink-0" title={status}>
              <StatusGlyph status={status} size="sm" />
            </span>
          </div>
        </button>
      );
    }

    const adv = archive?.advancedById[entry.id];
    const status: LearnStatus = state.advancedLearnStatus[entry.id] || 'Not Learned';
    const slotInfo = adv?.slots[entry.slot];
    const slotKey = adv ? makeAdvancedSlotKey(adv.id, entry.slot) : '';
    const alg = slotInfo ? state.preferred[slotKey] || slotInfo.algorithm : '';
    const focusSlots = slotInfo
      ? getTargetSolveSlotCached(slotInfo.setup, entry.slot, alg)
      : undefined;

    return (
      <button
        key={`adv-${entry.id}`}
        type="button"
        data-learn-status={status}
        onClick={() => onOpenAdvancedCase(entry.id, entry.slot)}
        className="hv-recent-card group"
      >
        <div className="min-w-0 flex-1 pr-1">
          <div className="text-[14px] sm:text-[15px] font-bold tracking-tight t-text truncate">
            {adv?.name || `AF2L-${entry.id}`}
          </div>
          <div className="text-[11px] sm:text-xs t-muted truncate mt-0.5 leading-snug">
            {adv?.subgroup || 'Advanced Pair'}
          </div>
        </div>

        <div className="shrink-0 flex items-center gap-1.5">
          {slotInfo?.setup ? (
            <CaseThumbnail
              caseNo={`adv-${entry.id}`}
              label={adv?.name || `AF2L-${entry.id}`}
              setup={slotInfo.setup}
              slot={entry.slot}
              crossColor={state.crossColor}
              maskingMode={state.maskingMode}
              focusSlots={focusSlots}
              className="w-11 h-11 sm:w-12 sm:h-12 shrink-0"
            />
          ) : archiveStatus === 'loading' || archiveStatus === 'idle' ? (
            <div className="w-11 h-11 sm:w-12 sm:h-12 t-well rounded-lg" aria-hidden="true" />
          ) : (
            <span className="t-well w-11 h-11 rounded-lg flex items-center justify-center t-accent">
              <Layers className="w-5 h-5" aria-hidden="true" />
            </span>
          )}
          <span className="self-start pt-0.5 shrink-0" title={status}>
            <StatusGlyph status={status} size="sm" />
          </span>
        </div>
      </button>
    );
  };

  return (
    <div className="hv-shell max-w-5xl mx-auto pb-2">
      {/* 1. Open Hero Section */}
      <section className="hv-hero" aria-label="Master F2L">
        <div className="min-w-0 flex flex-col justify-center">
          <p className="hv-eyebrow">F2L Journey</p>
          <h1 className="hv-title">
            {isBrick ? (
              <>
                Master <span className="bs-hero-f2l">F2L</span>
              </>
            ) : (
              'Master F2L'
            )}
          </h1>
          <p className="hv-subtitle">
            Learn all 41 cases and build faster, smoother solves.
          </p>
          {isBrick && <span className="bs-hero-bar" aria-hidden="true" />}
        </div>

        <HeroOrbitCube theme={state.theme} colorMode={state.colorMode} />
      </section>

      {/* 2. Overall Progress Glass Card */}
      <section className="hv-glass-card p-4 sm:p-5 space-y-3" aria-label="Overall Progress">
        <div className="flex items-center justify-between gap-3">
          <h2 className="inline-flex items-center gap-2 text-[15px] sm:text-base font-bold tracking-tight t-text">
            {isBrick && (
              <BarChart3
                className="w-5 h-5 shrink-0"
                style={{color: '#ffd500', fill: 'rgba(255, 213, 0, 0.25)'}}
                aria-hidden="true"
              />
            )}
            <span>Overall Progress</span>
          </h2>
          <button
            type="button"
            onClick={() => onOpenCasesWithStatus('all')}
            className={`inline-flex items-center gap-0.5 text-[13px] sm:text-sm font-semibold whitespace-nowrap cursor-pointer ${
              isBrick
                ? 'bs-cases-pill-btn'
                : 't-accent hover:underline min-h-[44px] -my-2.5 pl-2'
            }`}
          >
            <span>{coreCounts.total} Cases</span>
            <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-baseline gap-3">
          <span className="text-[2rem] sm:text-[2.35rem] font-extrabold tracking-tight leading-none t-text tabular-nums">
            <AnimNum value={learnedPctRounded} suffix="%" />
          </span>
          <span className="text-[13px] sm:text-sm font-medium t-muted tabular-nums">
            {coreCounts.learned} / {coreCounts.total} cases
          </span>
        </div>

        <div
          className="hv-progress-track"
          role="progressbar"
          aria-valuenow={learnedPctRounded}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${coreCounts.learned} of ${coreCounts.total} cases learned`}
        >
          <div
            className="hv-progress-fill"
            style={{width: `${progressBarWidth}%`}}
          />
        </div>
      </section>

      {/* 3. 3-Column Status Stat Cards */}
      <section
        className="grid grid-cols-3 gap-2.5 sm:gap-3.5"
        aria-label="Case learning status counts"
      >
        <button
          type="button"
          onClick={() => onOpenCasesWithStatus('Learned')}
          className="hv-stat-card px-3 py-3 sm:px-4 sm:py-3.5 text-left flex flex-col gap-2 cursor-pointer min-h-[82px] min-w-0"
        >
          <span
            className="inline-flex items-center gap-1.5 text-xs sm:text-[13px] font-medium min-w-0"
            style={{color: 'var(--st-learned)'}}
          >
            <StatusGlyph status="Learned" size="md" />
            <span className="truncate">Learned</span>
          </span>
          <span className="text-[1.45rem] sm:text-[1.75rem] font-extrabold leading-none t-text tabular-nums">
            <AnimNum value={coreCounts.learned} />
          </span>
        </button>

        <button
          type="button"
          onClick={() => onOpenCasesWithStatus('Learning')}
          className="hv-stat-card px-3 py-3 sm:px-4 sm:py-3.5 text-left flex flex-col gap-2 cursor-pointer min-h-[82px] min-w-0"
        >
          <span
            className="inline-flex items-center gap-1.5 text-xs sm:text-[13px] font-medium min-w-0"
            style={{color: 'var(--st-learning)'}}
          >
            <StatusGlyph status="Learning" size="md" />
            <span className="truncate">Learning</span>
          </span>
          <span className="text-[1.45rem] sm:text-[1.75rem] font-extrabold leading-none t-text tabular-nums">
            <AnimNum value={coreCounts.learning} />
          </span>
        </button>

        <button
          type="button"
          onClick={() => onOpenCasesWithStatus('Not Learned')}
          className="hv-stat-card px-3 py-3 sm:px-4 sm:py-3.5 text-left flex flex-col gap-2 cursor-pointer min-h-[82px] min-w-0"
        >
          <span className="inline-flex items-center gap-1.5 text-xs sm:text-[13px] font-medium t-muted min-w-0">
            <StatusGlyph status="Not Learned" size="md" />
            <span className="truncate">To Learn</span>
          </span>
          <span className="text-[1.45rem] sm:text-[1.75rem] font-extrabold leading-none t-text tabular-nums">
            <AnimNum value={coreCounts.notLearned} />
          </span>
        </button>
      </section>

      {/* 4. Recommended Next Luminous Wave Card */}
      <section
        className="hv-next-card p-4 sm:p-6 cursor-pointer"
        aria-label="Recommended Next"
        onClick={openNextUpTarget}
      >
        {isBrick ? (
          <span className="bs-next-bracket" aria-hidden="true" />
        ) : (
          <RecommendedWaveDecor />
        )}

        <div className="relative z-10 flex items-center justify-between gap-3 sm:gap-6">
          <div className="min-w-0 flex-1 flex flex-col items-start">
            <span className="inline-flex items-center gap-1.5 text-[13px] sm:text-sm font-semibold t-accent">
              {isBrick ? (
                <Star className="w-4 h-4 shrink-0 fill-current" aria-hidden="true" />
              ) : (
                <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>Recommended Next</span>
            </span>

            <h2 className="mt-2 text-[1.6rem] sm:text-[2rem] font-extrabold tracking-tight leading-tight t-text">
              {nextUp.title}
            </h2>

            <p className="mt-1 text-xs sm:text-sm t-muted leading-relaxed max-w-[34ch]">
              {nextUp.reason}
            </p>

            <button
              type="button"
              onClick={ev => {
                ev.stopPropagation();
                openNextUpTarget();
              }}
              className="hv-next-cta mt-4 whitespace-nowrap"
            >
              <span>{nextUp.kind === 'slow-drill' && onDrillCase ? 'Drill now' : 'Open case'}</span>
              <ArrowRight className="w-4 h-4 shrink-0 stroke-[2.5]" aria-hidden="true" />
            </button>
          </div>

          <div className={`shrink-0 flex items-center justify-center pr-0.5 sm:pr-2 ${isBrick ? 'bs-next-cube-stage' : ''}`}>
            {isBrick && <span className="bs-next-plate" aria-hidden="true" />}
            {isBrick && (
              <>
                <span className="bs-mini-brick bs-mini-red" aria-hidden="true" />
                <span className="bs-mini-brick bs-mini-blue" aria-hidden="true" />
                <span className="bs-mini-brick bs-mini-yellow" aria-hidden="true" />
              </>
            )}
            {nextUpVisual.setup ? (
              <CaseThumbnail
                caseNo={nextUpVisual.caseKey}
                label={nextUpVisual.label}
                setup={nextUpVisual.setup}
                slot={nextUp.slot}
                crossColor={state.crossColor}
                maskingMode={state.maskingMode}
                focusSlots={nextUpVisual.focusSlots}
                className="relative z-10 w-[104px] h-[104px] sm:w-[136px] sm:h-[136px] shrink-0 drop-shadow-[0_14px_26px_rgba(0,0,0,0.55)]"
              />
            ) : archiveStatus === 'loading' || archiveStatus === 'idle' ? (
              <div className="relative z-10 w-[104px] h-[104px] sm:w-[136px] sm:h-[136px] t-well rounded-2xl" aria-hidden="true" />
            ) : (
              <span className="relative z-10 t-well w-[96px] h-[96px] sm:w-[120px] sm:h-[120px] rounded-2xl flex items-center justify-center t-accent">
                <Layers className="w-10 h-10" aria-hidden="true" />
              </span>
            )}
          </div>
        </div>
      </section>

      {/* 5. Recent Cases Section */}
      <section className="space-y-2.5 pt-0.5" aria-label="Recent Cases">
        <div className="flex items-center justify-between gap-3 px-0.5">
          <h2 className="inline-flex items-center gap-2 text-[15px] sm:text-base font-bold tracking-tight t-canvas-title">
            <span
              className="w-5 h-5 rounded-full inline-flex items-center justify-center border-[1.5px] t-accent"
              style={{borderColor: 'currentColor'}}
              aria-hidden="true"
            >
              <Clock className="w-3 h-3 stroke-[2.5]" />
            </span>
            <span>Recent Cases</span>
          </h2>

          <button
            type="button"
            onClick={() => onOpenCasesWithStatus('all')}
            className="inline-flex items-center gap-0.5 text-[13px] sm:text-sm font-semibold t-canvas-title opacity-90 hover:opacity-100 hover:underline cursor-pointer whitespace-nowrap min-h-[44px] -my-2.5 pl-2"
          >
            <span>View All</span>
            <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-1 min-[360px]:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
          {visibleRecentEntries.length > 0
            ? visibleRecentEntries.map(renderRecentCard)
            : STARTER_CASE_NOS.map(cNo => {
                const info = getCaseByNumber(cNo);
                const status: LearnStatus = state.learnStatus[cNo] || 'Not Learned';
                return (
                  <button
                    key={cNo}
                    type="button"
                    data-learn-status={status}
                    onClick={() => onOpenCase(cNo, 'Front Right')}
                    className="hv-recent-card group"
                  >
                    <div className="min-w-0 flex-1 pr-1">
                      <div className="text-[14px] sm:text-[15px] font-bold tracking-tight t-text truncate">
                        F2L-{cNo}
                      </div>
                      <div className="text-[11px] sm:text-xs t-muted truncate mt-0.5 leading-snug">
                        {info.group}
                      </div>
                    </div>

                    <div className="shrink-0 flex items-center gap-1.5">
                      <CaseThumbnail
                        caseNo={cNo}
                        setup={info.slots['Front Right'].setup}
                        slot="Front Right"
                        crossColor={state.crossColor}
                        maskingMode={state.maskingMode}
                        className="w-11 h-11 sm:w-12 sm:h-12 shrink-0"
                      />
                      <span className="self-start pt-0.5 shrink-0" title={status}>
                        <StatusGlyph status={status} size="sm" />
                      </span>
                    </div>
                  </button>
                );
              })}
        </div>
      </section>
    </div>
  );
}
