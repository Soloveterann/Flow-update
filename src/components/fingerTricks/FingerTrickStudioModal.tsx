import {useEffect, useMemo, useState} from 'react';
import {X} from 'lucide-react';
import {
  formatProvenanceLabel,
  formatVariantLabel,
  getAvailableVariants,
  normalizeAlgForLookup,
  resolveExecutionSequence,
} from '../../domain/fingerTricks';
import type {CrossColor, MaskingMode, SlotName} from '../../types';
import type {ExecutionVariantId, FingerTrickUserPrefs} from '../../types/fingerTricks';
import {FingerTrickStage} from './FingerTrickStage';
import {TechniquePrefsPanel} from './TechniquePrefsPanel';

export interface FingerTrickStudioModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  algorithm: string;
  setupBase?: string;
  slot: SlotName;
  crossColor: CrossColor;
  maskingMode?: MaskingMode;
  prefs: FingerTrickUserPrefs;
  onUpdatePrefs: (updater: (prev: FingerTrickUserPrefs) => FingerTrickUserPrefs) => void;
  enhancedRealism?: boolean;
}

export function FingerTrickStudioModal({
  open,
  onClose,
  title,
  algorithm,
  setupBase = '',
  slot,
  crossColor,
  maskingMode = 'full',
  prefs,
  onUpdatePrefs,
  enhancedRealism = true,
}: FingerTrickStudioModalProps) {
  const normAlg = useMemo(() => normalizeAlgForLookup(algorithm), [algorithm]);
  const variants = useMemo(
    () => getAvailableVariants(algorithm, prefs.dominantHand),
    [algorithm, prefs.dominantHand],
  );
  const preferredVariant = prefs.preferredVariantByAlg[normAlg];
  const [selectedVariant, setSelectedVariant] = useState<ExecutionVariantId>(
    preferredVariant && variants.includes(preferredVariant) ? preferredVariant : variants[0],
  );
  const [compareOpen, setCompareOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const saved = prefs.preferredVariantByAlg[normAlg];
    setSelectedVariant(saved && variants.includes(saved) ? saved : variants[0]);
  }, [open, normAlg, prefs.preferredVariantByAlg, variants]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const resolved = useMemo(
    () =>
      resolveExecutionSequence(algorithm, {
        variant: selectedVariant,
        dominantHand: prefs.dominantHand,
        slot,
        enhancedRealism,
      }),
    [algorithm, selectedVariant, prefs.dominantHand, slot, enhancedRealism],
  );

  const variantComparisons = useMemo(
    () =>
      variants.map(v =>
        resolveExecutionSequence(algorithm, {
          variant: v,
          dominantHand: prefs.dominantHand,
          slot,
          enhancedRealism,
        }),
      ),
    [variants, algorithm, prefs.dominantHand, slot, enhancedRealism],
  );

  if (!open) return null;

  const setPreferredVariant = (variant: ExecutionVariantId) => {
    setSelectedVariant(variant);
    onUpdatePrefs(prev => ({
      ...prev,
      preferredVariantByAlg: {...prev.preferredVariantByAlg, [normAlg]: variant},
    }));
  };

  const toggleHardTransition = (transitionKey: string) => {
    onUpdatePrefs(prev => {
      const current = prev.difficultTransitionsByAlg[normAlg] || [];
      const exists = current.includes(transitionKey);
      const nextList = exists ? current.filter(t => t !== transitionKey) : [...current, transitionKey];
      const nextMap = {...prev.difficultTransitionsByAlg};
      if (nextList.length > 0) nextMap[normAlg] = nextList;
      else delete nextMap[normAlg];
      return {...prev, difficultTransitionsByAlg: nextMap};
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      style={{background: 'rgba(6, 9, 15, 0.72)', backdropFilter: 'blur(6px)'}}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ft-modal-title"
        className="t-card w-full sm:max-w-3xl max-h-[92dvh] overflow-y-auto p-3.5 pb-6 sm:p-6 space-y-3 sm:space-y-4 rounded-b-none sm:rounded-b-[var(--t-radius-card)]"
        onClick={ev => ev.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="ft-modal-title" className="text-base sm:text-lg font-bold t-text truncate">
              Finger Tricks — {title}
            </h2>
            <div className="text-xs t-muted mt-0.5 truncate">
              <span className="font-mono t-text">{algorithm}</span>
              {' · '}
              {slot}
              {' · '}
              {formatProvenanceLabel(resolved.provenance)}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Finger Trick Studio"
            className="t-btn-secondary inline-flex items-center justify-center min-w-[44px] min-h-[44px] shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Variant selector & comparison toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-nowrap sm:flex-wrap items-center gap-1.5 overflow-x-auto sm:overflow-visible touch-pan-x no-scrollbar" role="group" aria-label="Execution variant">
            {variants.map(v => (
              <button
                key={v}
                type="button"
                onClick={() => setPreferredVariant(v)}
                aria-pressed={selectedVariant === v}
                className={`px-3 min-h-[44px] sm:min-h-[36px] text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedVariant === v ? 't-btn-accent-soft font-semibold' : 't-btn-secondary'
                }`}
              >
                {formatVariantLabel(v)}
              </button>
            ))}
          </div>

          {variants.length > 1 && (
            <button
              type="button"
              onClick={() => setCompareOpen(v => !v)}
              className="inline-flex items-center min-h-[44px] sm:min-h-[28px] text-xs font-medium t-accent hover:underline cursor-pointer"
            >
              {compareOpen ? 'Hide comparison' : 'Compare variants'}
            </button>
          )}
        </div>

        {compareOpen && variantComparisons.length > 1 && (
          <div className="t-well p-3 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="t-muted border-b" style={{borderColor: 'var(--t-border-subtle)'}}>
                  <th className="py-1.5 pr-3 font-medium">Variant</th>
                  <th className="py-1.5 px-2 font-medium">Regrips</th>
                  <th className="py-1.5 px-2 font-medium">Alternations</th>
                  <th className="py-1.5 pl-2 font-medium">Why choose it</th>
                </tr>
              </thead>
              <tbody>
                {variantComparisons.map(vc => (
                  <tr key={vc.variant} className="border-b last:border-b-0" style={{borderColor: 'var(--t-border-subtle)'}}>
                    <td className="py-2 pr-3 font-semibold t-text whitespace-nowrap">
                      {formatVariantLabel(vc.variant)}
                    </td>
                    <td className="py-2 px-2 font-mono tabular-nums t-text">{vc.regripCount}</td>
                    <td className="py-2 px-2 font-mono tabular-nums t-text">{vc.handAlternations}</td>
                    <td className="py-2 pl-2 t-muted">{vc.whyRecommended}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Synced 3D Cube + Articulated 3D Hands player */}
        <FingerTrickStage
          sequence={resolved}
          setupBase={setupBase}
          slot={slot}
          crossColor={crossColor}
          maskingMode={maskingMode}
          sequenceKey={`${title}-${slot}-${selectedVariant}`}
          difficultTransitions={prefs.difficultTransitionsByAlg[normAlg] || []}
          onToggleDifficultTransition={toggleHardTransition}
          enhancedRealism={enhancedRealism}
          dominantHand={prefs.dominantHand}
        />

        {/* Personal prefs & note */}
        <TechniquePrefsPanel
          itemKey={`alg:${normAlg}`}
          algKey={normAlg}
          prefs={prefs}
          onUpdatePrefs={onUpdatePrefs}
        />

        {/* Standard-cube compatibility note */}
        <p className="text-[11px] t-muted">
          Works fully offline with an ordinary Rubik’s Cube — no Smart Cube needed. Algorithm notation is never altered.
        </p>
      </div>
    </div>
  );
}
