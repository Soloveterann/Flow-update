import {useEffect, useMemo, useRef, useState} from 'react';
import {Check, ExternalLink, Hand, Pause, Play, Search, Volume2} from 'lucide-react';
import {FINGER_TRICK_DRILLS} from '../../data/fingerTrickDrills';
import {CURATED_FINGER_TRICK_SEQUENCES} from '../../data/fingerTrickSequences';
import {
  FINGER_TRICK_LIBRARY,
  FINGER_TRICK_SOURCES,
  GRIP_DEFINITIONS,
} from '../../data/fingerTricks';
import {isValidNotation} from '../../domain/cube';
import {
  formatFingerLabel,
  formatVariantLabel,
  getLibraryCategories,
  normalizeAlgForLookup,
  resolveExecutionSequence,
} from '../../domain/fingerTricks';
import {
  scheduleMetronomeOscillator,
  stopScheduledAudioNodes,
  type ActiveAudioNode,
} from '../../domain/metronomeAudio';
import type {CrossColor} from '../../types';
import type {
  ExecutionVariantId,
  FingerTrickCategory,
  FingerTrickDifficulty,
  FingerTrickUserPrefs,
  GripId,
} from '../../types/fingerTricks';
import {FingerTrickStage} from './FingerTrickStage';
import {TechniquePrefsPanel} from './TechniquePrefsPanel';

type StudioTab = 'library' | 'sequences' | 'drills';
type LibraryFilter = FingerTrickCategory | 'All' | 'Grips';

export interface FingerTrickHubProps {
  crossColor: CrossColor;
  prefs: FingerTrickUserPrefs;
  onUpdatePrefs: (updater: (prev: FingerTrickUserPrefs) => FingerTrickUserPrefs) => void;
  enhancedRealism?: boolean;
}

