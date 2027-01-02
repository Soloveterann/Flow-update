import {useEffect, useRef, useState} from 'react';
import {Check, X} from 'lucide-react';
import {learned, targetKey, type Target, type DrillRequest} from '../../domain/dashboard';
import {SLOTS} from '../../data/slots';
import {drillRound, drillStats, slotResults, suggestedSlots, type Grade, type Rep} from '../../domain/caseDrill';
import {AUF_OPTIONS, combineAlgWithAuf, combineSetupWithAuf} from '../../domain/cube';
import {SLOT_SHORT_LABELS} from '../../domain/learnProgress';
import {
  formatDurationMs, getCachedPrebakedScrambles, pickPrebakedScramble, resolvePracticeSolution,
  type PracticeCaseItem,
} from '../../domain/practiceScrambles';
import {usePracticeScrambles} from '../../hooks/usePracticeScrambles';
import {useSolveClock} from '../../hooks/useSolveClock';
import type {PracticePageProps} from '../../pages/PracticePage';
import type {AppState, SlotName} from '../../types';
import './caseDrill.css';

interface Props {
  state: AppState;
  request: DrillRequest;
  onRecord: PracticePageProps['onRecordAttempt'];
  onLearn: (target: Target) => void;
  onClose: () => void;
}

const settingsKey = 'flow.caseDrill.v1';
const lengths = [5, 10, 20, 0];
function readSettings() {
  const defaults = {limit: 10, timer: true, shuffle: true};
  try {
    const prefs = JSON.parse(localStorage.getItem(settingsKey) || '{}');
    return {
      limit: lengths.includes(prefs.limit) ? Number(prefs.limit) : defaults.limit,
      timer: prefs.timer !== false,
      shuffle: prefs.shuffle !== false,
    };
  } catch {
    return defaults;
  }
}

function createTurn(item: PracticeCaseItem, state: AppState) {
  const auf = AUF_OPTIONS[Math.floor(Math.random() * AUF_OPTIONS.length)].id;
  const solution = combineAlgWithAuf(resolvePracticeSolution(item, state), auf);
  const variants = getCachedPrebakedScrambles()?.[item.key];
  const seed = Math.floor(Math.random() * (variants?.length ?? 1));
  const scramble = pickPrebakedScramble(variants, solution, auf, seed)
    ?? combineSetupWithAuf(item.scrambleSetup, auf);
  return {item, scramble, solution};
}

