import {useRef} from 'react';
import {Download, ExternalLink, FileUp, History, Info} from 'lucide-react';
import {SLOTS} from '../../data/slots';
import {parseBackupJson, triggerBackupDownload} from '../../domain/backup';
import {countCoreLearned} from '../../domain/coach';
import type {AppState, DialogConfig, ToastState} from '../../types';

export interface BackupAboutSectionProps {
  state: AppState;
  onImportBackup: (nextState: AppState) => void;
  onConfirmDialog: (dialog: DialogConfig) => void;
  onToast: (text: string, tone?: ToastState['tone']) => void;
}

const CHANGELOG_ITEMS: Array<{version: string; date: string; highlights: string[]}> = [
  {
    version: 'v2.0.0',
    date: 'Latest',
    highlights: [
      'Home summarizes learned core cases and offers quick access to case details.',
      'Cases includes all 41 core cases, optional advanced pairs, and a Notation Guide.',
      'Case details provide interactive 3D walkthroughs, algorithm alternatives, custom algorithms, favourites, notes, and learning status.',
      'Practice delivers pre-baked rotationless scrambles, optional 3D preview, built-in timer (on by default with 15s inspection mode), and configurable filters.',
      'Settings includes appearance and feedback options, JSON backup and restore, and offline installation support.',
    ],
  },
  {
    version: 'v1.0.0',
    date: 'Earlier',
    highlights: [
      'First-run setup with bottom cross colour selection.',
      'Core case library with four slot positions and saved learning status.',
      'Early releases added theme controls, keyboard shortcuts, milestones, sound and haptic cues.',
    ],
  },
];

export function BackupAboutSection({
  state,
  onImportBackup,
  onConfirmDialog,
  onToast,
}: BackupAboutSectionProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const learnedCount = countCoreLearned(state.learnStatus);
  const advancedLearnedCount = Object.values(state.advancedLearnStatus || {}).filter(v => v === 'Learned').length;
  const slotsMastered = Object.keys(state.practice.mastered || {}).filter(
    k => state.practice.mastered[k] && SLOTS.some(s => k.endsWith(`|${s}`)),
  ).length;
  const srsTracked = Object.keys(state.srs || {}).length;
  const drillBestCount = Object.keys(state.drillBestSpeeds || {}).length;

  const handleExport = () => {
    try {
      const filename = triggerBackupDownload(state);
      onToast(`Exported ${filename}`, 'success');
    } catch {
      onToast('Could not export backup file in this browser', 'error');
    }
  };

  const handleFileSelected = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    try {
      const raw = await file.text();
      const parsed = parseBackupJson(raw);
      if (!parsed.ok) {
        onToast(parsed.error, 'error');
        return;
      }
      onConfirmDialog({
        kind: 'confirm',
        title: 'Restore backup progress?',
        message: `This will replace your current browser data with ${parsed.summary.casesLearned}/41 core learned, ${parsed.summary.advancedCasesLearned} advanced learned, ${parsed.summary.slotsMastered} mastered slot angles, ${parsed.summary.historyCount} graded reps, ${parsed.summary.lessonsCompleted} completed lessons, ${parsed.summary.drillBestSpeedCount} drill best speeds, ${parsed.summary.drillTotalRepsCount} total drill reps, and ${parsed.summary.drillQueueCount} queued drill items.`,
        confirmLabel: 'Restore Backup',
        tone: 'default',
        onConfirm: () => {
          onImportBackup(parsed.state);
          onToast('Progress restored from backup', 'success');
        },
      });
    } catch {
      onToast('Could not read the selected backup file', 'error');
    }
  };

  return (
    <>
      <section className="t-card p-5 sm:p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold t-text">Backup &amp; Restore</h2>
          <p className="text-xs t-muted leading-relaxed">
            All F2L Flow data stays locally in your browser. Export a JSON snapshot anytime or restore progress on a new device.
          </p>
        </div>

        <div className="t-well p-3.5 grid grid-cols-2 sm:grid-cols-6 gap-3 text-xs">
          <div>
            <div className="font-mono font-bold text-sm t-text tabular-nums">{learnedCount}/41</div>
            <div className="t-muted">Core learned</div>
          </div>
          <div>
            <div className="font-mono font-bold text-sm t-text tabular-nums">{advancedLearnedCount}</div>
            <div className="t-muted">Advanced learned</div>
          </div>
          <div>
            <div className="font-mono font-bold text-sm t-text tabular-nums">{slotsMastered}</div>
            <div className="t-muted">Slot angles mastered</div>
          </div>
          <div>
            <div className="font-mono font-bold text-sm t-text tabular-nums">{(state.history || []).length}</div>
            <div className="t-muted">Total reps</div>
          </div>
          <div>
            <div className="font-mono font-bold text-sm t-text tabular-nums">{srsTracked}</div>
            <div className="t-muted">Tracked angles</div>
          </div>
          <div>
            <div className="font-mono font-bold text-sm t-text tabular-nums">{drillBestCount}</div>
            <div className="t-muted">Drill bests</div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExport}
            className="t-btn-primary inline-flex items-center gap-1.5 px-4 min-h-[44px] text-xs font-semibold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Export Backup (.json)
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileSelected}
            className="sr-only"
            aria-label="Choose JSON backup file to restore"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="t-btn-secondary inline-flex items-center gap-1.5 px-4 min-h-[44px] text-xs font-semibold cursor-pointer"
          >
            <FileUp className="w-3.5 h-3.5" aria-hidden="true" />
            Restore from File
          </button>
        </div>
      </section>

      <section className="t-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Info className="w-4 h-4 t-accent" aria-hidden="true" />
              <h2 className="text-sm font-semibold t-text">About F2L Flow</h2>
            </div>
            <p className="text-xs t-muted">Browse 41 core F2L cases across four slot positions, view interactive 3D walkthroughs, practice algorithms, and review your saved progress.</p>
          </div>
          <span className="t-well px-3 py-1.5 text-xs font-mono font-bold t-accent tabular-nums">
            v2.0.0 · Schema v{state.schemaVersion ?? 4}
          </span>
        </div>

        <details className="t-well sf-changelog">
          <summary className="flex items-center justify-between gap-2 px-3.5 py-2.5 cursor-pointer select-none list-none text-xs font-semibold t-text">
            <span className="inline-flex items-center gap-1.5">
              <History className="w-3.5 h-3.5 t-accent shrink-0" aria-hidden="true" />
              <span>Changelog</span>
              <span className="font-mono font-normal t-muted">· {CHANGELOG_ITEMS[0].version}</span>
            </span>
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="sf-changelog-chev w-4 h-4 t-muted shrink-0"
              aria-hidden="true"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </summary>

          <div className="px-3.5 pb-3.5 pt-2 border-t t-divider space-y-2.5">
            {CHANGELOG_ITEMS.map(entry => (
              <div key={entry.version} className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-mono">
                  <strong className="t-text">{entry.version}</strong>
                  <span className="t-muted">· {entry.date}</span>
                </div>
                <ul className="space-y-1 text-xs t-muted list-disc pl-4 leading-relaxed">
                  {entry.highlights.map(line => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </details>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <span className="text-xs t-muted">Found a bug or want to request an F2L training feature?</span>
          <a
            href="https://github.com/Soloveterann/Flow/issues"
            target="_blank"
            rel="noopener noreferrer"
            className="t-btn-secondary inline-flex items-center gap-1.5 px-4 min-h-[44px] text-xs font-semibold whitespace-nowrap"
          >
            <span>Send Feedback on GitHub</span>
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        </div>
      </section>
    </>
  );
}