export function FingerTrickHub({crossColor, prefs, onUpdatePrefs, enhancedRealism = true}: FingerTrickHubProps) {
  const [studioTab, setStudioTab] = useState<StudioTab>('library');
  const [categoryFilter, setCategoryFilter] = useState<LibraryFilter>('All');
  const [difficultyFilter, setDifficultyFilter] = useState<FingerTrickDifficulty | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTechId, setSelectedTechId] = useState<string>(FINGER_TRICK_LIBRARY[0].id);
  const [selectedGripId, setSelectedGripId] = useState<GripId>('home');
  const [selectedSeqAlg, setSelectedSeqAlg] = useState<string>(CURATED_FINGER_TRICK_SEQUENCES[0].algorithm);
  const [selectedSeqVariant, setSelectedSeqVariant] = useState<ExecutionVariantId>('recommended');
  const [customAlgInput, setCustomAlgInput] = useState('');
  const [activeCustomAlg, setActiveCustomAlg] = useState<string | null>(null);
  const [customAlgError, setCustomAlgError] = useState<string | null>(null);
  const [selectedDrillId, setSelectedDrillId] = useState<string>(FINGER_TRICK_DRILLS[0].id);
  const [showRefs, setShowRefs] = useState(false);

  // Lightweight BPM drill metronome reusing Flow's existing Web Audio oscillator helper
  const [metroRunning, setMetroRunning] = useState(false);
  const [metroBpm, setMetroBpm] = useState(FINGER_TRICK_DRILLS[0].suggestedBpm);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const metroTimerRef = useRef<number | null>(null);
  const activeNodesRef = useRef<Set<ActiveAudioNode>>(new Set());

  const stopMetronome = () => {
    if (metroTimerRef.current !== null) {
      window.clearInterval(metroTimerRef.current);
      metroTimerRef.current = null;
    }
    stopScheduledAudioNodes(audioCtxRef.current, activeNodesRef.current);
    setMetroRunning(false);
  };

  useEffect(() => {
    return () => {
      stopMetronome();
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, []);

  const startMetronome = (bpm: number) => {
    stopMetronome();
    try {
      const AudioCtx =
        window.AudioContext || (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current) audioCtxRef.current = new AudioCtx();
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      const intervalMs = Math.max(200, Math.round(60000 / Math.max(30, Math.min(200, bpm))));
      scheduleMetronomeOscillator(ctx, ctx.currentTime + 0.02, 'wood', activeNodesRef.current);
      metroTimerRef.current = window.setInterval(() => {
        if (!audioCtxRef.current) return;
        scheduleMetronomeOscillator(audioCtxRef.current, audioCtxRef.current.currentTime + 0.01, 'wood', activeNodesRef.current);
      }, intervalMs);
      setMetroRunning(true);
    } catch {
      setMetroRunning(false);
    }
  };

  const categories = useMemo(() => getLibraryCategories(), []);

  const filteredTechs = useMemo(() => {
    if (categoryFilter === 'Grips') return [];
    const q = searchQuery.trim().toLowerCase();
    return FINGER_TRICK_LIBRARY.filter(t => {
      if (categoryFilter !== 'All' && t.category !== categoryFilter) return false;
      if (difficultyFilter !== 'all' && t.difficulty !== difficultyFilter) return false;
      if (q && !`${t.move} ${t.name} ${t.category} ${t.finger}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [categoryFilter, difficultyFilter, searchQuery]);

  const activeTech = useMemo(
    () => FINGER_TRICK_LIBRARY.find(t => t.id === selectedTechId) || filteredTechs[0] || FINGER_TRICK_LIBRARY[0],
    [selectedTechId, filteredTechs],
  );

  const activeGrip = useMemo(
    () => GRIP_DEFINITIONS.find(g => g.id === selectedGripId) || GRIP_DEFINITIONS[0],
    [selectedGripId],
  );

  const techPreviewSequence = useMemo(() => {
    return {
      algorithm: activeTech.move,
      normalizedAlg: activeTech.move,
      variant: 'recommended' as const,
      provenance: 'curated' as const,
      sequenceName: activeTech.name,
      whyRecommended: activeTech.instructions,
      steps: [
        {
          index: 0,
          move: activeTech.move,
          technique: activeTech,
          hand: activeTech.hand,
          finger: activeTech.finger,
          gripBefore: activeTech.startGrip,
          gripAfter: activeTech.endGrip,
          regripKind: 'none' as const,
          nextMovePrep: activeTech.nextMoveHint,
          note: activeTech.instructions,
          sourceKind: 'curated' as const,
        },
      ],
      regripCount: 0,
      necessaryRegrips: 0,
      avoidableRegrips: 0,
      handAlternations: 0,
      notationValid: true,
      unmatchedMoves: [],
      sourceIds: activeTech.sourceIds,
    };
  }, [activeTech]);

  const uniqueSequences = useMemo(() => {
    const map = new Map<string, {alg: string; name: string; category: string; variants: ExecutionVariantId[]}>();
    for (const seq of CURATED_FINGER_TRICK_SEQUENCES) {
      const key = normalizeAlgForLookup(seq.algorithm);
      const existing = map.get(key);
      if (existing) {
        if (!existing.variants.includes(seq.variant)) existing.variants.push(seq.variant);
      } else {
        map.set(key, {alg: seq.algorithm, name: seq.name, category: seq.category, variants: [seq.variant]});
      }
    }
    return Array.from(map.values());
  }, []);

  const activeSeqGroup = useMemo(
    () => uniqueSequences.find(u => u.alg === selectedSeqAlg) || uniqueSequences[0],
    [uniqueSequences, selectedSeqAlg],
  );

  const resolvedSelectedSeq = useMemo(() => {
    if (activeCustomAlg) {
      return resolveExecutionSequence(activeCustomAlg, {
        dominantHand: prefs.dominantHand,
        enhancedRealism,
      });
    }
    const chosenVariant = activeSeqGroup.variants.includes(selectedSeqVariant)
      ? selectedSeqVariant
      : activeSeqGroup.variants[0];
    return resolveExecutionSequence(activeSeqGroup.alg, {
      variant: chosenVariant,
      dominantHand: prefs.dominantHand,
      enhancedRealism,
    });
  }, [activeCustomAlg, activeSeqGroup, selectedSeqVariant, prefs.dominantHand, enhancedRealism]);

  const handleLoadCustomAlg = (ev: React.FormEvent) => {
    ev.preventDefault();
    const cleaned = customAlgInput.trim().replace(/[′’`]/g, "'");
    if (!cleaned) {
      setCustomAlgError("Enter a move sequence such as R U R' U'.");
      return;
    }
    const normalized = normalizeAlgForLookup(cleaned);
    if (!isValidNotation(normalized)) {
      setCustomAlgError("Unrecognized move token. Use standard notation (e.g. R U R' U', M2, f, x).");
      return;
    }
    setCustomAlgError(null);
    setActiveCustomAlg(cleaned);
  };

  const QUICK_PRESETS = [
    {label: 'Sexy Move', alg: "R U R' U'"},
    {label: 'Sledgehammer', alg: "R' F R F'"},
    {label: 'T-Perm', alg: "R U R' U' R' F R2 U' R' U' R U R' F'"},
    {label: 'H-Perm', alg: 'M2 U M2 U2 M2 U M2'},
  ];

  const activeDrill = useMemo(
    () => FINGER_TRICK_DRILLS.find(d => d.id === selectedDrillId) || FINGER_TRICK_DRILLS[0],
    [selectedDrillId],
  );

  const resolvedDrillSeq = useMemo(
    () =>
      resolveExecutionSequence(activeDrill.sequence, {
        dominantHand: prefs.dominantHand,
        enhancedRealism,
      }),
    [activeDrill, prefs.dominantHand, enhancedRealism],
  );

  const toggleDrillDone = (drillId: string) => {
    onUpdatePrefs(prev => {
      const exists = prev.completedDrillIds.includes(drillId);
      return {
        ...prev,
        completedDrillIds: exists
          ? prev.completedDrillIds.filter(id => id !== drillId)
          : [...prev.completedDrillIds, drillId],
      };
    });
  };

  const scrollChipIntoView = (el: HTMLElement | null) => {
    el?.scrollIntoView({behavior: 'smooth', inline: 'nearest', block: 'nearest'});
  };

  const refsFooter = (
    <div className="t-well p-3 space-y-2 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="t-muted">
          Standard Cube compatible — grounded in published speedcubing references.
        </span>
        <button
          type="button"
          onClick={() => setShowRefs(v => !v)}
          className="inline-flex items-center min-h-[36px] font-medium t-accent hover:underline cursor-pointer"
        >
          {showRefs ? 'Hide references' : `View ${FINGER_TRICK_SOURCES.length} references`}
        </button>
      </div>

      {showRefs && (
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t" style={{borderColor: 'var(--t-border-subtle)'}}>
          {FINGER_TRICK_SOURCES.map(src => (
            <li key={src.id} className="space-y-0.5">
              <a
                href={src.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-semibold t-accent hover:underline"
              >
                {src.author} — {src.title}
                <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
              </a>
              <p className="t-muted">{src.notes}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  // Build active tab's stage config + panes so one single FingerTrickStage mounts per tab cleanly
  const stageHeightClass = 'h-[184px] sm:h-[240px] lg:h-[380px]';

  const libraryOptionsPane = (
    <div className="space-y-2.5">
      <div className="flex flex-nowrap lg:flex-wrap gap-1.5 overflow-x-auto lg:overflow-visible touch-pan-x no-scrollbar">
        {(['All', ...categories, 'Grips'] as LibraryFilter[]).map(cat => (
          <button
            key={cat}
            type="button"
            onClick={ev => {
              setCategoryFilter(cat);
              scrollChipIntoView(ev.currentTarget);
            }}
            aria-pressed={categoryFilter === cat}
            className={`px-3 min-h-[40px] sm:min-h-[34px] text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
              categoryFilter === cat ? 't-btn-accent-soft font-semibold' : 't-btn-secondary'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {categoryFilter !== 'Grips' && (
        <div className="flex flex-nowrap lg:flex-wrap items-center gap-1.5 text-xs overflow-x-auto lg:overflow-visible touch-pan-x no-scrollbar">
          <span className="t-muted mr-0.5 shrink-0">Level</span>
          {(['all', 'foundation', 'intermediate', 'advanced'] as const).map(lvl => (
            <button
              key={lvl}
              type="button"
              onClick={ev => {
                setDifficultyFilter(lvl);
                scrollChipIntoView(ev.currentTarget);
              }}
              aria-pressed={difficultyFilter === lvl}
              className={`px-3 min-h-[38px] sm:min-h-[30px] capitalize whitespace-nowrap shrink-0 cursor-pointer ${
                difficultyFilter === lvl ? 't-btn-accent-soft font-semibold' : 't-btn-secondary'
              }`}
            >
              {lvl}
            </button>
          ))}
        </div>
      )}

      <div className="relative">
        <Search className="w-4 h-4 t-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
        <input
          type="search"
          value={searchQuery}
          onChange={ev => setSearchQuery(ev.target.value)}
          placeholder="Search move, finger, or grip…"
          className="t-input w-full pl-9 pr-3 min-h-[42px] text-sm"
        />
      </div>

      {/* Vertical list inside mobile scroll pane (no horizontal snap friction!) & desktop left column */}
      <div className="space-y-1.5 lg:overflow-y-auto lg:max-h-[460px] lg:pr-1">
        {categoryFilter === 'Grips'
          ? GRIP_DEFINITIONS.map(grip => (
              <button
                key={grip.id}
                type="button"
                onClick={() => setSelectedGripId(grip.id)}
                className={`w-full text-left p-3 min-h-[52px] cursor-pointer transition-colors ${
                  activeGrip.id === grip.id ? 't-btn-accent-soft' : 't-well hover:opacity-90'
                }`}
              >
                <div className="text-sm font-semibold t-text truncate">{grip.name}</div>
                <div className="text-xs t-muted mt-0.5 line-clamp-2">{grip.whenToUse}</div>
              </button>
            ))
          : filteredTechs.map(tech => {
              const isSaved = prefs.favoriteTechniqueIds.includes(`tech:${tech.id}`);
              return (
                <button
                  key={tech.id}
                  type="button"
                  onClick={() => setSelectedTechId(tech.id)}
                  className={`w-full text-left p-3 min-h-[52px] flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                    activeTech.id === tech.id ? 't-btn-accent-soft' : 't-well hover:opacity-90'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="font-mono text-base font-bold t-text w-7 shrink-0">{tech.move}</span>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold t-text truncate">{tech.name}</div>
                      <div className="text-xs t-muted truncate">
                        {formatFingerLabel(tech.hand, tech.finger, tech.secondaryFinger)} · {tech.difficulty}
                      </div>
                    </div>
                  </div>
                  {isSaved && <span className="text-xs t-accent shrink-0" aria-label="Favorite">♥</span>}
                </button>
              );
            })}
        {categoryFilter !== 'Grips' && filteredTechs.length === 0 && (
          <div className="t-well p-4 w-full text-xs t-muted flex flex-col items-center gap-2 text-center">
            <span>No techniques match those filters.</span>
            <button
              type="button"
              onClick={() => {
                setCategoryFilter('All');
                setDifficultyFilter('all');
                setSearchQuery('');
              }}
              className="t-btn-secondary px-3 min-h-[40px] text-xs font-medium cursor-pointer"
            >
              Clear filters
            </button>
          </div>
        )}
      </div>
    </div>
  );

  const sequencesOptionsPane = (
    <div className="space-y-2.5">
      <div className="flex flex-nowrap lg:flex-wrap items-center gap-1.5 overflow-x-auto lg:overflow-visible touch-pan-x no-scrollbar" role="group" aria-label="Quick presets">
        <span className="text-xs t-muted mr-0.5 shrink-0">Presets</span>
        {QUICK_PRESETS.map(preset => {
          const isSelected = !activeCustomAlg && normalizeAlgForLookup(activeSeqGroup.alg) === normalizeAlgForLookup(preset.alg);
          return (
            <button
              key={preset.label}
              type="button"
              onClick={ev => {
                setActiveCustomAlg(null);
                setCustomAlgError(null);
                setSelectedSeqAlg(preset.alg);
                setSelectedSeqVariant('recommended');
                scrollChipIntoView(ev.currentTarget);
              }}
              aria-pressed={isSelected}
              className={`px-3 min-h-[40px] sm:min-h-[34px] text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                isSelected ? 't-btn-accent-soft font-semibold' : 't-btn-secondary'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      <div className="t-well p-2.5 space-y-2">
        <form onSubmit={handleLoadCustomAlg} className="flex gap-2">
          <input
            type="text"
            value={customAlgInput}
            onChange={ev => {
              setCustomAlgInput(ev.target.value);
              if (customAlgError) setCustomAlgError(null);
            }}
            placeholder="Custom alg (e.g. R U R' U')"
            aria-label="Custom algorithm notation"
            className="t-input flex-1 min-w-0 px-3 min-h-[42px] text-sm font-mono"
          />
          <button
            type="submit"
            className="t-btn-primary px-3.5 min-h-[42px] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            Load
          </button>
        </form>
        {customAlgError && (
          <p role="alert" className="text-xs" style={{color: '#ef4444'}}>
            {customAlgError}
          </p>
        )}
      </div>

      <div className="space-y-1.5 lg:overflow-y-auto lg:max-h-[440px] lg:pr-1">
        {uniqueSequences.map(seq => (
          <button
            key={seq.alg}
            type="button"
            onClick={() => {
              setActiveCustomAlg(null);
              setCustomAlgError(null);
              setSelectedSeqAlg(seq.alg);
              setSelectedSeqVariant(seq.variants[0]);
            }}
            className={`w-full text-left p-3 min-h-[54px] cursor-pointer transition-colors ${
              !activeCustomAlg && activeSeqGroup.alg === seq.alg ? 't-btn-accent-soft' : 't-well hover:opacity-90'
            }`}
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm font-semibold t-text truncate">{seq.name}</span>
              <span className="text-[11px] t-muted capitalize shrink-0">{seq.category.replace('-', ' ')}</span>
            </div>
            <div className="font-mono text-xs t-muted mt-0.5 truncate">{seq.alg}</div>
          </button>
        ))}
      </div>
    </div>
  );

  const drillsOptionsPane = (
    <div className="space-y-1.5 lg:overflow-y-auto lg:max-h-[560px] lg:pr-1">
      {FINGER_TRICK_DRILLS.map((drill, idx) => {
        const done = prefs.completedDrillIds.includes(drill.id);
        return (
          <button
            key={drill.id}
            type="button"
            onClick={() => {
              stopMetronome();
              setSelectedDrillId(drill.id);
              setMetroBpm(drill.suggestedBpm);
            }}
            className={`w-full text-left p-3 min-h-[54px] flex items-start justify-between gap-2 cursor-pointer transition-colors ${
              activeDrill.id === drill.id ? 't-btn-accent-soft' : 't-well hover:opacity-90'
            }`}
          >
            <div className="min-w-0">
              <div className="text-sm font-semibold t-text truncate">
                {idx + 1}. {drill.title}
              </div>
              <div className="text-xs t-muted mt-0.5 truncate">
                {drill.category} · {drill.difficulty} · {drill.suggestedBpm} BPM
              </div>
            </div>
            {done && <Check className="w-4 h-4 t-accent shrink-0 mt-0.5" aria-label="Completed" />}
          </button>
        );
      })}
    </div>
  );

  const stageHeader =
    studioTab === 'library' && categoryFilter === 'Grips' ? (
      <div>
        <h3 className="text-sm sm:text-base font-bold t-text truncate">{activeGrip.name}</h3>
        <p className="text-[11px] sm:text-xs t-muted truncate">{activeGrip.description}</p>
      </div>
    ) : studioTab === 'sequences' ? (
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm sm:text-base font-bold t-text truncate">{resolvedSelectedSeq.sequenceName}</h3>
          <div className="font-mono text-[11px] sm:text-xs t-muted truncate">
            {activeCustomAlg ?? activeSeqGroup.alg}
          </div>
        </div>
        {!activeCustomAlg && activeSeqGroup.variants.length > 1 && (
          <div className="flex flex-nowrap gap-1 overflow-x-auto touch-pan-x no-scrollbar shrink-0" role="group" aria-label="Sequence variants">
            {activeSeqGroup.variants.map(v => (
              <button
                key={v}
                type="button"
                onClick={() => setSelectedSeqVariant(v)}
                aria-pressed={resolvedSelectedSeq.variant === v}
                className={`px-2.5 min-h-[36px] sm:min-h-[34px] text-[11px] sm:text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  resolvedSelectedSeq.variant === v ? 't-btn-accent-soft font-semibold' : 't-btn-secondary'
                }`}
              >
                {formatVariantLabel(v)}
              </button>
            ))}
          </div>
        )}
      </div>
    ) : studioTab === 'drills' ? (
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm sm:text-base font-bold t-text truncate">{activeDrill.title}</h3>
          <p className="text-[11px] sm:text-xs t-muted truncate">{activeDrill.focus}</p>
        </div>
        <button
          type="button"
          onClick={() => toggleDrillDone(activeDrill.id)}
          aria-pressed={prefs.completedDrillIds.includes(activeDrill.id)}
          aria-label={prefs.completedDrillIds.includes(activeDrill.id) ? 'Mark drill incomplete' : 'Mark complete'}
          className={`inline-flex items-center gap-1.5 px-3 min-h-[38px] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
            prefs.completedDrillIds.includes(activeDrill.id) ? 't-btn-accent-soft' : 't-btn-primary'
          }`}
        >
          <Check className="w-3.5 h-3.5" aria-hidden="true" />
          {prefs.completedDrillIds.includes(activeDrill.id) ? 'Done' : 'Complete'}
        </button>
      </div>
    ) : undefined;

  const afterStagePane =
    studioTab === 'library' ? (
      categoryFilter === 'Grips' ? (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div className="t-well p-3">
              <div className="font-semibold t-text mb-1">Right hand</div>
              <p className="t-muted">{activeGrip.fingerPlacement.right}</p>
            </div>
            <div className="t-well p-3">
              <div className="font-semibold t-text mb-1">Left hand</div>
              <p className="t-muted">{activeGrip.fingerPlacement.left}</p>
            </div>
          </div>
          <div className="text-xs t-muted">
            <span className="font-semibold t-text">Advantage: </span>
            {activeGrip.nextMoveAdvantage}
          </div>
          {refsFooter}
        </div>
      ) : (
        <div className="space-y-3">
          <TechniquePrefsPanel
            itemKey={`tech:${activeTech.id}`}
            prefs={prefs}
            onUpdatePrefs={onUpdatePrefs}
            showHandedness={false}
          />
          {refsFooter}
        </div>
      )
    ) : studioTab === 'sequences' ? (
      <div className="space-y-3">
        <p className="text-xs t-muted">{resolvedSelectedSeq.whyRecommended}</p>
        <TechniquePrefsPanel
          itemKey={`alg:${normalizeAlgForLookup(activeCustomAlg ?? activeSeqGroup.alg)}`}
          algKey={normalizeAlgForLookup(activeCustomAlg ?? activeSeqGroup.alg)}
          prefs={prefs}
          onUpdatePrefs={onUpdatePrefs}
          showHandedness={false}
        />
        {refsFooter}
      </div>
    ) : (
      <div className="space-y-3">
        <div className="t-well p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 text-xs">
            <Volume2 className="w-4 h-4 t-accent shrink-0" aria-hidden="true" />
            <span className="font-semibold t-text">Drill metronome</span>
            <span className="font-mono tabular-nums t-muted">{metroBpm} BPM</span>
          </div>
          <div className="flex items-center gap-2.5">
            <input
              type="range"
              min={40}
              max={160}
              step={2}
              value={metroBpm}
              aria-label="Drill metronome BPM"
              onChange={ev => {
                const next = Number(ev.target.value);
                setMetroBpm(next);
                if (metroRunning) startMetronome(next);
              }}
              className="t-glass-slider flex-1 sm:flex-none sm:w-32"
            />
            <button
              type="button"
              onClick={() => (metroRunning ? stopMetronome() : startMetronome(metroBpm))}
              className={`inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[40px] text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                metroRunning ? 't-btn-accent-soft' : 't-btn-secondary'
              }`}
            >
              {metroRunning ? <Pause className="w-3.5 h-3.5" aria-hidden="true" /> : <Play className="w-3.5 h-3.5" aria-hidden="true" />}
              {metroRunning ? 'Stop' : 'Start'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          <div className="t-well p-3 space-y-1.5">
            <div className="font-semibold t-text">Goal · {activeDrill.targetReps}</div>
            <ol className="list-decimal pl-4 space-y-1 t-muted">
              {activeDrill.instructions.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ol>
          </div>
          <div className="t-well p-3 space-y-1.5">
            <div className="font-semibold t-text">Watch out for</div>
            <ul className="list-disc pl-4 space-y-1 t-muted">
              {activeDrill.commonErrors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          </div>
        </div>
        {refsFooter}
      </div>
    );

  const activeSequence =
    studioTab === 'library'
      ? techPreviewSequence
      : studioTab === 'sequences'
        ? resolvedSelectedSeq
        : resolvedDrillSeq;

  const activeSequenceKey =
    studioTab === 'library'
      ? categoryFilter === 'Grips'
        ? `grip-${activeGrip.id}`
        : `tech-${activeTech.id}`
      : studioTab === 'sequences'
        ? activeCustomAlg
          ? `custom-${activeCustomAlg}`
          : `seq-${activeSeqGroup.alg}-${resolvedSelectedSeq.variant}`
        : `drill-${activeDrill.id}`;

  const activeOptionsPane =
    studioTab === 'library'
      ? libraryOptionsPane
      : studioTab === 'sequences'
        ? sequencesOptionsPane
        : drillsOptionsPane;

  return (
    <div className="space-y-2.5 sm:space-y-4">
      {/* Compact studio header + mode tabs */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <Hand className="w-5 h-5 t-accent shrink-0" aria-hidden="true" />
            <h2 className="text-base sm:text-xl font-bold t-text truncate">Finger Trick Studio</h2>
          </div>

          <div className="flex items-center gap-1 shrink-0" role="group" aria-label="Default handedness">
            {(['right', 'left'] as const).map(hand => (
              <button
                key={hand}
                type="button"
                onClick={() => onUpdatePrefs(prev => ({...prev, dominantHand: hand}))}
                aria-pressed={prefs.dominantHand === hand}
                aria-label={hand === 'right' ? 'Right-handed' : 'Left-handed'}
                className={`px-2.5 sm:px-3 min-h-[38px] text-xs font-medium whitespace-nowrap cursor-pointer ${
                  prefs.dominantHand === hand ? 't-btn-accent-soft font-semibold' : 't-btn-secondary'
                }`}
              >
                <span className="sm:hidden">{hand === 'right' ? 'Right' : 'Left'}</span>
                <span className="hidden sm:inline">{hand === 'right' ? 'Right-handed' : 'Left-handed'}</span>
              </button>
            ))}
          </div>
        </div>

        <div
          className="grid grid-cols-3 sm:inline-flex gap-1.5"
          role="tablist"
          aria-label="Finger Trick Studio modes"
        >
          {(
            [
              {id: 'library', shortLabel: 'Library', label: 'Move & Grip Library'},
              {id: 'sequences', shortLabel: 'Triggers', label: 'Triggers & F2L'},
              {
                id: 'drills',
                shortLabel: `Drills ${prefs.completedDrillIds.length}/${FINGER_TRICK_DRILLS.length}`,
                label: `Drills (${prefs.completedDrillIds.length}/${FINGER_TRICK_DRILLS.length})`,
              },
            ] as Array<{id: StudioTab; shortLabel: string; label: string}>
          ).map(tab => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={studioTab === tab.id}
              aria-label={tab.label}
              onClick={() => {
                if (tab.id !== 'drills') stopMetronome();
                setStudioTab(tab.id);
              }}
              className={`px-2 sm:px-4 min-h-[40px] sm:min-h-[42px] text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer truncate ${
                studioTab === tab.id ? 't-btn-primary font-semibold' : 't-btn-secondary'
              }`}
            >
              <span className="sm:hidden">{tab.shortLabel}</span>
              <span className="hidden sm:inline">{tab.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Single unified 3D stage: pinned at top on mobile while vertical lists/options scroll independently below */}
      <FingerTrickStage
        sequence={activeSequence}
        crossColor={crossColor}
        previewGripId={studioTab === 'library' && categoryFilter === 'Grips' ? activeGrip.id : null}
        sequenceKey={activeSequenceKey}
        showReferences={false}
        enhancedRealism={enhancedRealism}
        dominantHand={prefs.dominantHand}
        heightClass={stageHeightClass}
        splitForMobile
        stageHeader={stageHeader}
        mobileOptionsPane={activeOptionsPane}
        afterStagePane={afterStagePane}
      />
    </div>
  );
}
