import {useEffect, useRef, useState} from 'react';
import {useTraining} from './Training';
import {dayKey} from '../domain/activity';
import {resolvePracticeSolution, type PracticeCaseItem} from '../domain/practiceScrambles';
import {WcaCubeNet} from '../components/practice/WcaCubeNet';
import {useSolveClock} from '../hooks/useSolveClock';
import {fourPairs} from './pairs';
import {seconds, type Ranked, prefs, diverse, rotationless, daily} from './model';

export const modes = {
  'Recognition Sprint': 'Study the net briefly, then identify the case.',
  'Weakest First': 'Work through missed, slow and overdue slots.',
  Survival: 'Three lives. A miss or hint costs one.',
  'Blind Execution': 'Inspect the case, then solve from memory.',
  'Daily Challenge': 'Ten personalised cases, fixed for the day.',
  'Rotationless Challenge': 'Verified solutions without cube rotations.',
  'Full F2L': 'Solve four pairs in sequence on one scramble.',
};
export type Mode = keyof typeof modes;
type Result = {key: string; ok: boolean; ms: number; assisted: boolean};
export interface Run {
  mode: Mode;
  keys: string[];
  results: Result[];
  pairs?: ReturnType<typeof fourPairs>;
  minutes?: number;
  day: string;
}
export function newRun(
  mode: Mode,
  list: Ranked[],
  state: ReturnType<typeof useTraining>['state'],
  minutes?: number,
): Run {
  const pool = mode === 'Rotationless Challenge' ? list.filter((r) => rotationless(r.item, state)) : list;
  const keys =
    mode === 'Daily Challenge'
      ? daily(list, state)
      : diverse(pool, minutes ? minutes * 6 : mode === 'Survival' ? 95 : 10).map((r) => r.key);
  return {
    mode,
    keys,
    minutes,
    results: [],
    day: dayKey(new Date()),
    pairs: mode === 'Full F2L' ? fourPairs() : undefined,
  };
}
export function checkpoint(): Run | null {
  try {
    const c = JSON.parse(localStorage.getItem('flow.paused') || 'null');
    return c &&
      Object.hasOwn(modes, c.mode) &&
      Array.isArray(c.results) &&
      c.keys?.length &&
      (c.mode !== 'Daily Challenge' || c.day === dayKey(new Date()))
      ? c
      : null;
  } catch {
    return null;
  }
}
export function Challenge({
  initial,
  items,
  exit,
  retry,
}: {
  initial: Run;
  items: PracticeCaseItem[];
  exit: () => void;
  retry: (keys: string[]) => void;
}) {
  const {state, set, record} = useTraining();
  const [run, update] = useState(initial),
    [done, finish] = useState(false);
  const {mode, keys, results, pairs} = run;
  const index = results.length,
    score = results.filter((r) => r.ok).length;
  const missed = [...new Set(results.filter((r) => !r.ok).map((r) => r.key))];
  const lives = 3 - index + score;
  const ms = results.reduce((n, r) => n + r.ms, 0);
  const item = items.find((i) => i.key === keys[index % keys.length]);
  useEffect(() => {
    try {
      if (done) localStorage.removeItem('flow.paused');
      else localStorage.setItem('flow.paused', JSON.stringify(run));
    } catch {
      /* storage disabled */
    }
  }, [run, done]);
  function end(rows: Result[]) {
    const score = rows.filter((r) => r.ok).length;
    const result = {
      mode,
      score,
      total: rows.length,
      ms: rows.reduce((n, r) => n + r.ms, 0),
      at: new Date().toISOString(),
    };
    set((s) => ({
      ...s,
      challenges: [...(s.challenges ?? []), result],
      survivalBest: mode === 'Survival' ? Math.max(s.survivalBest ?? 0, score) : s.survivalBest,
      dailySet: mode === 'Daily Challenge' && rows.length === 10 ? {keys, date: run.day, score} : s.dailySet,
    }));
    finish(true);
  }
  function grade(result: Result) {
    if (!item) return;
    const sprint = mode === 'Recognition Sprint';
    if (!pairs)
      record({
        item,
        result: result.ok ? 'correct' : result.assisted ? 'assisted' : 'incorrect',
        durationMs: result.ms,
        executionMs: sprint ? null : result.ms,
        recognitionMs: sprint ? result.ms : null,
        revealed: result.assisted,
      });
    const rows = [...results, result];
    update({...run, results: rows});
    if (
      pairs
        ? rows.length >= 4
        : mode === 'Survival'
          ? rows.filter((r) => !r.ok).length >= 3
          : run.minutes
            ? ms + result.ms >= run.minutes * 60000
            : rows.length === keys.length
    )
      end(rows);
  }
  if (done)
    return (
      <>
        <h3>{mode} complete</h3>
        <div className="flow-block">
          {score}/{index} unassisted · {seconds(ms)} total · {seconds(ms / index)} average
        </div>
        {mode === 'Survival' && <p>Best survival score · {state.survivalBest}</p>}
        {missed.length > 0 && !pairs && <button onClick={() => retry(missed)}>Retry {missed.length} weak slots</button>}
        <button className="main" onClick={exit}>
          Done
        </button>
      </>
    );
  if (!item) return <button onClick={exit}>Case unavailable · Back</button>;
  return (
    <>
      <div className="flow-row">
        <b>{mode}</b>
        <span>
          {mode === 'Survival'
            ? lives + ' lives · ' + score + ' correct'
            : run.minutes
              ? seconds(ms) + ' / ' + run.minutes + ' min'
              : index + 1 + ' / ' + (pairs ? 4 : keys.length)}
        </span>
      </div>
      <small>
        {mode === 'Recognition Sprint' ? 'Scored by case selection' : 'Self-reported · no smart cube verification'}
        {run.minutes ? ' · timer counts active solves' : ''}
      </small>
      <Round key={index} item={item} run={run} items={items} grade={grade} />
      <div className="flow-row">
        <button onClick={exit}>Pause & save</button>
        {!!index && mode !== 'Daily Challenge' && !pairs && (
          <button onClick={() => end(results)}>Finish session</button>
        )}
      </div>
    </>
  );
}
function Round({
  item,
  run,
  items,
  grade,
}: {
  item: PracticeCaseItem;
  run: Run;
  items: PracticeCaseItem[];
  grade: (r: Result) => void;
}) {
  const {state} = useTraining();
  const {mode, pairs, results} = run;
  const index = results.length;
  const sprint = mode === 'Recognition Sprint',
    blind = mode === 'Blind Execution';
  const [phase, setPhase] = useState<'ready' | 'running' | 'stopped'>('ready');
  const [hidden, hide] = useState(false),
    [assisted, reveal] = useState(false);
  const [answer, choose] = useState<string>();
  const clock = useSolveClock();
  const start = useRef(false);
  const [choices] = useState(() => {
    const others = items.filter((i) => i.kind === item.kind && i.slot === item.slot && i.key !== item.key);
    const picked = [item];
    while (others.length && picked.length < 4)
      picked.push(others.splice(Math.floor(Math.random() * others.length), 1)[0]);
    return picked.sort((a, b) => a.label.localeCompare(b.label));
  });
  const delay = prefs(state).automatic
    ? Math.max(800, 2600 - results.slice(-6).filter((r) => r.ok).length * 300)
    : 2600;
  useEffect(() => {
    if (phase !== 'running') return;
    const interval = setInterval(() => clock.setDisplayMs(clock.elapsed()), 45);
    const timeout = sprint ? setTimeout(() => hide(true), delay) : undefined;
    return () => {
      clearInterval(interval);
      clearTimeout(timeout);
    };
  }, [phase, delay, sprint, clock.elapsed, clock.setDisplayMs]);
  const alg = pairs?.steps[index].alg ?? resolvePracticeSolution(item, state);
  const visible = !hidden && (!blind || phase === 'ready') && (!sprint || phase === 'running');
  const report = (ok: boolean) => grade({key: item.key, ok: ok && !assisted, assisted, ms: clock.displayMs});
  return (
    <>
      {pairs && (
        <p>
          {!index ? 'Start solved. Apply this scramble once.' : 'Keep the previous pairs solved.'} Insert{' '}
          {pairs.steps[index].slot}.
        </p>
      )}
      {visible && (
        <div className="flow-block">
          {(sprint || blind) && <WcaCubeNet scramble={item.scrambleSetup} className="w-full max-h-48" />}
          {!sprint && (!pairs || !index) && <code>{pairs?.setup ?? item.scrambleSetup}</code>}
          {!pairs && <p>{item.slot}</p>}
        </div>
      )}
      {!visible && blind && <p>Execute from memory.</p>}
      <strong className="text-center text-4xl tabular-nums">{seconds(clock.displayMs)}</strong>
      {phase === 'ready' && (
        <button
          className="main"
          onClick={() => {
            if (start.current) return;
            start.current = true;
            clock.startClock();
            setPhase('running');
          }}
        >
          {sprint ? 'Show case · ' + seconds(delay) : 'Start timer'}
        </button>
      )}
      {phase === 'running' &&
        (sprint ? (
          <div className="flow-grid">
            {choices.map((c) => (
              <button
                key={c.key}
                onClick={() => {
                  choose(c.key);
                  clock.setDisplayMs(clock.elapsed());
                  setPhase('stopped');
                }}
              >
                {c.label}
              </button>
            ))}
          </div>
        ) : (
          <button
            className="main"
            onClick={() => {
              clock.setDisplayMs(clock.elapsed());
              setPhase('stopped');
            }}
          >
            Stop timer
          </button>
        ))}
      {phase === 'stopped' &&
        (sprint ? (
          <>
            <p>
              {answer === item.key ? 'Correct' : 'Missed'} · {item.label} · {alg}
            </p>
            <button className="main" onClick={() => report(answer === item.key)}>
              Next
            </button>
          </>
        ) : (
          <>
            {assisted ? <code>{alg}</code> : <button onClick={() => reveal(true)}>Reveal solution · assisted</button>}
            <div className="flow-grid">
              <button onClick={() => report(false)}>Missed</button>
              <button className="main" onClick={() => report(true)}>
                {assisted ? 'Assisted' : 'Solved'}
              </button>
            </div>
            {pairs && (
              <small>
                Before advancing, make sure the pair is inserted. Use the solution from the start of this step if
                needed.
              </small>
            )}
          </>
        ))}
    </>
  );
}
