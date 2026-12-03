import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

type DataValue = {
  /** Goes up whenever something changed, so pages reload their data. */
  version: number;
  invalidate: () => void;
};

const DataContext = createContext<DataValue | null>(null);

export function DataProvider({ children }: { children: ReactNode }) {
  const [version, setVersion] = useState(0);
  const invalidate = useCallback(() => setVersion((current) => current + 1), []);
  const value = useMemo(() => ({ version, invalidate }), [version, invalidate]);
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData(): DataValue {
  const value = useContext(DataContext);
  if (!value) throw new Error('useData must be used inside DataProvider');
  return value;
}
