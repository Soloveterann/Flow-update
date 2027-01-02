import {useState} from 'react';
import {collection, prefs, rotationless, saveFile, type Collection, type Ranked} from './model';
import {useTraining} from './Training';
export default function Collections({
  list,
  keys = [],
  start,
}: {
  list: Ranked[];
  keys?: string[];
  start: (keys: string[], name: string) => void;
}) {
  const {state, set} = useTraining();
  const [draft, edit] = useState<Collection>({name: '', keys}),
    [index, select] = useState(-1),
    [q, search] = useState(''),
    [error, warn] = useState('');
  const saved = state.collections ?? [];
  const labels = new Map(list.map((r) => [r.key, r.item.label + ' · ' + r.item.slot]));
  const update = (collections: Collection[]) => {
    set((s) => ({...s, collections}));
    select(-1);
    edit({name: '', keys: []});
    warn('');
  };
  const count = prefs(state).count;
  const smart: Record<string, () => Ranked[]> = {
    Favourites: () =>
      list.filter((r) =>
        state.favoriteCases?.includes((r.item.kind === 'advanced' ? 'adv:' : 'core:') + r.item.caseId),
      ),
    Mastered: () => list.filter((r) => state.practice.mastered[r.key]),
    'Almost mastered': () => list.filter((r) => r.streak >= count - 1 && !state.practice.mastered[r.key]),
    'One slot remaining': () =>
      list.filter(
        (r) =>
          !r.known &&
          list.filter((v) => v.known && v.item.kind === r.item.kind && v.item.caseId === r.item.caseId).length === 3,
      ),
    Slowest: () =>
      list
        .filter((r) => r.stat.execution)
        .sort((a, b) => b.stat.execution! - a.stat.execution!)
        .slice(0, 10),
    'Frequently missed': () => list.filter((r) => r.missed >= 2),
    'Due for review': () => list.filter((r) => r.due),
    'Recently practised': () =>
      list
        .filter((r) => r.last)
        .sort((a, b) => b.last!.at.localeCompare(a.last!.at))
        .slice(0, 20),
    'Recently viewed': () =>
      (state.recentCases ?? []).flatMap((c) =>
        list.filter((r) => r.item.kind === c.kind && r.item.caseId === c.id && r.item.slot === c.slot),
      ),
    'Never practised': () =>
      list.filter(
        (r) => !r.last && !state.advancedReviews?.[r.key] && !state.practice.mastered[r.key] && !state.srs[r.key],
      ),
    Rotationless: () => list.filter((r) => rotationless(r.item, state)),
  };
  function load(c: Collection, i: number) {
    edit({...c, keys: [...new Set([...c.keys, ...keys])]});
    select(i);
    warn('');
  }
  return (
    <>
      <h3>
        {index < 0 ? 'New collection' : 'Edit collection'} · {draft.keys.length} slots
      </h3>
      <input
        placeholder="Collection name"
        maxLength={60}
        value={draft.name}
        onChange={(e) => edit({...draft, name: e.target.value})}
      />
      <input placeholder="Find a case or slot" value={q} onChange={(e) => search(e.target.value)} />
      <div className="flow-table">
        {[...labels]
          .filter(([, v]) => v.toLowerCase().includes(q.toLowerCase()))
          .map(([key, label]) => (
            <label key={key}>
              {label}
              <input
                type="checkbox"
                checked={draft.keys.includes(key)}
                onChange={(e) =>
                  edit({...draft, keys: e.target.checked ? [...draft.keys, key] : draft.keys.filter((k) => k !== key)})
                }
              />
            </label>
          ))}
      </div>
      <small>
        Slots run in selection order when Shuffle is off. Choose Edit to add the current selection to an existing
        collection.
      </small>
      <div className="flow-row">
        <button
          disabled={!draft.keys.length || !draft.name.trim()}
          className="main"
          onClick={() => update(index < 0 ? [...saved, draft] : saved.map((v, i) => (i === index ? draft : v)))}
        >
          Save collection
        </button>
        <button onClick={() => load({name: '', keys: []}, -1)}>New</button>
        <button disabled={!draft.keys.length} onClick={() => start(draft.keys, draft.name || 'Selection')}>
          Drill selection
        </button>
      </div>
      {saved.map((c, i) => (
        <div className="flow-block" key={i}>
          <h3>{c.name}</h3>
          <small>
            {c.keys.filter((k) => list.find((r) => r.key === k)?.known).length}/{c.keys.length} learned
          </small>
          <div className="flow-row">
            <button onClick={() => start(c.keys, c.name)}>Drill</button>
            <button onClick={() => load(c, i)}>Edit</button>
            <button onClick={() => saveFile('collection.json', JSON.stringify(c))}>Export</button>
            <button onClick={() => confirm('Delete ' + c.name + '?') && update(saved.filter((_, j) => j !== i))}>
              Delete
            </button>
          </div>
        </div>
      ))}
      <label>
        Import JSON
        <input
          type="file"
          accept=".json"
          className="w-1/2"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            try {
              if (file.size > 50000) throw Error();
              const c = JSON.parse(await file.text());
              if (!collection(c) || !c.keys.length || c.keys.some((k) => !labels.has(k))) throw Error();
              update([...saved, {name: c.name, keys: [...new Set(c.keys)]}]);
            } catch {
              warn('Invalid collection or unknown slot.');
            }
          }}
        />
      </label>
      <h3>Smart lists</h3>
      <div className="flow-grid">
        {Object.entries(smart).map(([name, fn]) => (
          <button
            key={name}
            onClick={() => {
              const matches = fn();
              if (!matches.length) {
                warn('No matches for ' + name);
                return;
              }
              load({name, keys: matches.map((r) => r.key)}, -1);
              document.querySelector('dialog.flow-sheet')?.scrollTo(0, 0);
            }}
          >
            {name}
          </button>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
