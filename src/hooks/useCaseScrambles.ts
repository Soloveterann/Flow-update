import {useCallback, useEffect, useState} from 'react';
import {
  getCachedCaseScrambles,
  loadCaseScrambles,
  type CaseScramblesDataset,
} from '../domain/caseScrambles';

export type CaseScramblesLoadStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface UseCaseScramblesResult {
  status: CaseScramblesLoadStatus;
  dataset: CaseScramblesDataset | null;
  error: string | null;
  retry: () => void;
}

export function useCaseScrambles(autoLoad = true): UseCaseScramblesResult {
  const [dataset, setDataset] = useState<CaseScramblesDataset | null>(() => getCachedCaseScrambles());
  const [status, setStatus] = useState<CaseScramblesLoadStatus>(() =>
    getCachedCaseScrambles() ? 'ready' : autoLoad ? 'loading' : 'idle',
  );
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const retry = useCallback(() => {
    setStatus('loading');
    setError(null);
    setAttempt(n => n + 1);
  }, []);

  useEffect(() => {
    if (!autoLoad && attempt === 0) return;
    const cached = getCachedCaseScrambles();
    if (cached) {
      setDataset(cached);
      setStatus('ready');
      return;
    }
    let active = true;
    setStatus('loading');
    setError(null);
    loadCaseScrambles()
      .then(data => {
        if (!active) return;
        setDataset(data);
        setStatus('ready');
      })
      .catch(err => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load F2L scrambles dataset.');
        setStatus('error');
      });
    return () => {
      active = false;
    };
  }, [autoLoad, attempt]);

  return {status, dataset, error, retry};
}
