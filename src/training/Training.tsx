import {enabled as cloudEnabled} from './supabaseConfig';
import {X} from 'lucide-react';
import {
  createContext,
  lazy,
  Suspense,
  useContext,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
  type ReactNode,
} from 'react';
import type {AppState} from '../types';
import type {DrillRequest} from '../domain/dashboard';
import type {PracticePageProps} from '../pages/PracticePage';
import './training.css';

export type Panel =
  'Analytics' | 'Collections' | 'Training modes' | 'Goals & controls' | 'Cloud backup' | 'Coach' | 'Session';
export type OpenPanel = {
  name: Panel;
  keys?: string[];
  finish?: () => void;
  session?: import('../domain/practiceScrambles').PracticeAttemptItem[];
};
interface Value {
  state: AppState;
  set: Dispatch<SetStateAction<AppState>>;
  open: (panel: OpenPanel | null) => void;
  drill: (req: DrillRequest) => void;
  record: PracticePageProps['onRecordAttempt'];
}
const Context = createContext<Value>(null!);
export const useTraining = () => useContext(Context);
const Panels = lazy(() => import('./Panels'));
const Cloud = lazy(() => import('./Cloud'));
export function Training({children, ...value}: Omit<Value, 'open'> & {children: ReactNode}) {
  const [panel, open] = useState<OpenPanel | null>(null);
  const [notice, flash] = useState('');
  const {state} = value;
  const total = Object.values(state.practice.mastered).filter(Boolean).length;
  const prev = useRef(total);
  useEffect(() => {
    if (total > prev.current) flash('★ Slot mastered · ' + total + ' total');
    prev.current = total;
  }, [total]);
  useEffect(() => {
    const warn = () => flash('Storage full or blocked. Export a backup before closing.');
    window.addEventListener('flow-storage-error', warn);
    return () => window.removeEventListener('flow-storage-error', warn);
  }, []);
  useEffect(() => {
    if (notice) {
      const t = setTimeout(() => flash(''), 4500);
      return () => clearTimeout(t);
    }
  }, [notice]);
  return (
    <Context.Provider value={{...value, open}}>
      {children}
      {notice && (
        <div className="flow-notice" role="status">
          {notice}
        </div>
      )}
      <Suspense fallback={null}>
        {panel && panel.name !== 'Cloud backup' && <Panels panel={panel} />}
        {(cloudEnabled || panel?.name === 'Cloud backup') && (
          <Cloud show={panel?.name === 'Cloud backup'} />
        )}
      </Suspense>
    </Context.Provider>
  );
}
export function Sheet({title, children, close}: {title: string; children: ReactNode; close: () => void}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    const old = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      d.close();
      document.body.style.overflow = old;
    };
  }, []);
  return (
    <dialog className="flow-sheet" ref={ref} aria-label={title} onCancel={close} onKeyDown={(e) => e.stopPropagation()}>
      <header>
        <h2>{title}</h2>
        <button aria-label={'Close ' + title} onClick={close}>
          <X size={18} />
        </button>
      </header>
      {children}
    </dialog>
  );
}
export function Link({name, children}: {name: Panel; children?: ReactNode}) {
  const {open} = useTraining();
  return (
    <button className="flow-link" onClick={() => open({name})}>
      {children ?? name}
    </button>
  );
}
