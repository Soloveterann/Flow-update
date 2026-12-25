import {useCallback, useEffect, useState} from 'react';
import {
  getCachedPracticeScrambles,
  loadPracticeScrambles,
  type PracticeCaseItem,
} from '../domain/practiceScrambles';

export interface PracticeScramblesHookState {
  items: PracticeCaseItem[];
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  retry: () => void;
}

export function usePracticeScrambles(): PracticeScramblesHookState {
  const [items, setItems] = useState<PracticeCaseItem[]>(() => getCachedPracticeScrambles() ?? []);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(() =>
    getCachedPracticeScrambles() ? 'ready' : 'loading',
  );
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const cached = getCachedPracticeScrambles();
    if (cached) {
      setItems(cached);
      setStatus('ready');
      setError(null);
      return;
    }

    let cancelled = false;
    setStatus('loading');
    setError(null);

    loadPracticeScrambles()
      .then(data => {
        if (cancelled) return;
        setItems(data);
        setStatus('ready');
      })
      .catch(err => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Unable to load practice scrambles.');
        setStatus('error');
      });

    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const retry = useCallback(() => {
    setAttempt(prev => prev + 1);
  }, []);

  return {items, status, error, retry};
}
