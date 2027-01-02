import {useState} from 'react';
import {ChevronLeft, ChevronRight} from 'lucide-react';
import {SLOTS} from '../data/slots';
import {dayKey} from '../domain/activity';
import {SLOT_SHORT_LABELS} from '../domain/learnProgress';
import {useTraining} from './Training';
import {prefs, summary, type Ranked, type Trial} from './model';
import {activityWindow, levels, measure, metrics, weakest, type Metric} from './heat';
import './heat.css';

const positions = [...SLOTS].reverse();
type Props = {
  items: Ranked[];
  rows: Trial[];
  days: Map<string, number>;
  range: number;
  start: (keys: string[], name: string) => void;
};

function Activity({days, range}: Pick<Props, 'days' | 'range'>) {
  const [page, setPage] = useState(0);
  const [picked, pick] = useState('');
  const now = new Date();
  const cells = activityWindow(now, page, range);
  const dates = cells.filter((d): d is Date => !!d);
  const first = dates[0],
    last = dates.at(-1)!;
  const earlier = Array.from(days.keys()).some((k) => k < dayKey(first));
  const label = (d: Date) => d.toLocaleDateString(undefined, {month: 'short', day: 'numeric', year: 'numeric'});
  const info = (d: Date, n: number) => label(d) + ' · ' + n + (n === 1 ? ' attempt' : ' attempts');
  const change = (n: number) => {
    setPage(n);
    pick('');
  };
  return (
    <>
      <div className="flow-row">
        <button aria-label="Earlier weeks" disabled={!earlier} onClick={() => change(page + 1)}>
          <ChevronLeft size={15} />
        </button>
        <strong>
          {label(first)} – {label(last)}
        </strong>
        <button aria-label="Later weeks" disabled={!page} onClick={() => change(page - 1)}>
          <ChevronRight size={15} />
        </button>
      </div>
      <div
        className="hm-days"
        style={{
          gridTemplateColumns:
            '28px repeat(' + Math.ceil((cells.length - cells.indexOf(first)) / 7) + ',minmax(0,1fr))',
        }}
      >
        {['Mon', '', 'Wed', '', 'Fri', '', 'Sun'].map((s, i) => (
          <span key={i}>{s}</span>
        ))}
        {cells.slice(Math.floor(cells.indexOf(first) / 7) * 7).map((d, i) => {
          if (!d) return <span key={i} />;
          const count = days.get(dayKey(d)) ?? 0;
          const title = info(d, count);
          return (
            <button
              key={i}
              title={title}
              aria-label={title}
              aria-pressed={title === picked}
              data-count={count >= 20 ? 4 : count >= 10 ? 3 : count >= 5 ? 2 : count ? 1 : 0}
              onClick={() => pick(title)}
            />
          );
        })}
      </div>
      <div className="hm-legend">
        {['0', '1–4', '5–9', '10–19', '20+'].map((n, i) => (
          <span key={i}>
            <i data-count={i} />
            {n}
          </span>
        ))}
      </div>
      <small role="status">{picked || 'Select a day to see its graded attempts.'}</small>
    </>
  );
}

