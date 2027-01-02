import {lazy,Suspense,useState} from 'react';
import {isSoftwareGl} from '../components/three/cubeModel';
import {Link} from '../training/Training';
import {ArrowRight, ChartNoAxesColumn, Dumbbell, Check, CalendarDays, Layers, Rotate3d, ChevronRight, Flame, Play, Target as Aim, Zap} from 'lucide-react';
import {CaseThumbnail} from '../components/CaseThumbnail';
const HeroOrbitCube=lazy(()=>import('../components/home/HeroOrbitCube').then(m=>({default:m.HeroOrbitCube})));
import {F2L_CASES} from '../data/cases';
import {dayKey, buildHeatmap, combinedCountsByDay, getTodayActivity} from '../domain/activity';
import {dashboard, targetKey, type DrillRequest, type Target} from '../domain/dashboard';
import {SLOT_SHORT_LABELS} from '../domain/learnProgress';
import {useAlgorithmArchive} from '../hooks/useAlgorithmArchive';
import type {AppState, SlotName} from '../types';

interface HomePageProps {
  state: AppState;
  onOpenCase: (caseNo: number, slot: SlotName) => void;
  onOpenAdvancedCase: (caseId: string, slot: SlotName) => void;
  onOpenCasesWithStatus: (status: 'all') => void;
  onOpenAdvancedList: () => void;
  onDrill: (request: DrillRequest) => void;
  onOpenPractice: () => void;
}