export default function CaseDrill({state, request, onRecord, onLearn, onClose}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const {items, status, retry} = usePracticeScrambles();
  const {id, slot: current, targets, title} = request;
  const remaining = SLOTS.filter(slot => !learned(state, {id, slot}));
  const [slots, setSlots] = useState(() => suggestedSlots(current, remaining));
  const [prefs, setPrefs] = useState(readSettings);
  const [phase, setPhase] = useState<'setup' | 'solve' | 'summary'>('setup');
  const [reps, setReps] = useState<(Rep & {key: string})[]>([]);
  const [queue, setQueue] = useState<string[]>([]);
  const [turn, setTurn] = useState<ReturnType<typeof createTurn> | null>(null);
  const pool = targets ?? slots.map(slot => ({id, slot}));
  const keys = pool.map(targetKey);
  const itemFor = (key: string) => items.find(i => i.key === key);
  const available = status === 'ready' && keys.every(itemFor);
  const limit = prefs.limit ? Math.max(prefs.limit, keys.length) : 0;
  const scope = JSON.stringify(targets ? targets.map(targetKey) : id);
  const [saved] = useState(() => {
    try {
      const data = JSON.parse(localStorage.getItem('flow.round') || 'null');
      if (data?.scope === scope && Array.isArray(data.slots) && data.slots.every((s:SlotName)=>SLOTS.includes(s))
        && Array.isArray(data.reps) && data.reps.every((r:Rep)=>r && ['Again','Good','Easy'].includes(r.grade))
        && Array.isArray(data.order) && data.order.length) {
        return data as {slots: SlotName[]; reps: typeof reps; order: string[]};
      }
    } catch { /* Ignore incompatible checkpoints. */ }
    return null;
  });
  useEffect(() => {
    try {
      if (phase === 'solve' && turn) {
        localStorage.setItem('flow.round', JSON.stringify({scope, slots, reps, order: [turn.item.key, ...queue]}));
      } else if (phase === 'summary') localStorage.removeItem('flow.round');
    } catch { /* Practice still works without storage. */ }
  }, [phase, turn, scope, slots, reps, queue]);
  const practiced = pool.filter(t => reps.some(r => r.key === targetKey(t)));

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      el.close();
      document.body.style.overflow = overflow;
    };
  }, []);

  function next(order: string[]) {
    const [slot, ...rest] = order;
    setQueue(rest);
    setTurn(createTurn(itemFor(slot)!, state));
  }

  function start() {
    try { localStorage.setItem(settingsKey, JSON.stringify(prefs)); } catch { /* Private browsing */ }
    setReps([]);
    next(drillRound(keys, prefs.shuffle));
    setPhase('solve');
  }

  function grade(rep: Rep) {
    if (!turn) return;
    onRecord({
      item: turn.item,
      durationMs: rep.ms,
      executionMs: rep.ms,
      revealed: rep.revealed,
      result: rep.grade === 'Again' ? 'incorrect' : rep.revealed ? 'assisted' : 'correct',
    });
    const history = [...reps, {...rep, key: turn.item.key}];
    setReps(history);
    if (limit && history.length >= limit) setPhase('summary');
    else next(queue.length ? queue : drillRound(keys, prefs.shuffle, history.map(r => ({...r, slot: r.key}))));
  }

  return (
    <dialog ref={dialog} aria-labelledby="qd-title" className="qd"
      onCancel={onClose} onKeyDown={event => event.stopPropagation()}>
      <header>
        <h2 id="qd-title">{phase === 'summary' ? 'Drill complete' : 'Drill'} · {title ?? itemFor(targetKey(request))?.label ?? id}</h2>
        <button className="qd-close" aria-label="Close drill" onClick={onClose}><X size={19} /></button>
      </header>
      {phase === 'setup' && <>
        {saved && saved.order.every(itemFor) && <button className="qd-link" onClick={() => {
          setSlots(saved.slots);
          setReps(saved.reps);
          setPrefs(readSettings());
          next(saved.order);
          setPhase('solve');
        }}>Resume drill · {saved.reps.length} completed</button>}
        {targets ? <section className="qd-list">
          {targets.map(t => <div key={targetKey(t)} className="qd-between">
            <strong>{itemFor(targetKey(t))?.label ?? t.id}</strong>{t.slot}
          </div>)}
        </section> : <fieldset>
          <legend>Select slots</legend>
          <div className="qd-row">
            {[...SLOTS].reverse().map(slot => (
              <button key={slot} aria-label={slot} aria-pressed={slots.includes(slot)}
                onClick={() => setSlots(slots.includes(slot) ? slots.filter(s => s !== slot) : [...slots, slot])}>
                {slots.includes(slot) && <Check size={14} />}{SLOT_SHORT_LABELS[slot]}
              </button>
            ))}
          </div>
          <div className="qd-row qd-presets">
            <button onClick={() => setSlots([current])}>Current</button>
            <button disabled={!remaining.length} onClick={() => setSlots(remaining)}>Remaining</button>
            <button onClick={() => setSlots(SLOTS)}>All</button>
          </div>
        </fieldset>}
        <fieldset>
          <legend>Repetitions</legend>
          <div className="qd-row">
            {lengths.map(limit => <button key={limit} aria-pressed={limit === prefs.limit}
              aria-label={limit ? String(limit) : 'Unlimited'}
              onClick={() => setPrefs({...prefs, limit})}>{limit || '∞'}</button>)}
          </div>
        </fieldset>
        {limit > prefs.limit && <p>{limit} reps to cover every selection.</p>}
        <div className="qd-options">
          {(['timer', 'shuffle'] as const).map(k => (
            <label key={k}>{k === 'timer' ? 'Timer' : targets ? 'Shuffle order' : 'Shuffle slots'}
              <input type="checkbox" role="switch" checked={prefs[k]}
                onChange={e => setPrefs({...prefs, [k]: e.target.checked})} />
            </label>
          ))}
        </div>
        {status === 'error' ? <button onClick={retry}>Scrambles unavailable · Retry</button> :
          <button className="t-btn-primary" disabled={!slots.length || !available} onClick={start}>
            {!slots.length ? 'Select a slot' : status === 'loading' ? 'Loading scrambles…' :
              available ? 'Start Drill' : 'Slot unavailable'}
          </button>}
      </>}
      {phase === 'solve' && turn && <Solve key={reps.length} turn={turn} timed={prefs.timer}
        progress={limit ? `${reps.length + 1} / ${limit}` : `Rep ${reps.length + 1}`}
        onGrade={grade} onFinish={reps.length ? () => setPhase('summary') : undefined} />}
      {phase === 'summary' && targets && <>
        <Totals reps={reps}/>
        <section className="qd-list">
          {practiced.map(t => {
            const key = targetKey(t);
            const stats = drillStats(reps.filter(r => r.key === key));
            return <div className="qd-between qd-stat" key={key}>
              <strong>{itemFor(key)?.label} · {SLOT_SHORT_LABELS[t.slot]}</strong>
              <span>{stats.successes}/{stats.count} unassisted
                {stats.average !== null && <small className="block t-muted">Avg {formatDurationMs(stats.average)}</small>}
              </span>
              {!learned(state, t) ? <button className="qd-link" onClick={() => onLearn(t)}>Mark learned</button> : <Check size={16}/>}
            </div>;
          })}
        </section>
        <div className="qd-row">
          <button onClick={start}>Drill Again</button>
          <button className="t-btn-primary" onClick={onClose}>Done</button>
        </div>
      </>}
      {phase === 'summary' && !targets && <Summary reps={reps} remaining={remaining} onLearn={slot => onLearn({id, slot})}
        onStart={start} onClose={onClose} />}
    </dialog>
  );
}

