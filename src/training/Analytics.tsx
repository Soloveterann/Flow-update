import HeatMap from './HeatMap';
import {useState} from 'react';
import {SLOTS} from '../data/slots';
import {computeStreak, dayKey} from '../domain/activity';
import {execution, group, saveFile, seconds, summary, trials, type Trial, type Ranked} from './model';
import {useTraining} from './Training';

export function Totals({rows}: {rows: Trial[]}) {
  const stats = summary(rows);
  return (
    <div className="flow-grid flow-tiles">
      {Object.entries({
        Attempts: stats.total,
        Unassisted: stats.accuracy,
        Average: seconds(stats.mean),
        Best: seconds(stats.best),
        Recognition: seconds(stats.recognition),
        Execution: seconds(stats.execution),
        'Timed practice': seconds(rows.reduce((n, r) => n + (r.durationMs || 0), 0) || null),
        'Spread (SD)': seconds(stats.spread),
      }).map(([k, v]) => (
        <div key={k}>
          <small>{k}</small>
          <strong>{v}</strong>
        </div>
      ))}
    </div>
  );
}
export function downloadCsv(rows: Trial[]) {
  const data = rows.map((r) => [
    r.at,
    r.key,
    r.result,
    r.durationMs,
    r.recognitionMs,
    r.executionMs,
    r.revealed ? 'yes' : 'no',
    'self-reported',
  ]);
  saveFile(
    'flow-attempts.csv',
    [
      'date,slot,result,total_ms,recognition_ms,execution_ms,revealed,source',
      ...data.map((a) => a.map((v) => '"' + String(v ?? '').replace(/"/g, '""') + '"').join(',')),
    ].join('\r\n'),
    'text/csv',
  );
}
export default function Analytics({list, start}: {list: Ranked[]; start: (keys: string[], name: string) => void}) {
  const {state} = useTraining();
  const [range, setRange] = useState(0),
    [scope, setScope] = useState('all');
  const [find, search] = useState('');
  const now = new Date(),
    startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - range + 1);
  const items = list.filter((r) => scope === 'all' || r.item.kind === scope);
  const allowed = new Set(items.map((r) => r.key));
  const rows = trials(state).filter((r) => allowed.has(r.key) && (!range || new Date(r.at) >= startDate));
  const days = new Map<string, number>();
  for (const r of rows) {
    const k = dayKey(new Date(r.at));
    days.set(k, (days.get(k) ?? 0) + 1);
  }
  const streak = computeStreak(days);
  const byKey = group(rows);
  const ranked = items.map((r) => ({...r, stat: summary(byKey.get(r.key) ?? [])}));
  const speed = ranked.filter((r) => r.stat.mean).sort((a, b) => a.stat.mean! - b.stat.mean!);
  const missed = ranked
    .filter((r) => r.stat.total > 0)
    .sort((a, b) => b.stat.total - b.stat.timesOk - (a.stat.total - a.stat.timesOk));
  const name = (r?: Ranked) => (r ? r.item.label + ' · ' + r.item.slot : '—');
  const startMs = range ? +startDate : Date.parse(rows[0]?.at ?? '');
  const span = Math.max(1, Math.ceil((+now - startMs) / 86400000));
  const buckets = Array.from({length: Math.min(7, span)}, (_, i) => {
    const from = startMs + (i * span * 86400000) / Math.min(7, span),
      end = from + (span * 86400000) / Math.min(7, span);
    return {from, stat: summary(rows.filter((r) => Date.parse(r.at) >= from && Date.parse(r.at) < end))};
  });
  const whole = (master: boolean) =>
    new Set(
      items
        .map((r) => r.key.split('|')[0])
        .filter((id) =>
          SLOTS.every((slot) =>
            master ? state.practice.mastered[id + '|' + slot] : items.some((r) => r.key === id + '|' + slot && r.known),
          ),
        ),
    ).size;
  return (
    <>
      <div className="flow-row">
        <select aria-label="Library" value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="all">Both libraries</option>
          <option value="core">Standard</option>
          <option value="advanced">Advanced</option>
        </select>
        <select aria-label="Period" value={range} onChange={(e) => setRange(+e.target.value)}>
          {[7, 30, 90, 0].map((n) => (
            <option key={n} value={n}>
              {n ? n + ' days' : 'All time'}
            </option>
          ))}
        </select>
      </div>
      <p>
        Current progress · {whole(false)} cases learned · {whole(true)} mastered
      </p>
      <HeatMap items={ranked} rows={rows} days={days} range={range} start={start} />
      <Totals rows={rows} />
      <small>
        Streak in this period · {streak.current} days now · {streak.best} best. Times use successful unassisted solves.
        Unsplit timers count as execution.
      </small>
      {!rows.length ? (
        <p>
          Finish and grade a timed solve to see trends. Earlier Advanced attempts without detailed history are excluded.
        </p>
      ) : (
        <>
          <h3>Average time · oldest to newest</h3>
          <div className="flow-week">
            {buckets.map((b) => (
              <div key={b.from} style={{alignSelf: 'end'}}>
                <small>{b.stat.mean ? (b.stat.mean / 1000).toFixed(1) + 's' : '—'}</small>
                <div
                  style={{
                    borderRadius: 6,
                    background: 'var(--t-accent)',
                    height: (65 * (b.stat.mean ?? 0)) / Math.max(...buckets.map((x) => x.stat.mean ?? 0), 1),
                  }}
                />
                <small>{new Date(b.from).toLocaleDateString(undefined, {month: 'numeric', day: 'numeric'})}</small>
              </div>
            ))}
          </div>
          <div className="flow-block">
            Fastest · {name(speed[0])} {seconds(speed[0]?.stat.mean)}
            <br />
            Slowest · {name(speed.at(-1))} {seconds(speed.at(-1)?.stat.mean)}
            {missed[0]?.stat.total > missed[0]?.stat.timesOk && <p>Most missed or assisted · {name(missed[0])}</p>}
          </div>
        </>
      )}
      <details>
        <summary>Individual slots & best times</summary>
        <input placeholder="Find case or slot" value={find} onChange={(e) => search(e.target.value)} />
        <div className="flow-table">
          {ranked
            .filter((r) => name(r).toLowerCase().includes(find.toLowerCase()))
            .map((r) => {
              let best = Infinity;
              const records = (byKey.get(r.key) ?? []).filter((t) => {
                if (
                  t.result === 'correct' &&
                  !t.revealed &&
                  execution(t) != null &&
                  t.durationMs &&
                  t.durationMs < best
                ) {
                  best = t.durationMs;
                  return true;
                }
                return false;
              });
              return (
                <details key={r.key}>
                  <summary>
                    {name(r)} · {r.stat.accuracy} · PB {seconds(r.stat.best)}
                  </summary>
                  <Totals rows={byKey.get(r.key) ?? []} />
                  {records.map((t, i) => (
                    <p key={i}>
                      {dayKey(new Date(t.at))} · {seconds(t.durationMs)}
                    </p>
                  ))}
                  <button onClick={() => start([r.key], name(r))}>Train this slot</button>
                </details>
              );
            })}
        </div>
      </details>
      <button onClick={() => downloadCsv(rows)}>Export filtered CSV</button>
    </>
  );
}
