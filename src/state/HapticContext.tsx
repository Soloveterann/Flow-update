import {createContext, useContext, type ReactNode} from 'react';

const HapticContext = createContext<boolean>(true);

export interface HapticProviderProps {
  enabled: boolean;
  children: ReactNode;
}

export function HapticProvider({enabled, children}: HapticProviderProps) {
  return <HapticContext.Provider value={enabled}>{children}</HapticContext.Provider>;
}

export function useHapticEnabled(): boolean {
  return useContext(HapticContext);
}