function Solve({turn, timed, progress, onGrade, onFinish}: {
  turn: ReturnType<typeof createTurn>;
  timed: boolean;
  progress: string;
  onGrade: (rep: Rep) => void;
  onFinish?: () => void;
}) {
  const [running, setRunning] = useState(false);
  const [ms, setMs] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const {displayMs, setDisplayMs, elapsed, startClock} = useSolveClock();
  useEffect(() => {
    if (!running) return;
    let frame: number;
    const tick = () => {
      setDisplayMs(elapsed());
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [running, elapsed, setDisplayMs]);

  function toggleTimer() {
    if (running) setMs(elapsed());
    else startClock();
    setRunning(!running);
  }

  return <>
    <div className="qd-between"><strong>{turn.item.label} · {turn.item.slot}</strong><span className="t-muted">{progress}</span></div>
    <section className="t-well">
      <h3>Scramble</h3>
      <p>{turn.scramble}</p>
      {revealed ? <><h3>Algorithm</h3><p>{turn.solution}</p></> :
        <button className="qd-link" onClick={() => setRevealed(true)}>Reveal algorithm</button>}
    </section>
    {timed && ms === null ? (
      <button autoFocus className="t-btn-primary qd-clock" onClick={toggleTimer}>
        {running ? 'Stop' : 'Start timer'} <strong>{formatDurationMs(displayMs)}</strong>
      </button>
    ) : <>
      {ms !== null && <strong className="qd-time">{formatDurationMs(ms)}</strong>}
      <div className="qd-row">
        {(['Again', 'Good', 'Easy'] as const).map(grade =>
          <button key={grade} onClick={() => onGrade({grade, slot: turn.item.slot, ms, revealed})}>{grade}</button>)}
      </div>
    </>}
    {onFinish && !running && ms === null &&
      <button className="qd-link" onClick={onFinish}>Finish drill</button>}
  </>;
}

function Summary({reps, remaining, onLearn, onStart, onClose}: {
  reps: Rep[];
  remaining: SlotName[];
  onLearn: (slot: SlotName) => void;
  onStart: () => void;
  onClose: () => void;
}) {
  const {rows, weakest} = slotResults(reps);
  const pending = rows.filter(row => remaining.includes(row.slot));
  const ready = pending.filter(row => row.successes >= 3);
  return <>
    <Totals reps={reps}/>
    <div>
      {rows.map(row => <div key={row.slot} className="qd-between qd-stat">
        <strong>{row.slot}</strong>
        <span>{row.successes}/{row.count} unassisted</span>
        {row.average !== null && <strong>{formatDurationMs(row.average)}</strong>}
      </div>)}
    </div>
    {weakest && <p>Weakest slot · <strong>{weakest}</strong></p>}
    {ready.length > 0 && <p className="t-muted">Three or more unassisted solves on {ready.map(r => SLOT_SHORT_LABELS[r.slot]).join(', ')}. Ready to mark learned?</p>}
    {pending.length > 0 && <button className="t-btn-accent-soft" onClick={() => pending.forEach(row => onLearn(row.slot))}>
      Mark practiced slots learned
    </button>}
    <div className="qd-row">
      <button onClick={onStart}>Drill Again</button>
      <button className="t-btn-primary" onClick={onClose}>Done</button>
    </div>
  </>;
}

function Totals({reps}: {reps: Rep[]}) {
  const {average, best, successes} = drillStats(reps);
  return (
    <div className="qd-row t-well">
      <div><h3>Solves</h3><strong>{reps.length}</strong></div>
      {average !== null ? <>
        <div><h3>Average</h3><strong>{formatDurationMs(average)}</strong></div>
        <div><h3>Best</h3><strong>{formatDurationMs(best)}</strong></div>
      </> : <div><h3>Unassisted</h3><strong>{successes}</strong></div>}
    </div>
  );
}
