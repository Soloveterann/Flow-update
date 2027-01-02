import {useState, type TouchEvent} from 'react';
import {chunkMoveTriggers, countMoves, tokenizeMoves, verifyF2LStatus, isValidNotation} from '../domain/cube';
import {mirror} from './pairs';
import {useTraining} from './Training';
import {prefs, seconds, summary, trials} from './model';

export function swipeCases(previous: () => void, next: () => void) {
  let start: {x: number; y: number} | undefined;
  return {
    onTouchStart(e: TouchEvent) {
      start = undefined;
      if (
        e.touches.length !== 1 ||
        (e.target as HTMLElement).closest(
          'canvas,button,input,select,textarea,a,[role=slider],.t-stage,.cd-stage-height,.cd-alg-list-scroll,.flow-stack',
        )
      )
        return;
      start = {x: e.touches[0].clientX, y: e.touches[0].clientY};
    },
    onTouchEnd(e: TouchEvent) {
      if (!start || e.touches.length) return;
      const dx = e.changedTouches[0].clientX - start.x,
        dy = e.changedTouches[0].clientY - start.y;
      start = undefined;
      if (Math.abs(dx) > 70 && Math.abs(dy) < 32) (dx < 0 ? next : previous)();
    },
  };
}
function Breakdown({alg, setup}: {alg: string; setup: string}) {
  const moves = tokenizeMoves(alg),
    n = countMoves(moves),
    rot = moves.filter((m) => /^[xyz]/.test(m)).length;
  const score = n + 2 * rot;
  return (
    <div className="flow-block">
      <h3>
        {score <= 5 ? 'Short' : score < 10 ? 'Moderate' : 'Long'} · {n} moves · {rot} rotations
      </h3>
      <small>
        {verifyF2LStatus(setup, alg)} · {score} effort points
      </small>
      {chunkMoveTriggers(moves).map((c, i) => (
        <p key={i} className="my-1">
          <code
            style={{
              color:
                c.kind === 'sexy' || c.kind === 'sledge'
                  ? 'var(--t-accent-text)'
                  : c.kind === 'setup'
                    ? 'var(--t-text-muted)'
                    : 'var(--t-text)',
            }}
          >
            {c.moves.join(' ')}
          </code>
          <small>
            {i + 1} · {c.label}
          </small>
        </p>
      ))}
    </div>
  );
}
export function Study({
  slotKey,
  alg,
  algs,
  setup,
  jump,
}: {
  slotKey: string;
  alg: string;
  algs: string[];
  setup: string;
  jump: (n: number) => void;
}) {
  const {state, set, open} = useTraining();
  const choices = [...new Set(algs)].filter((a) => a && a !== alg);
  const [compare, pick] = useState('');
  const [step, go] = useState(0);
  const moves = tokenizeMoves(alg),
    move = moves[step];
  const stats = summary(trials(state).filter((r) => r.key === slotKey));
  const mirrored = mirror(alg),
    other = mirror(setup);
  const master = state.practice.mastered[slotKey],
    streak = state.practice.streaks[slotKey] ?? 0;
  const hints: Record<string, string> = {
    U: 'Right index flick on the upper layer.',
    "U'": 'Left index flick on the upper layer.',
    U2: 'Try a double flick with index and middle fingers.',
    R: 'Right wrist quarter turn clockwise facing R.',
    "R'": 'Reverse the right wrist turn.',
    L: 'Left wrist quarter turn clockwise facing L.',
    "L'": 'Reverse the left wrist turn.',
  };
  return (
    <details className="flow-stack t-card p-3 text-sm">
      <summary>Study & notes · {master ? '★ Mastered' : streak + '/' + prefs(state).count + ' to mastery'}</summary>
      <div className="flow-stack">
        <div className="flow-row">
          <span>
            PB {seconds(stats.best)} · Execution {seconds(stats.execution)} · {stats.accuracy}
          </span>
          <button className="flow-link" onClick={() => open({name: 'Goals & controls'})}>
            Targets
          </button>
        </div>
        <h3>Finger tricks · tap a move to preview</h3>
        <div className="flow-toolbar">
          {moves.map((m, i) => (
            <button
              key={i}
              className={'flow-link ' + (step === i ? 'main' : '')}
              onClick={() => {
                go(i);
                jump(i + 1);
              }}
            >
              {m}
            </button>
          ))}
        </div>
        <p>
          {move} · {hints[move] ?? 'Grip depends on the surrounding moves. Use the slow preview.'}
        </p>
        <details>
          <summary>Compare & break down</summary>
          {choices.length > 0 && (
            <select className="w-full" aria-label="Compare algorithm" onChange={(e) => pick(e.target.value)}>
              {choices.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          )}
          <small>
            Effort estimate · move count plus two points per rotation. Lower is shorter. Check the grip in practice.
          </small>
          <div className="flow-grid mt-2">
            <Breakdown alg={alg} setup={setup} />
            {!!choices.length && <Breakdown alg={choices.includes(compare) ? compare : choices[0]} setup={setup} />}
          </div>
        </details>
        {mirrored && other && isValidNotation(mirrored) && verifyF2LStatus(other, mirrored) !== 'invalid' && (
          <details open={state.training?.left || undefined}>
            <summary>Left/right mirror</summary>
            <small>Mirrored setup</small>
            <code>{other}</code>
            <small>Solution · {verifyF2LStatus(other, mirrored)}</small>
            <code>{mirrored}</code>
          </details>
        )}
        <textarea
          aria-label="Personal slot notes"
          placeholder="Grip, recognition cues, reminders…"
          rows={3}
          maxLength={2000}
          value={state.notes?.[slotKey] ?? ''}
          onChange={(e) => {
            const value = e.target.value;
            set((s) => ({...s, notes: {...s.notes, [slotKey]: value}}));
          }}
        />
      </div>
    </details>
  );
}
