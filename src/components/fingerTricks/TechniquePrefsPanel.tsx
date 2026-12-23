import {Heart} from 'lucide-react';
import type {FingerTrickUserPrefs, HandDominance} from '../../types/fingerTricks';

export interface TechniquePrefsPanelProps {
  /** Key used for favourite, comfort 1-5, and personal note */
  itemKey: string;
  /** Optional normalized algorithm key for difficult transitions */
  algKey?: string;
  prefs: FingerTrickUserPrefs;
  onUpdatePrefs: (updater: (prev: FingerTrickUserPrefs) => FingerTrickUserPrefs) => void;
  showHandedness?: boolean;
}

export function TechniquePrefsPanel({
  itemKey,
  algKey,
  prefs,
  onUpdatePrefs,
  showHandedness = true,
}: TechniquePrefsPanelProps) {
  const isFavorite = prefs.favoriteTechniqueIds.includes(itemKey);
  const comfort = prefs.comfortById[itemKey];
  const note = prefs.notesById[itemKey] || '';
  const hardTransitions = algKey ? prefs.difficultTransitionsByAlg[algKey] || [] : [];

  const setDominantHand = (hand: HandDominance) => {
    onUpdatePrefs(prev => ({...prev, dominantHand: hand}));
  };

  const toggleFavorite = () => {
    onUpdatePrefs(prev => {
      const exists = prev.favoriteTechniqueIds.includes(itemKey);
      return {
        ...prev,
        favoriteTechniqueIds: exists
          ? prev.favoriteTechniqueIds.filter(id => id !== itemKey)
          : [...prev.favoriteTechniqueIds, itemKey],
      };
    });
  };

  const setComfort = (rating: 1 | 2 | 3 | 4 | 5) => {
    onUpdatePrefs(prev => {
      const next = {...prev.comfortById};
      if (next[itemKey] === rating) delete next[itemKey];
      else next[itemKey] = rating;
      return {...prev, comfortById: next};
    });
  };

  const setNote = (value: string) => {
    onUpdatePrefs(prev => {
      const next = {...prev.notesById};
      if (value.trim()) next[itemKey] = value.slice(0, 500);
      else delete next[itemKey];
      return {...prev, notesById: next};
    });
  };

  const removeHardTransition = (key: string) => {
    if (!algKey) return;
    onUpdatePrefs(prev => {
      const current = prev.difficultTransitionsByAlg[algKey] || [];
      const filtered = current.filter(t => t !== key);
      const nextMap = {...prev.difficultTransitionsByAlg};
      if (filtered.length > 0) nextMap[algKey] = filtered;
      else delete nextMap[algKey];
      return {...prev, difficultTransitionsByAlg: nextMap};
    });
  };

  return (
    <div className="t-well p-3.5 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {showHandedness && (
          <div className="flex items-center gap-1.5" role="group" aria-label="Dominant hand">
            <span className="font-medium t-muted mr-1">Hand</span>
            {(['right', 'left'] as HandDominance[]).map(hand => (
              <button
                key={hand}
                type="button"
                onClick={() => setDominantHand(hand)}
                aria-pressed={prefs.dominantHand === hand}
                className={`px-3 min-h-[44px] sm:min-h-[36px] text-xs font-medium whitespace-nowrap cursor-pointer ${
                  prefs.dominantHand === hand ? 't-btn-accent-soft font-semibold' : 't-btn-secondary'
                }`}
              >
                {hand === 'right' ? 'Right-handed' : 'Left-handed'}
              </button>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={toggleFavorite}
          aria-pressed={isFavorite}
          className={`inline-flex items-center gap-1.5 px-3 min-h-[44px] sm:min-h-[36px] text-xs font-medium whitespace-nowrap cursor-pointer ${
            isFavorite ? 't-btn-accent-soft font-semibold' : 't-btn-secondary'
          }`}
        >
          <Heart className="w-4 h-4 sm:w-3.5 sm:h-3.5" fill={isFavorite ? 'currentColor' : 'none'} aria-hidden="true" />
          {isFavorite ? 'Saved' : 'Save favorite'}
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium t-muted">Comfort</span>
        <div className="flex items-center gap-1.5 sm:gap-1" role="group" aria-label="Technique comfort rating">
          {([1, 2, 3, 4, 5] as const).map(n => (
            <button
              key={n}
              type="button"
              onClick={() => setComfort(n)}
              aria-pressed={comfort === n}
              aria-label={`Comfort ${n} out of 5`}
              className={`min-w-[44px] min-h-[44px] sm:min-w-[34px] sm:min-h-[34px] text-xs font-mono font-semibold tabular-nums cursor-pointer ${
                comfort === n ? 't-btn-primary' : 't-btn-secondary'
              }`}
            >
              {n}
            </button>
          ))}
        </div>
      </div>

      {hardTransitions.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-medium t-muted mr-1">Tricky transitions:</span>
          {hardTransitions.map(tr => (
            <button
              key={tr}
              type="button"
              onClick={() => removeHardTransition(tr)}
              title="Tap to clear"
              className="t-btn-secondary px-2.5 min-h-[44px] sm:min-h-[28px] font-mono text-[11px] whitespace-nowrap cursor-pointer"
            >
              {tr} ×
            </button>
          ))}
        </div>
      )}

      <div>
        <label htmlFor={`ft-note-${itemKey}`} className="block font-medium t-muted mb-1">
          Personal finger-trick note
        </label>
        <textarea
          id={`ft-note-${itemKey}`}
          value={note}
          onChange={ev => setNote(ev.target.value)}
          rows={2}
          placeholder="Remind yourself of grip angle, finger push, or next-move lookahead…"
          className="t-input w-full px-3 py-2 text-base sm:text-xs resize-y"
        />
      </div>
    </div>
  );
}
