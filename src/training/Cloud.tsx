import {useEffect, useRef, useState} from 'react';
import {createClient, type User} from '@supabase/supabase-js';
import {Sheet, useTraining} from './Training';
import {buildBackupPayload, parseBackupJson, triggerBackupDownload} from '../domain/backup';
import type {AppState} from '../types';

import {enabled as configured, url, key} from './supabaseConfig';

const db = configured ? createClient(url, key) : null;
const cursor = (id: string) => 'flow.sync.' + id;
type Row = {revision: number; saved_at: string};
async function content(s: AppState) {
  const {
    page,
    caseNo,
    caseDetail,
    advancedCaseId,
    advancedDetail,
    casesTab,
    slot,
    viewState,
    learnSearch,
    advancedSearch,
    ...data
  } = s;
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(data)));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}
export default function Cloud({show}: {show: boolean}) {
  const {state, set, open} = useTraining();
  const [user, identify] = useState<User | null>(null),
    [status, say] = useState('Signed out');
  const [rows, list] = useState<Row[]>([]),
    [enabled, toggle] = useState(false);
  const [email, address] = useState(''),
    [password, secret] = useState('');
  const busy = useRef(false),
    latest = useRef(state),
    session = useRef(user);
  latest.current = state;
  session.current = user;
  useEffect(() => {
    if (!db) return;
    const {data} = db.auth.onAuthStateChange((_, s) => {
      const id = s?.user.id;
      if (id !== session.current?.id) {
        list([]);
        identify(s?.user ?? null);
        toggle(!!id && localStorage.getItem('flow.sync.active') === id);
        say(id ? 'Choose sync or restore' : 'Signed out');
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);
  async function access(register: boolean) {
    if (!db) return;
    const result = register
      ? await db.auth.signUp({email, password, options: {emailRedirectTo: window.location.origin + window.location.pathname}})
      : await db.auth.signInWithPassword({email, password});
    secret('');
    say(result.error?.message ?? (result.data.session ? 'Signed in' : 'Check your email to confirm the account.'));
  }
  function enable(id: string) {
    localStorage.setItem('flow.sync.active', id);
    toggle(true);
  }
  async function sync(action: 'auto' | 'push' | 'list' | 'restore', revision?: number) {
    if (!user || !db || busy.current) return;
    busy.current = true;
    const id = user.id;
    try {
      const {data, error} = await db
        .from('flow_backups')
        .select('revision,saved_at')
        .eq('owner', id)
        .order('revision', {ascending: false})
        .limit(20);
      if (error) throw error;
      if (session.current?.id !== id) return;
      list(data);
      if (action === 'list') return;
      const remote = data[0]?.revision ?? 0;
      const base = JSON.parse(localStorage.getItem(cursor(id)) || 'null');
      const current = latest.current;
      const body = await content(current);
      if (session.current?.id !== id || current !== latest.current) return;
      if (action === 'auto' && localStorage.getItem('flow.sync.active') !== id) {
        toggle(false);
        return;
      }
      const same = base?.body === body;
      if (action === 'auto' && (!base || remote !== base.rev) && !same) {
        say('Changes on both devices. Choose a version below.');
        return;
      }
      if (action === 'restore' || (action === 'auto' && remote !== base?.rev && same)) {
        if (!remote) throw Error('No remote backup');
        const selected = revision ?? remote;
        const result = await db
          .from('flow_backups')
          .select('payload')
          .eq('owner', id)
          .eq('revision', selected)
          .single();
        if (result.error) throw result.error;
        const parsed = parseBackupJson(JSON.stringify(result.data.payload));
        if (!parsed.ok || latest.current !== current || session.current?.id !== id)
          throw Error('Local changes or invalid backup. Try again.');
        if (action === 'restore') {
          if (
            !confirm(
              'Download a local safety copy, then replace this device’s progress with revision ' +
                selected +
                (selected === remote ? ' and enable automatic sync?' : ' and pause sync?'),
            )
          )
            return;
          triggerBackupDownload(current);
        }
        if (selected !== remote) {
          localStorage.removeItem('flow.sync.active');
          toggle(false);
        } else enable(id);
        const restored = {
          ...parsed.state,
          page: current.page,
          casesTab: current.casesTab,
          caseDetail: current.caseDetail,
          advancedDetail: current.advancedDetail,
          caseNo: current.caseNo,
          advancedCaseId: current.advancedCaseId,
          slot: current.slot,
          viewState: current.viewState,
        };
        localStorage.setItem(cursor(id), JSON.stringify({body: await content(restored), rev: selected}));
        set(restored);
        say('Restored revision ' + selected);
        return;
      }
      if (action === 'auto' && same) {
        say('Up to date · revision ' + remote);
        return;
      }
      if (
        action === 'push' &&
        !confirm(
          'Enable automatic sync for ' +
            user.email +
            '? Upload local progress as the latest version. Previous versions stay available for up to 20 saves.',
        )
      )
        return;
      const result = await db.rpc('flow_save', {expected: remote, snapshot: buildBackupPayload(current)});
      if (result.error) throw result.error;
      if (session.current?.id !== id) return;
      localStorage.setItem(cursor(id), JSON.stringify({body, rev: result.data}));
      enable(id);
      say('Synced · revision ' + result.data);
      list([{revision: result.data, saved_at: new Date().toISOString()}, ...data].slice(0, 20));
    } catch (e) {
      say(navigator.onLine ? (e as Error).message : 'Offline · saved locally');
    } finally {
      busy.current = false;
    }
  }
  useEffect(() => {
    if (show && user) void sync('list');
  }, [show, user]);
  useEffect(() => {
    if (!enabled || !user) return;
    const check = () => {
      if (
        !document.hidden &&
        !document.querySelector('dialog[open]') &&
        ['home', 'settings'].includes(latest.current.page)
      )
        void sync('auto');
    };
    const timer = setTimeout(check, 3500),
      poll = setInterval(check, 60000);
    window.addEventListener('online', check);
    return () => {
      clearTimeout(timer);
      clearInterval(poll);
      window.removeEventListener('online', check);
    };
  }, [enabled, user, state, show]);
  async function signOut(remove = false) {
    if (!db || !user) return;
    if (remove) {
      if (prompt('Permanently delete account and all cloud backups? Type DELETE to continue.') !== 'DELETE') return;
      const {error} = await db.rpc('flow_delete_account');
      if (error) {
        say(error.message);
        return;
      }
    }
    localStorage.removeItem(cursor(user.id));
    localStorage.removeItem('flow.sync.active');
    toggle(false);
    await db.auth.signOut({scope: 'local'});
  }
  if (!show) return null;
  return (
    <Sheet
      title="Cloud backup"
      close={() => {
        secret('');
        open(null);
      }}
    >
      <p>Local use works without an account. Signing out keeps this device’s progress.</p>
      <small>
        Flow does not request your location. Hosting and account providers can see your IP address.
        Sync includes notes, collection names and practice times. Keep private details out of notes and shared exports.
      </small>
      <button onClick={() => triggerBackupDownload(state)}>Download local data</button>
      {!db ? (
        <p>
          Cloud sync is unavailable on this build. Set the Supabase project URL and publishable key and apply the
          database migration.
        </p>
      ) : (
        <>
          <p role="status">
            {user?.email} · {status}
          </p>
          {!user ? (
            <>
              <input
                autoComplete="email"
                type="email"
                placeholder="Email"
                value={email}
                onChange={(e) => address(e.target.value)}
              />
              <input
                type="password"
                autoComplete="current-password"
                placeholder="Password"
                value={password}
                onChange={(e) => secret(e.target.value)}
              />
              <button className="main" onClick={() => access(false)}>
                Sign in
              </button>
              <button onClick={() => access(true)}>Create account</button>
            </>
          ) : (
            <>
              <small>
                Automatic sync checks from Home and Settings between sessions. Conflicts pause updates. Choose this
                device or restore a snapshot.
              </small>
              <button onClick={() => sync('push')}>Use this device & enable sync</button>
              {enabled && (
                <button
                  onClick={() => {
                    toggle(false);
                    localStorage.removeItem('flow.sync.active');
                  }}
                >
                  Pause sync
                </button>
              )}
              <button onClick={() => sync('list')}>Refresh versions</button>
              {rows.map((r) => (
                <button key={r.revision} onClick={() => sync('restore', r.revision)}>
                  Restore #{r.revision} · {new Date(r.saved_at).toLocaleString()}
                </button>
              ))}
              <button onClick={() => signOut()}>Sign out</button>
              <button onClick={() => signOut(true)}>Delete cloud account</button>
            </>
          )}
        </>
      )}
    </Sheet>
  );
}
