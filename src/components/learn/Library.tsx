import {useTraining} from '../../training/Training';
import {useEffect, useRef, useState} from 'react';
import {BookOpen, Check, ChevronRight, FolderOpen, Eye, EyeOff, Star} from 'lucide-react';
import {SLOTS} from '../../data/slots';
import {getTargetSolveSlotCached} from '../../domain/algorithmArchive';
import {learned, targetKey, type DrillRequest} from '../../domain/dashboard';
import {SLOT_SHORT_LABELS} from '../../domain/learnProgress';
import type {AdvancedF2LCase, AppState, F2LCase, LearnStatus, SlotName} from '../../types';
import {CaseThumbnail} from '../CaseThumbnail';

type Id = number | string;
export interface LibraryActions {
  navigate: (tab: 'library' | 'advanced' | 'guide') => void;
  drill: (request: DrillRequest) => void;
  favorite: (key: string) => void;
  toggleRecognition: () => void;
}
export const favoriteKey = (id: Id) => typeof id === 'number' ? 'core:' + id : 'adv:' + id;

export function useLibrary(state: AppState, actions: LibraryActions, advanced: boolean, slot: SlotName) {
  const {open}=useTraining();
  const [selected, select] = useState<Id[] | null>(null);
  const [stars, setStars] = useState(false);
  function toggle(id: Id) {
    select(prev => prev?.includes(id) ? prev.filter(x => x !== id) : [...(prev ?? []), id]);
  }
  function start() {
    const targets = selected?.map(id => ({id, slot}));
    if (!targets?.length) return;
    actions.drill({...targets[0], targets, title: 'Custom drill'});
    select(null);
  }
  const count = (map: Record<string, LearnStatus>) => Object.values(map).filter(v => v === 'Learned').length;
  const header = <>
    {!selected && <div className="lib-heading t-canvas-title">
      <h1 className="ll-h1 mr-auto">Cases</h1>
      <button aria-label="Notation Guide" title="Notation Guide" onClick={() => actions.navigate('guide')}><BookOpen/></button>
      <button title="Recognition mode" aria-label="Recognition mode" aria-pressed={!!state.recognitionMode}
        onClick={actions.toggleRecognition}>{state.recognitionMode ? <EyeOff/> : <Eye/>}</button>
      <button aria-label="Favourites" title="Favourites" aria-pressed={stars} onClick={() => setStars(!stars)}><Star/></button>
      <button onClick={() => select([])}>Select</button>
    </div>}
    {selected ? <div className="lib-tabs lib-pick t-text">
      <button onClick={() => select(null)}>Cancel</button>
      <button className="t-btn-primary" disabled={!selected.length} onClick={start}>
        Drill {selected.length} · {SLOT_SHORT_LABELS[slot]}</button>
    </div> : <div className="lib-tabs t-text">
      <button aria-label="Standard F2L" aria-pressed={!advanced} onClick={() => advanced && actions.navigate('library')}>
        Standard <small>{count(state.learnStatus)}/41</small></button>
      <button aria-label="Advanced F2L" aria-pressed={advanced} onClick={() => !advanced && actions.navigate('advanced')}>
        Advanced <small>{count(state.advancedLearnStatus)}/54</small></button>
    </div>}
    <button className="flow-link lib-collections" onClick={()=>open({name:'Collections',keys:selected?.map(id=>targetKey({id,slot}))})}>
      <FolderOpen size={17} />{selected?.length?'Add selection to collection':'Collections & smart lists'}<ChevronRight size={16} /></button>
    {state.recognitionMode && <button className="text-xs t-accent" onClick={actions.toggleRecognition}>
      Recognition mode · Show algorithms</button>}
  </>;
  return {header, stars, setStars, card: {selected, toggle, favorite: actions.favorite}};
}

export function LibraryCard({caseInfo, state, slot, compact, status, open, selected, toggle, favorite}: {
  caseInfo: F2LCase | AdvancedF2LCase;
  state: AppState;
  slot: SlotName;
  compact: boolean;
  status: LearnStatus;
  open: () => void;
} & ReturnType<typeof useLibrary>['card']) {
  const id = 'case' in caseInfo ? caseInfo.case : caseInfo.id;
  const name = 'case' in caseInfo ? 'F2L-' + id : caseInfo.name;
  const {setup, algorithm} = caseInfo.slots[slot];
  const alg = state.preferred[targetKey({id, slot})] || algorithm;
  const key = favoriteKey(id);
  const starred = !!state.favoriteCases?.includes(key);
  const card = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setVisible(true);
        observer.disconnect();
      }
    }, {rootMargin: '200px'});
    observer.observe(card.current!);
    return () => observer.disconnect();
  }, []);
  const timer = useRef<number | undefined>(undefined);
  const held = useRef(false);
  const cancel = () => window.clearTimeout(timer.current);
  useEffect(() => cancel, []);
  const done = SLOTS.filter(s => learned(state, {id, slot: s}));
  return <div ref={card} className="lib-card t-text" data-selected={selected?.includes(id)} data-learn-status={status}>
    <button className="lib-open group" aria-pressed={selected ? selected.includes(id) : undefined}
      onPointerDown={e => {
        cancel();
        held.current = false;
        if (selected || e.button !== 0) return;
        timer.current = window.setTimeout(() => {held.current = true; toggle(id);}, 480);
      }}
      onContextMenu={e => e.preventDefault()} onPointerCancel={cancel} onPointerUp={cancel} onPointerLeave={cancel}
      onClick={e => {
        if (!held.current || !e.detail) selected ? toggle(id) : open();
        held.current = false;
      }}>
      <strong>{name}{state.practice.mastered[targetKey({id,slot})]?' ★':''}</strong>
      {visible ? <CaseThumbnail caseNo={typeof id === 'number' ? id : 'adv-' + id} label={name} setup={setup}
        focusSlots={typeof id === 'string' ? getTargetSolveSlotCached(setup, slot, alg) : undefined}
        crossColor={state.crossColor} maskingMode={state.maskingMode} slot={slot}
        className="lib-cube transition-transform group-hover:scale-105"/> : <div className="lib-cube"/>}
      <span className="flex items-center gap-2 justify-between">
        {!compact && !state.recognitionMode && <span className="truncate font-mono text-xs font-bold">{alg}</span>}
        <span role="img" className="lib-map" aria-label={done.length+'/4 learned '+done.join(', ')}>
          {[...SLOTS].reverse().map(s => <i key={s} title={s} data-master={!!state.practice.mastered[targetKey({id,slot:s})]} data-done={done.includes(s)}/>)}
        </span>
      </span>
    </button>
    {selected ? <span className="lib-star pointer-events-none">{selected.includes(id) && <Check size={17}/>}</span> :
      <button className="lib-star" aria-label={'Favourite '+name} aria-pressed={starred}
        onClick={() => favorite(key)}><Star size={16} fill={starred ? 'currentColor' : 'none'}/></button>}
  </div>;
}
