import {useCallback, useEffect, useState} from 'react';
import {
  getCachedAlgorithmArchive,
  loadAlgorithmArchive,
  type AlgorithmArchiveData,
} from '../domain/algorithmArchive';

export type ArchiveLoadStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface UseAlgorithmArchiveResult {
  status: ArchiveLoadStatus;
  archive: AlgorithmArchiveData | null;
  error: string | null;
  load: () => void;
  retry: () => void;
}

export function useAlgorithmArchive(autoLoad = true): UseAlgorithmArchiveResult {
  const [archive, setArchive] = useState<AlgorithmArchiveData | null>(() => getCachedAlgorithmArchive());
  const [status, setStatus] = useState<ArchiveLoadStatus>(() =>
    getCachedAlgorithmArchive() ? 'ready' : autoLoad ? 'loading' : 'idle',
  );
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const load = useCallback(() => {
    const cached = getCachedAlgorithmArchive();
    if (cached) {
      setArchive(cached);
      setStatus('ready');
      setError(null);
      return;
    }
    setStatus('loading');
    setError(null);
    setAttempt(n => n + 1);
  }, []);

  const retry = useCallback(() => {
    setStatus('loading');
    setError(null);
    setAttempt(n => n + 1);
  }, []);

  useEffect(() => {
    if (!autoLoad && attempt === 0) return;
    if (getCachedAlgorithmArchive()) {
      setArchive(getCachedAlgorithmArchive());
      setStatus('ready');
      return;
    }
    let active = true;
    setStatus('loading');
    setError(null);
    loadAlgorithmArchive()
      .then(data => {
        if (!active) return;
        setArchive(data);
        setStatus('ready');
      })
      .catch(err => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load algorithm archive.');
        setStatus('error');
      });
    return () => {
      active = false;
    };
  }, [autoLoad, attempt]);

  return {status, archive, error, load, retry};
}
