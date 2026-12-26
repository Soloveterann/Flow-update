import {createContext, useContext, type ReactNode} from 'react';
import type {CubeStyle} from '../types';

const CubeStyleContext = createContext<CubeStyle>('realistic');

export function CubeStyleProvider({value, children}: {value: CubeStyle; children: ReactNode}) {
  return <CubeStyleContext.Provider value={value}>{children}</CubeStyleContext.Provider>;
}

export function useCubeStyle(): CubeStyle {
  return useContext(CubeStyleContext);
}
