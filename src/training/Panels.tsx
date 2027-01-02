import {useMemo, useState} from 'react';
import {usePracticeScrambles} from '../hooks/usePracticeScrambles';
import {Sheet, useTraining, type OpenPanel} from './Training';
import {dayKey} from '../domain/activity';
import {prefs, rank, target, readPrefs, seconds, trials} from './model';
import Analytics, {Totals} from './Analytics';
import Collections from './Collections';
import {Challenge, newRun, modes, checkpoint, type Run, type Mode} from './Challenge';

function Goals() {
  const {state, set, open} = useTraining();
  const [p, change] = useState(prefs(state));
  return (
    <>
      <p>
        Mark slots learned at your own pace. Mastery is awarded separately for a streak of timed, unassisted solves.
        Misses, hints and over-target attempts reset the streak. Earned stars stay yours.
      </p>
      {(['count', 'execution', 'recognition'] as const).map((k, i) => (
        <label key={k}>
          {['Consecutive solves', 'Execution target (s)', 'Recognition target (s)'][i]}
          <input
            type="number"
            min="1"
            max={[30, 120, 60][i]}
            step={i ? 0.1 : 1}
            value={p[k] || ''}
            onChange={(e) => change({...p, [k]: +e.target.value})}
          />
        </label>
      ))}
      <small>
        With split timing, both targets apply. A single timer uses execution only. Sprint tests recognition alone.
        Changing targets starts a fresh streak.
      </small>
      <label>
        Adaptive sprint display
        <input type="checkbox" checked={p.automatic} onChange={(e) => change({...p, automatic: e.target.checked})} />
      </label>
      <label>
        Left-handed controls
        <input type="checkbox" checked={p.left} onChange={(e) => change({...p, left: e.target.checked})} />
      </label>
      {(['revealKey', 'restartKey'] as const).map((k, i) => (
        <label key={k}>
          {i ? 'Restart drill' : 'Reveal solution'}
          <input maxLength={1} value={p[k]} onChange={(e) => change({...p, [k]: e.target.value})} />
        </label>
      ))}
      <small>Use one letter per mode. Y and N are reserved for drill ratings.</small>
      <button
        className="main"
        disabled={
          (Object.keys(p) as (keyof typeof p)[]).some((k) => p[k] !== readPrefs(p)[k]) || /[yn]/i.test(p.restartKey)
        }
        onClick={() => {
          const changed = ['count', 'execution', 'recognition'].some(
            (k) => prefs(state)[k as keyof typeof p] !== p[k as keyof typeof p],
          );
          set((s) => ({...s, training: p, practice: changed ? {...s.practice, streaks: {}} : s.practice}));
          open(null);
        }}
      >
        Save preferences
      </button>
    </>
  );
}

export default function Panels({panel}: {panel: OpenPanel}) {
  const {state, set, open, drill} = useTraining();
  const {items, status, retry} = usePracticeScrambles();
  const list = useMemo(() => rank(state, items), [state, items]);
  const [run, play] = useState<Run | null>(null);
  const [saved] = useState(checkpoint);
  const close = () => open(null);
  const start = (keys: string[], title: string) => {
    const targets = keys.map(target);
    if (!targets.length) return;
    close();
    drill({...targets[0], targets, title});
  };
  const begin = (mode: Mode, minutes?: number) => {
    if (saved && !confirm('Replace the paused challenge? Completed attempts are already saved.')) return;
    const next = newRun(mode, list, state, minutes);
    if (!next.keys.length) return;
    if (mode === 'Daily Challenge' && state.dailySet?.date !== next.day)
      set((s) => ({...s, dailySet: {date: next.day, keys: next.keys}}));
    play(next);
  };
  const rows = (panel.session ?? []).map((a) => ({...a, key: a.itemKey, at: new Date(a.at).toISOString()}));
  const weak = [
    ...new Set(
      rows
        .filter(
          (r) =>
            r.result !== 'correct' ||
            r.revealed ||
            (r.executionMs ?? r.durationMs ?? 0) > prefs(state).execution * 1000,
        )
        .map((r) => r.key),
    ),
  ];
  const attempts = trials(state);
  const today = dayKey(new Date());
  return (
    <Sheet title={run?.mode ?? panel.name} close={close}>
      {panel.name === 'Goals & controls' ? (
        <Goals />
      ) : status === 'loading' ? (
        <p role="status">Loading cases…</p>
      ) : status === 'error' ? (
        <button onClick={retry}>Retry loading cases</button>
      ) : run ? (
        <Challenge initial={run} items={items} exit={close} retry={(keys) => start(keys, 'Retry')} />
      ) : panel.name === 'Analytics' ? (
        <Analytics list={list} start={start} />
      ) : panel.name === 'Collections' ? (
        <Collections keys={panel.keys} list={list} start={start} />
      ) : panel.name === 'Session' ? (
        <>
          <Totals rows={rows} />
          {rows.length > 0 && panel.finish && (
            <button
              onClick={() => {
                panel.finish?.();
                open(null);
              }}
            >
              Finish session &amp; keep history
            </button>
          )}
          <small>
            Spread shows how much your successful times vary. Lower is more consistent. Grade a stopped timer to save it
            to your permanent history.
          </small>
          {weak.length > 0 && (
            <button className="main" onClick={() => start(weak, 'Retry weak slots')}>
              Retry {weak.length} weak slots
            </button>
          )}
          <button onClick={() => open({name: 'Analytics'})}>All statistics</button>
          <button onClick={() => open({name: 'Goals & controls'})}>Mastery targets</button>
        </>
      ) : (
        <>
          {saved && (
            <button className="main" onClick={() => play(saved)}>
              Resume {saved.mode} · {saved.results.length} finished
            </button>
          )}
          {panel.name === 'Coach' && (
            <>
              <h3>Choose active solve time</h3>
              <div className="flow-row">
                {[5, 10, 15].map((m) => (
                  <button key={m} className="flow-link" onClick={() => begin('Weakest First', m)}>
                    {m} min
                  </button>
                ))}
              </div>
              <small>
                Prioritises misses, due reviews, slower solves and declining times. You can stop after any attempt.
              </small>
              {list
                .filter((r) => r.last || r.known)
                .slice(0, 3)
                .map((r) => (
                  <button key={r.key} onClick={() => start([r.key], r.item.label)}>
                    {r.item.label} · {r.item.slot}
                    <small>{r.reason}</small>
                  </button>
                ))}
              {!attempts.length && <small>Complete a few graded solves to personalise your plan.</small>}
            </>
          )}
          {(Object.keys(modes) as Mode[])
            .filter((m) => panel.name !== 'Coach' || m === 'Daily Challenge' || m === 'Recognition Sprint')
            .map((m) => (
              <button key={m} className="text-left" onClick={() => begin(m)}>
                {m}
                <small>{modes[m]}</small>
                {m === 'Daily Challenge' && state.dailySet?.date === today && state.dailySet.score != null && (
                  <b>Today · {state.dailySet.score}/10</b>
                )}
                {m === 'Survival' && !!state.survivalBest && <b>Best · {state.survivalBest}</b>}
              </button>
            ))}
          <button onClick={() => open({name: 'Collections'})}>Collections & smart lists</button>
          {!!state.challenges?.length && (
            <details>
              <summary>Recent sessions</summary>
              {state.challenges
                .slice(-20)
                .reverse()
                .map((c, i) => (
                  <p key={i}>
                    {dayKey(new Date(c.at))} · {c.mode} · {c.score}/{c.total} · {seconds(c.ms)}
                  </p>
                ))}
            </details>
          )}
        </>
      )}
    </Sheet>
  );
}