export function HomePage({state, onOpenCase, onOpenAdvancedCase, onOpenCasesWithStatus,
  onOpenAdvancedList, onDrill, onOpenPractice}: HomePageProps) {
  const [interactive,activate]=useState(false);
  const {archive, status, retry} = useAlgorithmArchive(true);
  const needsArchive = state.recentCases?.[0]?.kind === 'advanced' ||
    Object.values(state.advancedLearnSlots ?? {}).some(Boolean) ||
    Object.values(state.learnStatus).filter(s => s === 'Learned').length === F2L_CASES.length;
  if (needsArchive && status === 'loading') {
    return <div className="t-well min-h-64 grid place-items-center t-muted" role="status">Loading your cases…</div>;
  }
  const {info, slot, almost, review, recent, complete, prioritizeReview, continuing} = dashboard(state, archive?.advancedCases ?? []);
  const today = getTodayActivity(state.history, state.drillRepsByDay, state.dailyGoal);
  const week = buildHeatmap(combinedCountsByDay(state.history, state.drillRepsByDay), 1)[0];
  const now = new Date();
  const hour = now.getHours();
  const open = (id: number | string, s: SlotName) => typeof id === 'number' ? onOpenCase(id, s) : onOpenAdvancedCase(id, s);
  const mix = (title: string, targets: Target[]) => onDrill({...targets[0], targets, title});
  const tracks = [
    {name: 'Standard', total: F2L_CASES.length, slots: state.learnSlots, status: state.learnStatus,
      action: () => onOpenCasesWithStatus('all')},
    {name: 'Advanced', total: archive?.advancedCases.length ?? 54, slots: state.advancedLearnSlots,
      status: state.advancedLearnStatus, action: onOpenAdvancedList},
  ];
  const preview=<CaseThumbnail caseNo={info.id} label={info.name+" Rubik's cube"} slot={slot}
    setup={info.slots[slot].setup} crossColor={state.crossColor} maskingMode={state.maskingMode} className="w-full aspect-square"/>;
  return <div className="dashboard t-canvas-title" role="region" aria-label="Home overview">
    <header className="flex items-center justify-between">
      <div>
        <div className="dash-date t-canvas-muted">{now.toLocaleDateString(undefined, {weekday:'long', month:'long', day:'numeric'})}</div>
        <h1 className="ll-h1">Good {hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}!</h1>
      </div>
      {today.streak.current > 0 && <strong className="dash-streak">
        <Flame size={17} className="text-orange-400"/>{today.streak.current} {today.streak.current === 1 ? 'day' : 'days'} in a row</strong>}
    </header>
    <div className="dash-columns">
      <section className="dash-hero" aria-label="Next Up">
        <div className="dash-hero-body flex items-center flex-1">
          <div className="dash-hero-copy w-1/2 min-w-0">
            <div className="dash-kicker">{complete ? 'Speed review' : prioritizeReview ? 'Smart review' : continuing ? 'Continue learning' : 'Up next'}</div>
            <h2>{info.name}</h2>
            <p className="dash-hero-group">{info.group}</p>
            <p className="dash-hero-meta dash-hero-slot">
              <span>{slot}</span>
              <ChevronRight size={13} aria-hidden="true" className="dash-hero-chev" />
            </p>
            <p className="dash-hero-meta">{4-info.missing.length}/4 slots learned</p>
          </div>
          <div className="dash-hero-cube w-1/2 min-w-0">
            {!state.onboardingCompleted?<div className="aspect-square"/>:!interactive&&isSoftwareGl()?
             <button className="relative w-full" aria-label="Enable interactive 3D cube" onClick={()=>activate(true)}>
              {preview}<small className="dash-rotate"><Rotate3d size={16} aria-hidden="true"/>3D</small></button>:
             <Suspense fallback={preview}><HeroOrbitCube label={info.name} algorithm={state.preferred[targetKey({id: info.id, slot})] || info.slots[slot].algorithm}
              setup={info.slots[slot].setup} appearance={{slot, crossColor: state.crossColor, maskingMode: state.maskingMode}}
              colorMode={state.colorMode} theme={state.theme} cubeStyle={state.cubeStyle}/></Suspense>}
          </div>
        </div>
        <div className="dash-hero-actions flex gap-3">
          <button className="t-btn-primary grow" onClick={() => prioritizeReview ? mix('Smart Review', review) : open(info.id, slot)}>
            <Play size={16} fill="currentColor" aria-hidden="true"/><span>{prioritizeReview ? 'Review' : continuing ? 'Continue' : 'Start Learning'}</span>
          </button>
          <button className="t-btn-secondary grow" onClick={() => onDrill({id: info.id, slot})}>
            <Zap size={16} aria-hidden="true"/><span>Quick Drill</span>
          </button>
        </div>
      </section>
      <section className="dash-progress">
        <div className="flow-row dash-card-head">
          <h2><Layers size={19} aria-hidden="true" className="dash-ico-emerald"/><span>Your progress</span></h2>
          <Link name="Analytics"><ChartNoAxesColumn size={16} aria-hidden="true"/><span>Analytics</span></Link>
        </div>
        <div className="dash-tracks">
          {tracks.map(t => {
            if (t.name === 'Advanced' && status === 'error') {
              return <button key={t.name} className="dash-track-btn" data-track="advanced" onClick={retry}>
                <span className="dash-track-title">Advanced F2L</span>
                <span className="dash-track-meta flex text-xs">Unavailable · Retry</span>
              </button>;
            }
            const n = Object.values(t.slots ?? {}).filter(Boolean).length;
            const masters=Object.keys(state.practice.mastered).filter(k=>!!state.practice.mastered[k]&&k.startsWith('adv:')===(t.name==='Advanced')).length;
            const count = Object.values(t.status).filter(v => v === 'Learned').length;
            const pct = 100 * n / (4 * t.total);
            return <button key={t.name} className="dash-track-btn" data-track={t.name.toLowerCase()} onClick={t.action}>
              <span className="dash-track-top flex items-center gap-1.5">
                <span className="dash-track-title">{t.name} F2L</span>
                <ChevronRight size={15} aria-hidden="true" className="dash-track-chev"/>
                <span className="dash-track-count ml-auto tabular-nums">{count}/{t.total} cases</span>
              </span>
              <span className="dash-track-bar block t-progress-track overflow-hidden">
                <span className="block h-full rounded-full t-progress-fill transition-all" style={{width: pct+'%'}}/>
              </span>
              <span className="dash-track-meta flex justify-between text-xs tabular-nums">
                <span>{n}/{4*t.total} slots learned</span>
                {masters>0&&<span className="dash-track-masters">★ {masters} mastered</span>}
                <span>{Number(pct.toFixed(1))}%</span>
              </span>
            </button>;
          })}
        </div>
      </section>
      <section className="dash-actions">
        <h2><Dumbbell size={19} aria-hidden="true" className="dash-ico-lime dash-ico-tilt"/><span>Today&apos;s practice</span></h2>
        <div className="dash-action-list">
          <Link name="Coach">
            <span className="dash-squircle" aria-hidden="true"><Aim size={20}/></span>
            <span className="dash-action-copy"><strong>Personal plan</strong><small>5, 10 or 15 minutes · Daily challenge</small></span>
            <ArrowRight size={18} aria-hidden="true" className="dash-action-arrow"/>
          </Link>
          {almost.length > 0 && <button onClick={() => mix('Almost There', almost)}>
            <span className="dash-squircle" aria-hidden="true"><Zap size={20}/></span>
            <span className="dash-action-copy"><strong>Almost There</strong><small>Finish the last slot in {almost.length} {almost.length === 1 ? 'case' : 'cases'}</small></span>
            <ArrowRight size={18} aria-hidden="true" className="dash-action-arrow"/>
          </button>}
          {review.length > 0 && !prioritizeReview && <button onClick={() => mix('Smart Review', review)}>
            <span className="dash-squircle" aria-hidden="true"><Aim size={20}/></span>
            <span className="dash-action-copy"><strong>Smart Review</strong><small>{typeof review[0].id==='number'?'F2L':'AF2L'}-{review[0].id} · {SLOT_SHORT_LABELS[review[0].slot]} · {review[0].reason}</small></span>
            <ArrowRight size={18} aria-hidden="true" className="dash-action-arrow"/>
          </button>}
          <button onClick={onOpenPractice}>
            <span className="dash-squircle dash-squircle-subtle" aria-hidden="true"><Play size={19}/></span>
            <span className="dash-action-copy"><strong>Practice</strong><small>Trainer, drill and metronome</small></span>
            <ArrowRight size={18} aria-hidden="true" className="dash-action-arrow"/>
          </button>
        </div>
      </section>
      <section className="dash-week" aria-label="This week">
        <div className="dash-week-head flex items-center justify-between gap-3">
          <h2><CalendarDays size={19} aria-hidden="true" className="dash-ico-lime"/><span>This week</span></h2>
          <span className="dash-week-today tabular-nums">Today · {today.totalReps}/{today.goal} reps</span>
        </div>
        <div className="dash-goal t-progress-track" aria-label="Daily practice goal" role="progressbar" aria-valuenow={Math.min(today.totalReps,today.goal)} aria-valuemax={today.goal}>
          <div className="t-progress-fill" style={{width:Math.min(100,100*today.totalReps/today.goal)+'%'}}/>
        </div>
        <div className="dash-days flex justify-between" role="list">
          {week.map((day,i) => <div role="listitem" aria-current={day.key === dayKey(now) ? "date" : undefined} key={day.key} aria-label={day.key+' · '+day.count+' reps'} title={day.count+' reps'}>
            <span className="dash-day-lbl">{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][i]}</span>
            <span className={day.count ? 'dash-day-ring is-done t-progress-fill' : 'dash-day-ring t-progress-track'}>{day.count > 0 && <Check size={16} strokeWidth={2.8}/>}</span>
          </div>)}
        </div>
      </section>
    </div>
    {!!recent.length && <section><h2>Recently viewed</h2>
      <div className="dash-recent">{recent.map(({info: c, slot: s}) =>
        <button key={c.name} onClick={() => open(c.id, s)}>
          <CaseThumbnail caseNo={c.id} label={c.name} setup={c.slots[s].setup} slot={s} crossColor={state.crossColor}
            maskingMode={state.maskingMode} className="size-12"/>
          {c.name} · {SLOT_SHORT_LABELS[s]}
        </button>)}</div>
    </section>}
  </div>;
}
