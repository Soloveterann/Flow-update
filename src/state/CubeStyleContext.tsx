import {createContext, useContext, type ReactNode} from 'react';
import {DEFAULT_INTERNALS_COLOR, DEFAULT_MAGNET_COLOR} from '../domain/cubeAppearance';
import type {CubeStyle} from '../types';

export interface CubeAppearanceValue {
  cubeStyle: CubeStyle;
  internalsColor: string;
  magnetColor: string;
}

const DEFAULT_APPEARANCE: CubeAppearanceValue = {
  cubeStyle: 'realistic',
  internalsColor: DEFAULT_INTERNALS_COLOR,
  magnetColor: DEFAULT_MAGNET_COLOR,
};

const CubeStyleContext = createContext<CubeAppearanceValue>(DEFAULT_APPEARANCE);

export function CubeStyleProvider({value, children}: {value: CubeAppearanceValue; children: ReactNode}) {
  return <CubeStyleContext.Provider value={value}>{children}</CubeStyleContext.Provider>;
}

export function useCubeStyle(): CubeStyle {
  return useContext(CubeStyleContext).cubeStyle;
}

export function useCubeAppearance(): CubeAppearanceValue {
  return useContext(CubeStyleContext);
}