export default function HeatMap({items, rows, days, range, start}: Props) {
  const {state} = useTraining();
  const goals = prefs(state);
  const [view, show] = useState('Slots');
  const [metric, choose] = useState<Metric>('Accuracy');
  const [query, search] = useState('');
  const mastered = (r: Ranked) => Number(!!state.practice.mastered[r.key]);
  const entries = items.map((r) => ({...r, heat: measure(metric, r.stat, goals, mastered(r), 1, !!r.last)}));
  const filtered =
    view === 'Cases' ? entries.filter((r) => r.item.label.toLowerCase().includes(query.trim().toLowerCase())) : entries;
  const weak = weakest(filtered);
  const cases = new Map<string, typeof entries>();
  for (const entry of filtered) {
    const id = entry.item.label;
    if (!cases.has(id)) cases.set(id, []);
    cases.get(id)!.push(entry);
  }
  const matches = Array.from(cases).sort(([a], [b]) =>
    a.startsWith('A') !== b.startsWith('A')
      ? Number(a.startsWith('A')) - Number(b.startsWith('A'))
      : a.localeCompare(b, undefined, {numeric: true}),
  );
  const hint =
    metric === 'Accuracy'
      ? 'Strong at 90% unassisted. Developing from 70%.'
      : metric === 'Mastery'
        ? 'Current stars across all dates. Green means every slot in the group is mastered.'
        : 'Green meets your ' +
          (metric === 'Execution' ? goals.execution : goals.recognition) +
          's target. Yellow is up to 50% slower.';
  return (
    <section className="hm" aria-label="Heat map">
      <div className="flow-row">
        <h3>Heat map</h3>
        {view !== 'Activity' && (
          <select aria-label="Heatmap metric" value={metric} onChange={(e) => choose(e.target.value as Metric)}>
            {metrics.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        )}
      </div>
      <div className="hm-switch">
        {['Slots', 'Cases', 'Activity'].map((v) => (
          <button key={v} aria-pressed={view === v} onClick={() => show(v)}>
            {v}
          </button>
        ))}
      </div>
      {view === 'Activity' ? (
        <Activity key={range + '/' + items.length} range={range} days={days} />
      ) : (
        <>
          <div className="hm-legend">
            {levels.map((l, i) => (
              <span key={l}>
                <i data-level={i} />
                {l}
              </span>
            ))}
          </div>
          {view === 'Slots' ? (
            <div className="hm-slots">
              {positions.map((slot) => {
                const group = items.filter((r) => r.item.slot === slot);
                const stat = summary(rows.filter((r) => r.key.endsWith('|' + slot)));
                const heat = measure(
                  metric,
                  stat,
                  goals,
                  group.reduce((sum, r) => sum + mastered(r), 0),
                  group.length,
                  group.some((r) => r.last),
                );
                return (
                  <button
                    key={slot}
                    data-level={heat.level}
                    onClick={() =>
                      start(
                        group.slice(0, 10).map((r) => r.key),
                        slot,
                      )
                    }
                  >
                    <span>{slot}</span>
                    <strong>{heat.value}</strong>
                    <small>{levels[heat.level]}</small>
                  </button>
                );
              })}
            </div>
          ) : (
            <>
              <input
                type="search"
                aria-label="Search heat map cases"
                placeholder={'Search ' + items.length / 4 + ' cases'}
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              <div className="hm-cases" key={query + '/' + items.length}>
                <div className="hm-row">
                  <span>Case</span>
                  {positions.map((slot) => (
                    <abbr key={slot} title={slot}>
                      {SLOT_SHORT_LABELS[slot]}
                    </abbr>
                  ))}
                </div>
                {matches.map(([name, group]) => (
                  <div className="hm-row" key={name}>
                    <b>{name}</b>
                    {positions.map((slot) => {
                      const r = group.find((r) => r.item.slot === slot)!;
                      const label = [name, slot, r.heat.value, levels[r.heat.level]].join(' · ');
                      return (
                        <button
                          key={slot}
                          aria-label={label}
                          title={label}
                          data-level={r.heat.level}
                          onClick={() => start([r.key], name + ' · ' + slot)}
                        >
                          {r.heat.value}
                        </button>
                      );
                    })}
                  </div>
                ))}
                {!matches.length && <small>No matching cases</small>}
              </div>
            </>
          )}
          <small>
            {hint} {view === 'Slots' ? 'Tap a slot for ten priority cases.' : 'Tap a cell to drill that case and slot.'}
          </small>
          <button className="main" disabled={!weak.length} onClick={() => start(weak, 'Weakest slots')}>
            Drill weakest slots{weak.length ? ' · ' + weak.length : ''}
          </button>
          {!weak.length && !!filtered.length && (
            <small>
              {filtered.some((r) => r.heat.score !== null)
                ? 'All measured slots are strong.'
                : 'Record attempts for this metric to build a drill.'}
            </small>
          )}
        </>
      )}
    </section>
  );
}
