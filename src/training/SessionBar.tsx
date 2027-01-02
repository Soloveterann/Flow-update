import {ChartNoAxesColumn, Maximize, Minimize, Pause, Trophy} from 'lucide-react';
import {useState, useEffect} from 'react';
import {useTraining, Sheet} from './Training';
import {group, summary, trials, seconds} from './model';
import type {PracticeAttemptItem} from '../domain/practiceScrambles';

export function SessionBar({
  attempts,
  itemKey,
  trainer,
  busy,
  finish,
  pause,
}: {
  attempts: PracticeAttemptItem[];
  itemKey: string;
  trainer: boolean;
  busy: boolean;
  finish: () => void;
  pause: () => void;
}) {
  attempts = attempts.filter((a) => !a.pending);
  const {state, open} = useTraining();
  const [focus, setFocus] = useState(false),
    [paused, setPaused] = useState(false);
  useEffect(() => {
    document.body.classList.toggle('flow-focus', focus);
    const exit = () => {
      if (!document.fullscreenElement) setFocus(false);
    };
    document.addEventListener('fullscreenchange', exit);
    return () => {
      document.body.classList.remove('flow-focus');
      document.removeEventListener('fullscreenchange', exit);
    };
  }, [focus]);
  useEffect(
    () => () => {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    },
    [],
  );
  const pb = trainer ? summary(group(trials(state)).get(itemKey) ?? []).best : null;
  const stat = summary(attempts.map((a) => ({...a, key: a.itemKey, at: new Date(a.at).toISOString()})));
  return (
    <>
      <div className="flow-toolbar">
        <button className="flow-link" disabled={busy} onClick={() => open({name: 'Training modes'})}>
          <Trophy size={16} />Challenges
        </button>
        <button
          className="flow-link"
          onClick={() => {
            if (focus && document.fullscreenElement) document.exitFullscreen().catch(() => {});
            else if (!focus) document.documentElement.requestFullscreen?.().catch(() => {});
            setFocus(!focus);
          }}
        >
          {focus ? <Minimize size={16} /> : <Maximize size={16} />}
          {focus ? 'Exit focus' : 'Focus'}
        </button>
        {trainer && (
          <>
            <button
              className="flow-link"
              onClick={() => {
                pause();
                setPaused(true);
              }}
            >
              <Pause size={16} />Pause
            </button>
            <button
              className="flow-link"
              disabled={busy}
              onClick={() => open({name: 'Session', session: attempts, finish})}
            >
              <ChartNoAxesColumn size={16} />Session
            </button>
          </>
        )}
        {trainer && (
          <div className="flow-stats">
            <span>Slot PB <b>{seconds(pb)}</b></span>
            <span>Accuracy <b>{stat.accuracy}</b></span>
            <span>Spread <b>{stat.spread == null ? '—' : '±' + seconds(stat.spread)}</b></span>
          </div>
        )}
      </div>
      {paused && (
        <Sheet title="Paused" close={() => setPaused(false)}>
          <p>Completed solves are saved. Restart this attempt when you’re ready.</p>
          <button className="main" onClick={() => setPaused(false)}>
            Resume
          </button>
        </Sheet>
      )}
    </>
  );
}
