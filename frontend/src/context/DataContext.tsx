import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { flushSyncQueue, getPendingSyncCount, hasSession, pingServer } from '../lib/api';

export type SyncState = 'synced' | 'syncing' | 'offline' | 'pending';

type DataValue = {
  /** Goes up whenever something changed, so pages reload their data. */
  version: number;
  invalidate: () => void;
  syncState: SyncState;
  pendingSyncCount: number;
  lastSyncedAt: string | null;
  syncNow: () => Promise<boolean>;
};

const DataContext = createContext<DataValue | null>(null);

export function DataProvider({ children }: { children: ReactNode }) {
  const [version, setVersion] = useState(0);
  const [syncState, setSyncState] = useState<SyncState>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine
      ? 'offline'
      : getPendingSyncCount() > 0
        ? 'pending'
        : 'synced',
  );
  const [pendingSyncCount, setPendingSyncCount] = useState(() => getPendingSyncCount());
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const syncingRef = useRef(false);

  const invalidate = useCallback(() => {
    setPendingSyncCount(getPendingSyncCount());
    setVersion((current) => current + 1);
  }, []);

  const syncNow = useCallback(async (): Promise<boolean> => {
    if (syncingRef.current) return false;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setSyncState('offline');
      setPendingSyncCount(getPendingSyncCount());
      return false;
    }

    syncingRef.current = true;
    setSyncState('syncing');
    try {
      let ok = true;
      if (hasSession()) {
        const result = await flushSyncQueue();
        setPendingSyncCount(result.remaining);
        if (result.synced > 0) {
          setVersion((current) => current + 1);
        }
        if (result.remaining > 0) {
          setSyncState('pending');
          return false;
        }
        ok = await pingServer();
      } else {
        ok = await pingServer();
      }

      if (ok) {
        setLastSyncedAt(new Date().toISOString());
        setSyncState(getPendingSyncCount() > 0 ? 'pending' : 'synced');
        setVersion((current) => current + 1);
        return true;
      }
      setSyncState('offline');
      return false;
    } catch {
      setSyncState(getPendingSyncCount() > 0 ? 'pending' : 'offline');
      return false;
    } finally {
      syncingRef.current = false;
    }
  }, []);

  useEffect(() => {
    const onOnline = () => {
      void syncNow();
    };
    const onOffline = () => {
      setPendingSyncCount(getPendingSyncCount());
      setSyncState('offline');
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void syncNow();
      }
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('focus', onOnline);
    document.addEventListener('visibilitychange', onVisible);

    // Initial sync check and periodic 60s background sync
    void syncNow();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void syncNow();
      }
    }, 60_000);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('focus', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(timer);
    };
  }, [syncNow]);

  const value = useMemo(
    () => ({ version, invalidate, syncState, pendingSyncCount, lastSyncedAt, syncNow }),
    [version, invalidate, syncState, pendingSyncCount, lastSyncedAt, syncNow],
  );
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData(): DataValue {
  const value = useContext(DataContext);
  if (!value) throw new Error('useData must be used inside DataProvider');
  return value;
}
